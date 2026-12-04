"""[A1] Fetch and cache all raw data. The ONLY pipeline step that uses the network.

Spec: docs/05_pipeline.md (01_fetch). Acceptance: docs/07_tasks.md (A1).
Outputs (data/cache/): bike.graphml, drive.graphml, boundary.parquet, mitte.parquet, pois.parquet,
parking.parquet, brownfield.parquet, pedestrian.parquet, water.parquet, protected.parquet, rail.parquet,
junctions.parquet, schools.parquet, bike_routes.parquet, zensus_hamm.parquet; from the city's open data (WFS):
stadtwald.geojson and, best effort, mobilfunk.geojson.
Skip outputs that exist unless --force.

PARTIAL: boundary, drive graph and junctions are implemented, because pipeline/trucks.py and pipeline/traffic.py need
them; protected (OSM) and stadtwald (Stadt Hamm, "Wald der Stadt Hamm") because pipeline/nature.py needs them; mobilfunk
(Stadt Hamm, "Mobilfunkabdeckung 4G und 5G") is fetched if the city's server answers and is not used yet. Everything
else is still TODO(A1) and is reported, not raised, so this file can run now.
Usage: python pipeline/01_fetch.py [--only boundary,drive,junctions,protected,stadtwald,mobilfunk] [--force]
"""
import argparse
import json
import re
from collections import Counter

import config

DONE = ("boundary", "drive", "junctions", "protected", "stadtwald", "mobilfunk")   # implemented steps, in run order
TODO = ("bike", "mitte", "pois", "parking", "brownfield", "pedestrian", "water", "rail", "schools",
        "bike_routes", "zensus")

# OSM tags per feature layer (docs/05_pipeline.md, 01_fetch table). A feature matching any tag is returned.
OSM_TAGS = {
    "junctions": {"highway": "motorway_junction"},
    "protected": {"boundary": "protected_area", "leisure": "nature_reserve"},
}
# Tags nature.py reads to classify a protected area (OSM wiki DE:Tag:boundary=protected_area, Key:protect_class).
PROTECTED_KEEP = ("name", "boundary", "leisure", "protect_class", "protection_title", "short_protection_title",
                  "designation", "ref:DE", "operator", "wikidata")


def _ox():
    """osmnx with the settings of docs/05_pipeline.md, set before any download."""
    import osmnx as ox
    ox.settings.use_cache = True
    ox.settings.timeout = 300
    ox.settings.cache_folder = str(config.CACHE / "osmnx")        # HTTP cache stays inside the git-ignored cache
    for tag in ("maxheight", "maxweight", "hgv", "cycleway", "bicycle"):
        if tag not in ox.settings.useful_tags_way:
            ox.settings.useful_tags_way.append(tag)
    if "railway" not in ox.settings.useful_tags_node:              # level crossings, used by traffic.py
        ox.settings.useful_tags_node.append("railway")
    return ox


def fetch_boundary(force=False):
    """City polygon -> boundary.parquet; returns the study area (boundary + 5 km, WGS84 polygon)."""
    import geopandas as gpd
    out = config.CACHE / "boundary.parquet"
    if out.exists() and not force:
        boundary = gpd.read_parquet(out)
    else:
        boundary = _ox().geocode_to_gdf(config.PLACE)[["geometry"]]
        boundary.to_parquet(out)
        print(f"wrote {out.name}")
    return boundary.to_crs(config.CRS_METRIC).buffer(config.STUDY_BUFFER_M).to_crs(config.CRS_WGS84).iloc[0]


def fetch_graphs(area, kinds=("drive",), force=False):
    """Drive graph with speeds and travel times -> drive.graphml. The bike graph is TODO(A1)."""
    ox = _ox()
    for kind in kinds:
        out = config.CACHE / f"{kind}.graphml"
        if kind != "drive":
            print(f"TODO(A1): {out.name} not implemented yet")
            continue
        if out.exists() and not force:
            print(f"{out.name} exists, skipping (--force to redo)")
            continue
        G = ox.graph_from_polygon(area, network_type="drive")
        G = ox.routing.add_edge_speeds(G)
        G = ox.routing.add_edge_travel_times(G)
        ox.save_graphml(G, out)
        print(f"wrote {out.name}: {G.number_of_nodes()} nodes, {G.number_of_edges()} edges")


def fetch_features(area, names=("junctions",), force=False):
    """Feature layers -> <name>.parquet. Implemented: junctions (highway=motorway_junction nodes) and protected
    (boundary=protected_area or leisure=nature_reserve areas, with the tags in PROTECTED_KEEP)."""
    for name in names:
        out = config.CACHE / f"{name}.parquet"
        if name not in OSM_TAGS:
            print(f"TODO(A1): {out.name} not implemented yet")
            continue
        if out.exists() and not force:
            print(f"{out.name} exists, skipping (--force to redo)")
            continue
        g = _ox().features_from_polygon(area, tags=OSM_TAGS[name])
        if name == "junctions":
            g = g[g.geometry.geom_type == "Point"].reset_index()
            keep = [c for c in ("id", "name", "ref") if c in g.columns]
            g = g[keep + ["geometry"]]
            g.to_parquet(out)
            labels = sorted({str(n) for n in g["name"].dropna()}) if "name" in g else []
            print(f"wrote {out.name}: {len(g)} junctions, e.g. {', '.join(labels[:8])}")
        else:
            g = g[g.geometry.geom_type.isin(["Polygon", "MultiPolygon"])].reset_index()
            keep = [c for c in ("element", "element_type", "id", "osmid", *PROTECTED_KEEP) if c in g.columns]
            g = g[keep + ["geometry"]]
            g.to_parquet(out)
            titles = Counter(str(t) for t in g["protection_title"].dropna()) if "protection_title" in g else Counter()
            print(f"wrote {out.name}: {len(g)} areas; protection_title: {dict(titles.most_common(8)) or 'none tagged'}")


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


def cut_zensus_grid(*args, **kwargs):
    """TODO(A1): see the module docstring and the linked spec."""
    raise NotImplementedError


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    parser.add_argument("--only", default=",".join(DONE), help=f"comma list of steps; implemented: {', '.join(DONE)}")
    args = parser.parse_args()
    steps = [s.strip() for s in args.only.split(",") if s.strip()]
    area = fetch_boundary(force=args.force and "boundary" in steps)
    if "drive" in steps:
        fetch_graphs(area, ("drive",), force=args.force)
    feature_steps = [s for s in OSM_TAGS if s in steps]
    if feature_steps:
        fetch_features(area, feature_steps, force=args.force)
    if "stadtwald" in steps:
        fetch_stadtwald(force=args.force)
    if "mobilfunk" in steps:
        fetch_mobilfunk(force=args.force)
    for s in steps:
        if s not in DONE:
            print(f"TODO(A1): step '{s}' not implemented yet")
    print(f"not implemented yet (A1): {', '.join(TODO)}")


if __name__ == "__main__":
    main()
