"""[A1] Fetch and cache all raw data. The ONLY pipeline step that uses the network.

Spec: docs/05_pipeline.md (01_fetch). Acceptance: docs/07_tasks.md (A1).
Outputs (data/cache/): bike.graphml, drive.graphml, boundary.parquet, study_area.parquet, mitte.parquet,
pois.parquet, parking.parquet, brownfield.parquet, pedestrian.parquet, water.parquet, protected.parquet,
rail.parquet, junctions.parquet, schools.parquet, bike_routes.parquet, zensus_hamm.parquet,
fetch_checks.json (junction reachability, so a re-run need not load the drive graph); from the city's open data
(WFS): stadtwald.geojson and, best effort, mobilfunk.geojson.
OSM feature layers keep OSMnx's id columns `element` and `id` (pipeline/nature.py reads them). Feature layers and
the Zensus cut are WGS84 (EPSG:4326) and clipped to the study area (city + 5 km). POIs are stored as one
representative point each (02_demand only counts them per hex).
Skip outputs that exist unless --force; a second run makes no network requests.
Usage: python pipeline/01_fetch.py [--only boundary,drive,junctions,...] [--force] [--overpass URL] [--zensus PATH]
Steps, in run order: see STEPS; the default is DEFAULT_STEPS (all but mobilfunk, which runs on request).
With --only, --force applies to the listed steps only.
Exit code 1 if an A1 acceptance check fails (the files are still written). With --only, outputs that do not
exist yet are reported, not failed.
"""
from __future__ import annotations

import argparse
import json
import re
import time
import urllib.request
import zipfile
from pathlib import Path

import geopandas as gpd
import networkx as nx
import numpy as np
import osmnx as ox
import pandas as pd
import requests
from osmnx._errors import InsufficientResponseError, ResponseStatusCodeError
from shapely.geometry import LineString, MultiLineString
from shapely.ops import linemerge

import config

ox.settings.use_cache = True                                  # OSMnx's HTTP cache: forced re-runs hit it, not the API
ox.settings.cache_folder = str(config.CACHE / "osmnx")      # HTTP cache stays inside the git-ignored cache
ox.settings.requests_timeout = 300                            # the spec's `ox.settings.timeout` (renamed in OSMnx 2.0)
ox.settings.log_console = False
# set BEFORE downloading graphs, or the tags are dropped from the edges
ox.settings.useful_tags_way = list(dict.fromkeys(ox.settings.useful_tags_way + config.EXTRA_WAY_TAGS))
ox.settings.useful_tags_node = list(dict.fromkeys(ox.settings.useful_tags_node + ["railway"]))  # level crossings, traffic.py

C = config.CACHE
WGS84 = config.CRS_WGS84
PARQUET = {n: C / f"{n}.parquet" for n in (
    "boundary", "study_area", "mitte", "districts", "pois", "parking", "brownfield", "pedestrian", "water", "protected",
    "rail", "junctions", "schools", "bike_routes", "zensus_hamm")}
GRAPHS = {"bike": C / "bike.graphml", "drive": C / "drive.graphml"}
CHECKS = C / "fetch_checks.json"
MITTE_RAW = config.RAW / "mitte.geojson"

# Tags nature.py reads to classify a protected area (OSM wiki DE:Tag:boundary=protected_area, Key:protect_class).
PROTECTED_KEEP = ("name", "boundary", "leisure", "protect_class", "protection_title", "short_protection_title",
                  "designation", "ref:DE", "operator", "wikidata")

# name: (OSM tags, extra columns to keep, geometry rule). Tags in one dict are a union (OSMnx semantics).
LAYERS: dict[str, tuple[dict, list[str], str | None]] = {
    "pois": ({"shop": True, "office": True, "healthcare": True,
              "amenity": config.POI_AMENITIES},
             ["shop", "office", "amenity", "healthcare"], "point"),
    "parking": ({"amenity": "parking"}, ["amenity", "parking", "capacity", "access", "operator"], None),
    "brownfield": ({"landuse": ["brownfield", "railway", "industrial"]}, ["landuse"], "polygon"),
    "pedestrian": ({"highway": ["pedestrian", "living_street"], "area:highway": "pedestrian"},
                   ["highway", "area:highway"], None),
    "water": ({"natural": "water", "waterway": ["canal", "river"]}, ["natural", "water", "waterway"], None),
    "protected": ({"boundary": "protected_area", "leisure": "nature_reserve"},
                  list(PROTECTED_KEEP), "polygon"),
    "rail": ({"railway": "rail"}, ["railway", "usage", "service", "bridge", "tunnel"], "line"),
    "junctions": ({"highway": "motorway_junction"}, ["highway", "ref"], "node"),
    "schools": ({"amenity": ["school", "kindergarten"]}, ["amenity"], None),
}
KEEP_GEOMS = {"polygon": ("Polygon", "MultiPolygon"), "line": ("LineString", "MultiLineString"), "node": ("Point",)}
NETWORK_ERRORS = (requests.RequestException, ResponseStatusCodeError, OSError)
STEPS = ("boundary", "mitte", "districts", *GRAPHS, *LAYERS, "bike_routes", "zensus", "stadtwald", "mobilfunk")
# mobilfunk only on request (--only mobilfunk): best effort, read by no later step, and the city's server answered 504
# on 4 and 5 Dec 2026; in the default run it would hit the network on every re-run, for up to HAMM_WFS_TIMEOUT_S.
DEFAULT_STEPS = tuple(s for s in STEPS if s != "mobilfunk")


# ---------------------------------------------------------------- helpers

def stale(path: Path, force: bool) -> bool:
    """True if `path` has to be (re)built."""
    return force or not path.exists()


OVERPASS = list(config.OVERPASS_URLS)


def use_overpass(url: str) -> None:
    """Point OSMnx (and fetch_bike_routes) at an Overpass server. Only the main server publishes /status
    slots; on a mirror OSMnx's slot check would fail and wait 60 s before every request, so it is off there."""
    ox.settings.overpass_url = url
    ox.settings.overpass_rate_limit = url == config.OVERPASS_URLS[0]


def retry(what: str, fn, tries: int = 4, wait_s: int = 30, overpass: bool = False):
    """Run fn(); on a network error wait 30, 60, 120 s and try again, never more than `tries` times.
    For Overpass calls, switch to the next server in OVERPASS before each retry."""
    for attempt in range(1, tries + 1):
        try:
            return fn()
        except NETWORK_ERRORS as exc:
            if attempt == tries:
                raise
            pause = wait_s * 2 ** (attempt - 1)
            print(f"  {what}: {type(exc).__name__}: {str(exc)[:160]}; retry {attempt}/{tries - 1} in {pause} s")
            if overpass and len(OVERPASS) > 1:
                OVERPASS.append(OVERPASS.pop(0))
                use_overpass(OVERPASS[0])
                print(f"  switching Overpass server to {OVERPASS[0]}")
            time.sleep(pause)


def tidy(gdf: gpd.GeoDataFrame, keep: list[str]) -> gpd.GeoDataFrame:
    """OSMnx id columns (`element`, `id`) + name + `keep`, as strings, so mixed-type OSM tags write cleanly to parquet."""
    cols = list(dict.fromkeys(["element", "name", *keep]))
    gdf = gdf.reset_index()
    out = pd.DataFrame({c: (gdf[c] if c in gdf else pd.Series(None, index=gdf.index)).astype("string") for c in cols})
    out.insert(1, "id", gdf["id"].astype("int64") if len(gdf) else pd.Series(dtype="int64"))
    return gpd.GeoDataFrame(out, geometry=gdf.geometry.values, crs=WGS84)


def empty_layer(keep: list[str]) -> gpd.GeoDataFrame:
    cols = list(dict.fromkeys(["element", "name", *keep]))
    data = {"element": pd.Series(dtype="string"), "id": pd.Series(dtype="int64")}
    data |= {c: pd.Series(dtype="string") for c in cols if c != "element"}
    return gpd.GeoDataFrame(data, geometry=gpd.GeoSeries([], crs=WGS84), crs=WGS84)


def clip(gdf: gpd.GeoDataFrame, area) -> gpd.GeoDataFrame:
    gdf = gdf.copy()
    gdf["geometry"] = gdf.geometry.make_valid()
    gdf = gpd.clip(gdf, area)
    return gdf[~gdf.geometry.is_empty & gdf.geometry.notna()]


def polygonal(gdf: gpd.GeoDataFrame) -> bool:
    return len(gdf) > 0 and gdf.geometry.geom_type.isin(["Polygon", "MultiPolygon"]).all()


# ---------------------------------------------------------------- steps

def fetch_boundary(force: bool) -> tuple[gpd.GeoDataFrame, gpd.GeoDataFrame]:
    """City polygon from Nominatim and the study area (city buffered by STUDY_BUFFER_M, so motorway junctions are inside)."""
    rebuilt = False
    if stale(PARQUET["boundary"], force):
        b = retry("geocode city", lambda: ox.geocode_to_gdf(config.PLACE))
        if not polygonal(b):
            raise SystemExit(f"Nominatim did not return a polygon for {config.PLACE!r}")
        b = gpd.GeoDataFrame({c: b[c].astype("string") for c in ("osm_type", "osm_id", "name", "display_name")},
                             geometry=b.geometry.values, crs=WGS84)
        b.to_parquet(PARQUET["boundary"])
        rebuilt = True
    boundary = gpd.read_parquet(PARQUET["boundary"])
    if rebuilt or stale(PARQUET["study_area"], force):
        area = boundary.to_crs(config.CRS_METRIC).buffer(config.STUDY_BUFFER_M).to_crs(WGS84)
        gpd.GeoDataFrame({"buffer_m": [config.STUDY_BUFFER_M]}, geometry=area.values, crs=WGS84).to_parquet(PARQUET["study_area"])
    return boundary, gpd.read_parquet(PARQUET["study_area"])


def fetch_mitte(boundary: gpd.GeoDataFrame, force: bool) -> str | None:
    """Hamm-Mitte polygon: OSM via Nominatim, else the hand-drawn data/raw/mitte.geojson. Returns its source or None."""
    if not stale(PARQUET["mitte"], force):
        return str(gpd.read_parquet(PARQUET["mitte"])["source"].iloc[0])
    city = boundary.to_crs(config.CRS_METRIC).union_all()

    def plausible(gdf: gpd.GeoDataFrame) -> bool:  # a polygon inside the city and clearly smaller than it
        if not polygonal(gdf):
            return False
        g = gdf.to_crs(config.CRS_METRIC).union_all()
        return g.area > 1e6 and g.intersection(city).area / g.area > 0.95 and g.area < 0.5 * city.area

    found, source = None, None
    try:
        m = retry("geocode Hamm-Mitte", lambda: ox.geocode_to_gdf(config.MITTE_QUERY))
        if plausible(m):
            found, source = m, f"OSM {m['osm_type'].iloc[0]} {m['osm_id'].iloc[0]} ({m['display_name'].iloc[0]})"
        else:
            print(f"  OSM result for {config.MITTE_QUERY!r} is not a polygon inside Hamm; trying {MITTE_RAW.name}")
    except (InsufficientResponseError, TypeError, ValueError) as exc:  # no or non-polygon result
        print(f"  no OSM polygon for {config.MITTE_QUERY!r} ({exc}); trying {MITTE_RAW.name}")
    if found is None and MITTE_RAW.exists():
        m = gpd.read_file(MITTE_RAW).to_crs(WGS84)
        if plausible(m):
            found, source = m, f"hand-drawn {MITTE_RAW.relative_to(config.ROOT)}"
        else:
            print(f"  {MITTE_RAW.relative_to(config.ROOT)} is not a polygon inside Hamm; ignored")
    if found is None:
        return None
    gpd.GeoDataFrame({"name": ["Hamm-Mitte"], "source": [source]},
                     geometry=[found.union_all()], crs=WGS84).to_parquet(PARQUET["mitte"])
    return source


def fetch_districts(force: bool) -> None:
    """The Stadtbezirke the IHK rent table names apart from Hamm-Mitte (config.RENT_DISTRICTS), for pipeline/rent.py."""
    if not stale(PARQUET["districts"], force):
        return
    rows = []
    for key, query in config.RENT_DISTRICTS.items():
        g = retry(f"geocode {query}", lambda q=query: ox.geocode_to_gdf(q))
        if not polygonal(g):
            raise SystemExit(f"Nominatim did not return a polygon for {query!r}")
        rows.append({"id": key, "source": f"OSM {g['osm_type'].iloc[0]} {g['osm_id'].iloc[0]} ({g['display_name'].iloc[0]})",
                     "geometry": g.union_all()})
    gpd.GeoDataFrame(rows, crs=WGS84).to_parquet(PARQUET["districts"])


def fetch_graphs(area, kinds, force: bool) -> set[str]:
    """Bike graph, and drive graph with speeds and travel times, for the study area. `kinds` ⊆ GRAPHS."""
    built = set()
    for name in kinds:
        path = GRAPHS[name]
        if not stale(path, force):
            continue
        t0 = time.time()
        print(f"  downloading {name} graph (a few minutes)...")
        G = retry(f"{name} graph", lambda: ox.graph_from_polygon(area, network_type=name), overpass=True)
        if name == "drive":
            G = ox.routing.add_edge_travel_times(ox.routing.add_edge_speeds(G))
        ox.save_graphml(G, path)
        built.add(name)
        print(f"  {name} graph: {len(G):,} nodes, {G.number_of_edges():,} edges ({time.time() - t0:.0f} s)")
    return built


def fetch_features(area, names, force: bool) -> set[str]:
    """OSM feature layers of LAYERS (`names` ⊆ LAYERS), clipped to the study area."""
    built = set()
    for name in names:
        tags, keep, rule = LAYERS[name]
        path = PARQUET[name]
        if not stale(path, force):
            continue
        try:
            raw = retry(name, lambda: ox.features_from_polygon(area, tags=tags), overpass=True)
        except InsufficientResponseError:
            print(f"  WARNING {name}: OSM has no matching features in the study area; writing an empty layer")
            empty_layer(keep).to_parquet(path)
            built.add(name)
            continue
        gdf = tidy(raw, keep)
        if rule == "point":
            gdf["geometry"] = gdf.to_crs(config.CRS_METRIC).representative_point().to_crs(WGS84).values
        elif rule == "node":
            gdf = gdf[gdf["element"] == "node"]
        if rule in KEEP_GEOMS:
            gdf = gdf[gdf.geometry.geom_type.isin(KEEP_GEOMS[rule])]
        gdf = clip(gdf, area).reset_index(drop=True)
        gdf.to_parquet(path)
        built.add(name)
        print(f"  {name}: {len(gdf):,} features")
    return built


def fetch_bike_routes(area, force: bool) -> bool:
    """route=bicycle relations (fallback for the Masterplan's 11 main bike routes).

    OSMnx only builds geometries for multipolygon/boundary relations, so this asks Overpass directly: the
    relations with their member lists (no geometry), plus the geometry of only those member ways that lie in
    the study-area bbox. One relation-level `out geom` over ~200 long routes timed out on the servers.
    The member ways are joined into one (Multi)LineString per route, then clipped to the study area.
    """
    path = PARQUET["bike_routes"]
    if not stale(path, force):
        return False
    w, s, e, n = area.bounds
    bbox = f"{s:.6f},{w:.6f},{n:.6f},{e:.6f}"
    query = (f'[out:json][timeout:180];relation["route"="bicycle"]({bbox})->.r;'
             f'.r out body;way(r.r)({bbox});out skel geom;')

    def ask():
        r = requests.post(f"{ox.settings.overpass_url}/interpreter", data={"data": query},
                          headers={"User-Agent": ox.settings.http_user_agent}, timeout=ox.settings.requests_timeout)
        r.raise_for_status()
        return r.json()

    elements = retry("bike routes", ask, overpass=True).get("elements", [])
    way_line = {el["id"]: LineString([(p["lon"], p["lat"]) for p in el["geometry"]])
                for el in elements if el["type"] == "way" and len(el.get("geometry") or []) >= 2}
    rows = []
    for rel in (el for el in elements if el["type"] == "relation"):
        parts = [way_line[m["ref"]] for m in rel.get("members", []) if m.get("type") == "way" and m["ref"] in way_line]
        if parts:
            tags = rel.get("tags", {})
            rows.append({"element": "relation", "id": int(rel["id"]), "name": tags.get("name"),
                         "ref": tags.get("ref"), "network": tags.get("network"), "geometry": linemerge(MultiLineString(parts))})
    if rows:
        gdf = gpd.GeoDataFrame(rows, geometry="geometry", crs=WGS84)
        for c in ("element", "name", "ref", "network"):
            gdf[c] = gdf[c].astype("string")
        gdf = clip(gdf, area).reset_index(drop=True)
    else:
        print("  WARNING bike_routes: no route=bicycle relations in the study area; writing an empty layer")
        gdf = empty_layer(["ref", "network"])
    gdf.to_parquet(path)
    print(f"  bike_routes: {len(gdf):,} route relations")
    return True


def ensure_zensus(src: Path) -> Path:
    """The national 100 m grid (zip or csv). Downloads it to config.ZENSUS_ZIP if absent (about 18 MB)."""
    if src.exists():
        return src
    if src != config.ZENSUS_ZIP:
        raise SystemExit(f"Zensus file not found: {src}")
    src.parent.mkdir(parents=True, exist_ok=True)
    tmp = src.with_suffix(".part")
    print(f"  downloading {config.ZENSUS_URL}")

    def download():
        req = urllib.request.Request(config.ZENSUS_URL, headers={"User-Agent": "Mozilla/5.0 (pipeline data fetch)"})
        with urllib.request.urlopen(req, timeout=300) as r, open(tmp, "wb") as f:
            while chunk := r.read(1 << 20):
                f.write(chunk)

    retry("Zensus download", download)
    if not zipfile.is_zipfile(tmp):
        tmp.unlink()
        raise SystemExit(f"{config.ZENSUS_URL} did not return a zip; download it by hand and pass --zensus <path>")
    tmp.rename(src)
    return src


def cut_zensus_grid(area_gdf: gpd.GeoDataFrame, src: Path, force: bool) -> bool:
    """Population points (100 m cell centroids) inside the study area, read in chunks from the national file."""
    path = PARQUET["zensus_hamm"]
    if not stale(path, force):
        return False
    src = ensure_zensus(src)
    area = area_gdf.to_crs(config.CRS_ZENSUS).union_all()
    minx, miny, maxx, maxy = area.bounds

    if src.suffix == ".zip":
        zf = zipfile.ZipFile(src)
        member = next((m for m in zf.namelist() if "100m" in m and m.endswith(".csv")), None)
        if member is None:
            raise SystemExit(f"no 100m-grid CSV inside {src}")
        handle = lambda: zf.open(member)  # noqa: E731
    else:
        handle = lambda: open(src, "rb")  # noqa: E731

    with handle() as f:
        header = f.readline().decode("utf-8-sig").strip().split(";")
    pick = lambda pattern: next((h for h in header if re.match(pattern, h, re.I)), None)  # noqa: E731
    col = {"id": pick(r"gitter_id"), "x": pick(r"x_mp"), "y": pick(r"y_mp"), "people": pick(r"einwohner")}
    if None in col.values():
        raise SystemExit(f"unexpected Zensus header {header}; expected GITTER_ID_100m;x_mp_100m;y_mp_100m;Einwohner")

    parts = []
    with handle() as f:
        for chunk in pd.read_csv(f, sep=";", usecols=list(col.values()), dtype=str, chunksize=1_000_000, encoding="utf-8-sig"):
            x = pd.to_numeric(chunk[col["x"]], errors="coerce")
            y = pd.to_numeric(chunk[col["y"]], errors="coerce")
            inside = x.between(minx, maxx) & y.between(miny, maxy)
            if inside.any():
                people = pd.to_numeric(chunk.loc[inside, col["people"]].str.strip().replace("-", "0"), errors="coerce").fillna(0)
                parts.append(pd.DataFrame({"grid_id": chunk.loc[inside, col["id"]], "x": x[inside], "y": y[inside],
                                           "people": people.astype("int64")}))
    cells = pd.concat(parts, ignore_index=True)
    pts = gpd.GeoDataFrame(cells[["grid_id", "people"]], geometry=gpd.points_from_xy(cells.x, cells.y),
                           crs=config.CRS_ZENSUS)
    pts = pts[pts.within(area)].to_crs(WGS84).reset_index(drop=True)
    pts["grid_id"] = pts["grid_id"].astype("string")
    pts.to_parquet(path)
    print(f"  zensus_hamm: {len(pts):,} populated 100 m cells, {pts.people.sum():,} residents in the study area")
    return True


def _hamm_wfs(map_path, timeout=config.HAMM_WFS_TIMEOUT_S, **params):
    """One GET to the city's QGIS server as WFS; raises on HTTP errors. No retry loop (never loop requests)."""
    import requests
    r = requests.get(config.HAMM_WFS, params={"MAP": map_path, "SERVICE": "WFS", **params}, timeout=timeout,
                     headers={"User-Agent": "hamm-hub-pipeline (hackathon prototype)"})
    r.raise_for_status()
    return r


def _summarise(name, fc):
    """What a downloaded layer holds: count, geometry types, and per property its values (if ≤ 20 distinct)."""
    feats = fc.get("features") or []
    geoms = Counter((f.get("geometry") or {}).get("type") for f in feats)
    print(f"wrote {name}: {len(feats)} features, geometry {dict(geoms)}")
    for k in sorted({k for f in feats for k in (f.get("properties") or {})}):
        vals = Counter(str((f.get("properties") or {}).get(k)) for f in feats)
        shown = ", ".join(f"{v} ({n})" for v, n in vals.most_common(8)) if len(vals) <= 20 else f"{len(vals)} distinct values"
        print(f"  {k}: {shown}")


def fetch_stadtwald(force=False):
    """Stadt Hamm open data "Wald der Stadt Hamm" (city-owned and planned forest; WFS type Stadtwald; GeoJSON, WGS84)
    -> stadtwald.geojson. Licence dl-de/by-2-0 (attribution: Stadt Hamm)."""
    out = config.CACHE / "stadtwald.geojson"
    if out.exists() and not force:
        print(f"{out.name} exists, skipping (--force to redo)")
        return
    r = _hamm_wfs(config.STADTWALD_MAP, VERSION="1.1.0", REQUEST="GetFeature", TYPENAME=config.STADTWALD_TYPE,
                  OUTPUTFORMAT="application/vnd.geo+json")
    fc = json.loads(r.content.decode("utf-8"))
    feats = fc.get("features") or []
    if fc.get("type") != "FeatureCollection" or not feats:
        raise SystemExit(f"stadtwald: no features from {config.HAMM_WFS} ({config.STADTWALD_TYPE}); "
                         "check the dataset 'Wald der Stadt Hamm' on hamm.opendata.ruhr")
    out.write_text(json.dumps(fc, ensure_ascii=False), encoding="utf-8")
    ha = sum(float((f.get("properties") or {}).get("groesse") or 0) for f in feats) / 1e4
    print(f"wrote {out.name}: {len(feats)} forest parcels, {ha:.0f} ha (Stadt Hamm, Wald der Stadt Hamm)")


def fetch_mobilfunk(force=False):
    """Best effort: Stadt Hamm open data "Mobilfunkabdeckung 4G und 5G in der Stadt Hamm" -> mobilfunk.geojson.

    Its only published resource is a WMS on the digital-infrastructure project, which answered 504 Gateway Time-out on
    4 Dec 2026, so nothing is known yet about its fields. No later step reads the file: the run prints what the layer
    holds, so the team can decide whether to use it (docs/03_scoring.md, knock-out `power`)."""
    import requests
    out = config.CACHE / "mobilfunk.geojson"
    if out.exists() and not force:
        print(f"{out.name} exists, skipping (--force to redo)")
        return
    try:
        caps = _hamm_wfs(config.MOBILFUNK_MAP, REQUEST="GetCapabilities").text
        types = re.findall(r"<FeatureType>.*?<Name>([^<]+)</Name>", caps, re.S)
        hits = [n for n in types if re.search("mobil", n, re.I)]
        if not hits:
            print(f"mobilfunk: the WFS lists no feature type like 'mobil*' (it lists: {', '.join(types) or 'none'}); "
                  "the coverage may be published as an image (WMS) only. Skipped.")
            return
        r = _hamm_wfs(config.MOBILFUNK_MAP, VERSION="1.1.0", REQUEST="GetFeature", TYPENAME=",".join(hits),
                      OUTPUTFORMAT="application/vnd.geo+json")
        fc = json.loads(r.content.decode("utf-8"))
    except (requests.RequestException, ValueError) as e:
        print(f"mobilfunk: the city's server did not deliver ({type(e).__name__}: {e}). Skipped; no later step needs it.")
        return
    out.write_text(json.dumps(fc, ensure_ascii=False), encoding="utf-8")
    _summarise(out.name, fc)


def check_junctions(boundary: gpd.GeoDataFrame) -> dict:
    """Can a feeder truck drive from each motorway junction into the city's road network?

    A junction node sits on one carriageway. `to_city`: a drive path leads from it into the graph's main
    strongly connected component (the direction feeder_min uses). `from_city` is reported too, but it fails
    for carriageways cut off at the study-area edge and is not required. Nodes more than 50 m from the
    drive graph (rest-area slip roads are service roads, not in it) are `off_graph`.
    """
    G = ox.load_graphml(GRAPHS["drive"])
    ids = np.array(list(G.nodes))
    lon = np.radians([G.nodes[n]["x"] for n in ids])
    lat = np.radians([G.nodes[n]["y"] for n in ids])
    main = max(nx.strongly_connected_components(G), key=len)
    anchor = next(iter(main))
    to_city = nx.ancestors(G, anchor) | main      # nodes with a path into the main component
    from_city = nx.descendants(G, anchor) | main  # nodes reachable from it

    def motorway_refs(node) -> list[str]:
        refs = set()
        for _, _, d in [*G.in_edges(node, data=True), *G.out_edges(node, data=True)]:
            hw, ref = d.get("highway"), d.get("ref")
            if "motorway" in (hw if isinstance(hw, list) else [hw]) and ref:
                refs |= set(ref if isinstance(ref, list) else [ref])
        return sorted(refs)

    city = boundary.union_all()
    rows = []
    for _, j in gpd.read_parquet(PARQUET["junctions"]).iterrows():
        jl, jp = np.radians(j.geometry.x), np.radians(j.geometry.y)
        a = np.sin((lat - jp) / 2) ** 2 + np.cos(jp) * np.cos(lat) * np.sin((lon - jl) / 2) ** 2
        d = 2 * 6_371_000 * np.arcsin(np.sqrt(a))
        k = int(np.argmin(d))
        node, on_graph = ids[k], bool(d[k] <= 50)
        rows.append({"osm_id": int(j["id"]), "name": None if pd.isna(j["name"]) else j["name"],
                     "ref": None if pd.isna(j["ref"]) else j["ref"], "in_city": bool(city.contains(j.geometry)),
                     "snap_m": round(float(d[k]), 1), "motorway": motorway_refs(node) if on_graph else [],
                     "off_graph": not on_graph, "to_city": on_graph and node in to_city,
                     "from_city": on_graph and node in from_city})
    checks = {"drive_main_component_nodes": len(main), "junctions": rows}
    CHECKS.write_text(json.dumps(checks, indent=1, ensure_ascii=False))
    return checks


# ---------------------------------------------------------------- summary

def count_graphml(path: Path) -> tuple[int, int]:
    """Node and edge counts without loading the graph (keeps a re-run fast)."""
    data = path.read_bytes()
    return data.count(b"<node "), data.count(b"<edge ")


def summarize(boundary: gpd.GeoDataFrame, area_gdf: gpd.GeoDataFrame, mitte_source: str | None,
              checks: dict | None, full: bool) -> list[str]:
    """Print the A1 summary; return the failed acceptance checks. `full`: a run of all steps, where a missing
    output is a failure (an --only run just reports it)."""
    failed = []
    km2 = lambda g: g.to_crs(config.CRS_METRIC).area.sum() / 1e6  # noqa: E731

    def missing(what: str) -> None:
        print(f"  {what}: not built yet")
        if full:
            failed.append(f"{what} missing")

    print("\nSummary")
    print(f"  city boundary {km2(boundary):,.1f} km² · study area (+{config.STUDY_BUFFER_M / 1000:.0f} km) {km2(area_gdf):,.1f} km²")
    for name, path in GRAPHS.items():
        if not path.exists():
            missing(f"{name} graph")
            continue
        n, e = count_graphml(path)
        print(f"  {name} graph: {n:,} nodes, {e:,} edges")
    for name in (*LAYERS, "bike_routes"):
        if not PARQUET[name].exists():
            missing(name)
            continue
        gdf = gpd.read_parquet(PARQUET[name])
        extra = ""
        if name == "bike_routes" and len(gdf):
            extra = f", {gdf.to_crs(config.CRS_METRIC).length.sum() / 1000:,.0f} km of route inside the study area"
        print(f"  {name}: {len(gdf):,} features{extra}")
        if len(gdf) == 0:
            failed.append(f"{name} is empty")

    stadtwald = C / "stadtwald.geojson"
    if stadtwald.exists():
        print(f"  stadtwald: {len(json.loads(stadtwald.read_text(encoding='utf-8')).get('features') or []):,} forest parcels")
    else:
        missing("stadtwald")
    mobilfunk = C / "mobilfunk.geojson"  # best effort: never a failure
    print(f"  mobilfunk: {'cached' if mobilfunk.exists() else 'not fetched (best effort; try --only mobilfunk)'}")

    zensus = gpd.read_parquet(PARQUET["zensus_hamm"]) if PARQUET["zensus_hamm"].exists() else None
    if zensus is None:
        missing("zensus_hamm")
    else:
        residents = int(zensus.loc[zensus.within(boundary.union_all()), "people"].sum())
        lo, hi = 0.9 * config.HAMM_RESIDENTS, 1.1 * config.HAMM_RESIDENTS
        ok = lo <= residents <= hi
        print(f"  Zensus 2022: {residents:,} residents inside the city boundary "
              f"(expected {config.HAMM_RESIDENTS:,} ± 10%: {'OK' if ok else 'CHECK FAILED'})")
        if not ok:
            failed.append(f"Zensus residents {residents:,} outside {lo:,.0f}–{hi:,.0f}")

    if mitte_source:
        mitte = gpd.read_parquet(PARQUET["mitte"])
        people = f", {int(zensus.loc[zensus.within(mitte.union_all()), 'people'].sum()):,} residents" if zensus is not None else ""
        print(f"  Hamm-Mitte: {km2(mitte):,.1f} km²{people} · source: {mitte_source}")
    else:
        print(f"  Hamm-Mitte: MISSING. No OSM polygon; draw {MITTE_RAW.relative_to(config.ROOT)} and run again")
        if full:
            failed.append("Hamm-Mitte polygon missing")

    if checks is None:
        print("  junction check: skipped (needs drive.graphml and junctions.parquet)")
        return failed
    # A junction node sits on one carriageway, so most exits appear twice. Numbered exits (ref = exit number)
    # are where trucks leave the motorway; rest areas (no number) are not exits.
    js = checks["junctions"]
    usable = [j for j in js if j["to_city"]]
    print(f"  motorway junction nodes: {len(js)} ({sum(j['in_city'] for j in js)} inside the city); "
          f"{len(usable)} lead into the city's drive network ({checks['drive_main_component_nodes']:,} nodes)")
    for j in sorted(js, key=lambda j: (not j["in_city"], j["ref"] is None, j["name"] or "")):
        label = " ".join(x for x in (j["name"], f"(exit {j['ref']})" if j["ref"] else None) if x) or f"node {j['osm_id']}"
        where = ", ".join(j["motorway"]) or "–"
        if j["to_city"]:
            state = "ok "
            note = "" if j["from_city"] else "; one-way here (carriageway enters from outside the study area)"
        elif j["off_graph"]:
            state, note = "-- ", f"; not on the drive network ({j['snap_m']:.0f} m away: rest area or outside)"
        else:
            state, note = "-- ", "; dead end at the study-area edge"
        print(f"    {state} {label} [{where}]{'' if j['in_city'] else ', outside the city'}{note}")
    blocked = [j for j in js if j["in_city"] and j["ref"] and not j["to_city"]]
    if not usable:
        failed.append("no motorway junction leads into the drive network")
    elif blocked:
        failed.append("numbered exits inside Hamm without a drive path into the city: "
                      + ", ".join(f"{j['name']} ({j['ref']})" for j in blocked))
    return failed


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    parser.add_argument("--zensus", type=Path, default=config.ZENSUS_ZIP,
                        help="national Zensus 2022 100 m grid, zip or csv (default: config.ZENSUS_ZIP, downloaded if absent)")
    parser.add_argument("--overpass", metavar="URL", help="Overpass server to start with (others in config.OVERPASS_URLS follow)")
    parser.add_argument("--only", help=f"comma list of steps (default: all but mobilfunk): {', '.join(STEPS)}")
    args = parser.parse_args()
    steps = DEFAULT_STEPS if args.only is None else tuple(s.strip() for s in args.only.split(",") if s.strip())
    unknown = sorted(set(steps) - set(STEPS))
    if unknown:
        raise SystemExit(f"unknown step(s) {', '.join(unknown)}; steps are: {', '.join(STEPS)}")
    if args.overpass:
        OVERPASS.insert(0, OVERPASS.pop(OVERPASS.index(args.overpass)) if args.overpass in OVERPASS else args.overpass)
    use_overpass(OVERPASS[0])
    t0 = time.time()

    print("Boundary and study area")  # always loaded: every other step needs it
    boundary, area_gdf = fetch_boundary(args.force and "boundary" in steps)
    area = area_gdf.geometry.iloc[0]
    mitte_source = None
    if "mitte" in steps or PARQUET["mitte"].exists():  # cached: reads its source, no network
        print("Hamm-Mitte")
        mitte_source = fetch_mitte(boundary, args.force and "mitte" in steps)
    if "districts" in steps:
        print("Stadtbezirke for the rent zones")
        fetch_districts(args.force)
    print("Graphs")
    graphs = fetch_graphs(area, [k for k in GRAPHS if k in steps], args.force)
    print("OSM features")
    layers = fetch_features(area, [n for n in LAYERS if n in steps], args.force)
    if "bike_routes" in steps:
        fetch_bike_routes(area, args.force)
    if "zensus" in steps:
        print("Zensus 2022 grid")
        cut_zensus_grid(area_gdf, args.zensus, args.force)
    if "stadtwald" in steps or "mobilfunk" in steps:
        print("City open data (WFS)")
    if "stadtwald" in steps:
        fetch_stadtwald(force=args.force)
    if "mobilfunk" in steps:
        fetch_mobilfunk(force=args.force)

    checks = None
    if GRAPHS["drive"].exists() and PARQUET["junctions"].exists():
        if "drive" in graphs or "junctions" in layers or not CHECKS.exists():
            print("Checking junction reachability (loads the drive graph)")
            checks = check_junctions(boundary)
        else:
            checks = json.loads(CHECKS.read_text())

    failed = summarize(boundary, area_gdf, mitte_source, checks, full=args.only is None)
    print(f"\nDone in {time.time() - t0:.0f} s.")
    if failed:
        raise SystemExit("A1 checks failed: " + "; ".join(failed))


if __name__ == "__main__":
    main()
