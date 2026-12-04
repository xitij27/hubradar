"""[A1 -> A3] Truck network for the feeder: the city's LKW-Routenplan and OSM truck restrictions.

Run after 01_fetch.py:  python pipeline/trucks.py
Reads:  config.LKW_PLAN_PDF (Stadt Hamm, LKW-Routenplan, Stand 06/2013), data/cache/drive.graphml, data/cache/junctions.parquet.
Writes: data/cache/truck_routes.parquet, the drive edges that lie on a signed LKW route of the plan (EPSG:25832);
        data/raw/truck_network.geojson, the same routes and the OSM truck restrictions as context.geojson features
        (committed, since the PDF is not: make_mock.py and 05_export.py copy it into context.geojson).
Used by 03_access (`blocked`, `truck_route_m`). Spec: docs/05_pipeline.md. Newest edition: the city's dataset
"Lkw-Routenplan der Stadt Hamm" (geoportal.ruhr) dates from 2010 and is not downloadable; this 06/2013 sheet is the latest.

The plan is a raster map, and OSM has no signed truck network for Hamm (no hgv=designated), so the routes are
digitised from the plan without placing any coordinate by hand: the page's labelled motorway junctions ("18 AS Hamm")
are matched to OSM junctions by number for a first affine fit, refined by ICP of the plan's red and yellow road
strokes onto OSM main roads (about 15 m median residual at 8.4 m per pixel). A drive edge is a route edge when most
of it lies on the plan's red strokes. Edges outside the plan sheet are never route edges.
"""
import argparse
import ast
import json
import re

import geopandas as gpd
import networkx as nx
import numpy as np
import pandas as pd
import shapely

import config

DPI = 100                                       # 8.4 m per pixel; route strokes are 4-5 px wide
LEGEND_X = 0.83                                 # right 17 % of the sheet: legend and title block
MAIN_ROADS = {"trunk", "primary", "secondary", "tertiary", "trunk_link", "primary_link", "secondary_link", "tertiary_link"}
NEVER_ROUTE = {"motorway", "motorway_link", "service", "track", "living_street", "pedestrian"}
ICP_GATES_M = (400, 300, 200, 150, 100, 80, 60, 50, 40, 40, 40, 40)
SAMPLE_M = 8
ROUTE_SHARE = 0.6                               # share of an edge's samples on red strokes
SHORT_EDGE_M = 40                               # shorter edges count only between two route edges


# --- OSM restrictions -------------------------------------------------------------------------------------------

def _values(v):
    """OSM tag value(s) as strings; osmnx keeps merged ways' values as a list (a string after graphml)."""
    if isinstance(v, str) and v.startswith("["):
        v = ast.literal_eval(v)
    return [x for x in (v if isinstance(v, list) else [v]) if isinstance(x, str)]


def _min_number(v):
    """Smallest metric number in a tag ('3,5 m' -> 3.5); None if there is none (default, below_default, 12'6")."""
    nums = [float(n.replace(",", ".")) for s in _values(v) if "'" not in s and '"' not in s
            for n in re.findall(r"\d+(?:[.,]\d+)?", s)[:1]]
    return min(nums) if nums else None


def blocked(edges):
    """Per drive edge, what stops a 7.5 t feeder: kind 'ban' (hgv=no) > 'height' > 'weight', else None; value in m or t."""
    col = lambda c: edges[c] if c in edges else pd.Series(None, index=edges.index, dtype=object)
    ban = col("hgv").map(lambda v: "no" in _values(v)).astype(bool)
    height = col("maxheight").map(_min_number).astype(float)
    weight = col("maxweight").map(_min_number).astype(float)
    kind = pd.Series(None, index=edges.index, dtype=object)
    kind[weight < config.FEEDER_MAX_WEIGHT_T] = "weight"
    kind[height < config.MIN_CLEARANCE_M] = "height"
    kind[ban] = "ban"
    value = weight.where(kind == "weight", height.where(kind == "height"))
    return pd.DataFrame({"kind": kind, "value": value})


# --- Digitising the plan ----------------------------------------------------------------------------------------

def render_plan(pdf=config.LKW_PLAN_PDF, dpi=DPI):
    """The plan sheet as an RGB array, and its motorway-junction labels as (number, x0, y) in pixels."""
    import pymupdf  # only this step reads PDFs
    if not pdf.exists():
        raise SystemExit(f"{pdf} not found: copy the event material folder materials/ into the repo root")
    page = pymupdf.open(pdf)[0]
    pix = page.get_pixmap(dpi=dpi)
    img = np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)[..., :3].copy()
    s, rot = dpi / 72, page.rotation_matrix  # the sheet is stored portrait and shown landscape
    labels = []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            m = re.match(r"(\d+)\s+(AS\b|Kamener Kreuz)", " ".join(sp["text"] for sp in line["spans"]).strip())
            if m:
                r = pymupdf.Rect(line["bbox"]) * rot
                labels.append((m.group(1), r.x0 * s, (r.y0 + r.y1) / 2 * s))
    return img, labels


def _masks(img):
    r, g, b = (img[..., i].astype(int) for i in range(3))
    return {"route": (r > 200) & (g > 20) & (g < 100) & (b < 70),   # orange-red: Beschilderte LKW-Routen
            "yellow": (r > 200) & (g > 200) & (b < 60),             # Hauptverkehrsstraßen
            "blue": (b > 180) & (r < 60) & (g < 150)}               # motorways, junction dots


def _dot(blue, x0, y):
    """Centre of the densest 9x9 px blue box in the 50x50 px window left of a junction label: the junction dot."""
    xa, ya, k = int(x0 - 45), int(y - 25), 9
    c = np.pad(blue[ya:ya + 50, xa:xa + 50].astype(int), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    box = c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]
    iy, ix = np.unravel_index(box.argmax(), box.shape)
    return xa + ix + k / 2, ya + iy + k / 2


def _fit(P, Q):
    """Least-squares affine A (3x2) with [x y 1] @ A = [E N]."""
    return np.linalg.lstsq(np.c_[P, np.ones(len(P))], Q, rcond=None)[0]


def _apply(A, P):
    return np.c_[P, np.ones(len(P))] @ A


def _sample(geoms, step):
    """Points every `step` m along each line, both ends included: (n, 2) coordinates and each point's line index."""
    n = np.maximum(2, np.ceil(shapely.length(geoms) / step).astype(int) + 1)
    idx = np.repeat(np.arange(len(geoms)), n)
    frac = np.concatenate([np.linspace(0, 1, k) for k in n])
    return shapely.get_coordinates(shapely.line_interpolate_point(geoms[idx], frac, normalized=True)), idx


def georeference(img, labels, junctions, roads):
    """Affine pixel -> EPSG:25832, and a quality report. junctions (with `ref`) and roads (main-road lines) in 25832."""
    masks = _masks(img)
    j = junctions[junctions["ref"].map(lambda r: isinstance(r, str))]
    ref = {r: (g.x.mean(), g.y.mean()) for r, g in j.geometry.groupby(j["ref"])}  # one node per carriageway
    pairs = [(_dot(masks["blue"], x0, y), ref[n]) for n, x0, y in labels if n in ref]
    assert len(pairs) >= 3, f"LKW plan: only {len(pairs)} junction labels matched OSM junction refs, need 3"
    A = _fit(np.array([p for p, _ in pairs]), np.array([q for _, q in pairs]))

    road_pts, _ = _sample(roads.geometry.values, 10)
    tree = shapely.STRtree(shapely.points(road_pts))
    ys, xs = np.nonzero((masks["route"] | masks["yellow"])[:, : int(img.shape[1] * LEGEND_X)])
    px = np.c_[xs, ys][::2].astype(float)
    for gate in ICP_GATES_M:  # shrinking gate: far pixels (labels, symbols, roads OSM lacks) drop out
        U = _apply(A, px)
        near = road_pts[tree.nearest(shapely.points(U))]
        d = np.linalg.norm(near - U, axis=1)
        A = _fit(px[d < gate], near[d < gate])
    d = d[d < gate]
    sx, sy = np.linalg.norm(A[0]), np.linalg.norm(A[1])
    report = {"control_points": len(pairs), "median_m": round(float(np.median(d)), 1), "p90_m": round(float(np.percentile(d, 90)), 1),
              "m_per_px": (round(float(sx), 2), round(float(sy), 2)), "rotation_deg": round(float(np.degrees(np.arctan2(A[0, 1], A[0, 0]))), 2)}
    # A projected city map has one scale and no rotation; a fit that drifted off breaks these.
    assert report["median_m"] < 25 and report["p90_m"] < 60, f"LKW plan georeference too loose: {report}"
    assert abs(sx / sy - 1) < 0.02 and abs(report["rotation_deg"]) < 1, f"LKW plan georeference distorted: {report}"
    return A, report


def mark_routes(edges, img, A):
    """True for drive edges (25832, index u, v, key) that lie mostly on the plan's red strokes."""
    red = _masks(img)["route"]
    red = red | np.roll(red, 1, 0) | np.roll(red, -1, 0) | np.roll(red, 1, 1) | np.roll(red, -1, 1)  # 1 px tolerance
    pts, idx = _sample(edges.geometry.values, SAMPLE_M)
    xy = np.rint(np.c_[pts, np.ones(len(pts))] @ np.linalg.inv(np.r_[A.T, [[0, 0, 1]]]).T)[:, :2].astype(int)
    inside = (xy[:, 0] >= 0) & (xy[:, 0] < red.shape[1]) & (xy[:, 1] >= 0) & (xy[:, 1] < red.shape[0])
    on = np.zeros(len(pts), bool)
    on[inside] = red[xy[inside, 1], xy[inside, 0]]
    share = np.bincount(idx, on, minlength=len(edges)) / np.bincount(idx, minlength=len(edges))
    eligible = ~edges["highway"].map(lambda v: set(_values(v)) <= NEVER_ROUTE).to_numpy()
    hit = (share >= ROUTE_SHARE) & eligible
    long = hit & (shapely.length(edges.geometry.values) >= SHORT_EDGE_M)
    # A short edge counts only between two route edges, so side streets crossing a red stroke stay off the network.
    u, v = edges.index.get_level_values("u"), edges.index.get_level_values("v")
    ends = set(u[long]) | set(v[long])
    return pd.Series(long | (hit & ~long & u.isin(list(ends)) & v.isin(list(ends))), index=edges.index)


def digitise(edges, junctions, pdf=config.LKW_PLAN_PDF):
    """Drive edges on signed LKW routes (GeoDataFrame, 25832) and the georeference report."""
    img, labels = render_plan(pdf)
    roads = edges[edges["highway"].map(lambda v: bool(set(_values(v)) & MAIN_ROADS))]
    A, report = georeference(img, labels, junctions, roads)
    on = mark_routes(edges, img, A)
    report["route_km"] = round(float(edges.geometry[on].length.sum()) / 1000 / 2, 1)  # two-way streets are two edges
    tags = edges.loc[on].filter(["name", "ref", "highway"]).map(lambda v: (_values(v) or [None])[0])  # merged ways: first value
    return gpd.GeoDataFrame(tags, geometry=edges.geometry[on], crs=edges.crs), report


# --- Uses in 03_access and 05_export ----------------------------------------------------------------------------

def truck_route_m(G, routes, nodes):
    """Drive metres from the nearest LKW-route node to each node (route -> site, as the feeder drives); None if unreachable.
    G is the feeder graph, i.e. with `blocked` edges removed."""
    sources = (set(routes.index.get_level_values("u")) | set(routes.index.get_level_values("v"))) & set(G.nodes)
    d = nx.multi_source_dijkstra_path_length(G, sources, weight="length") if sources else {}
    return {n: (round(d[n]) if n in d else None) for n in nodes}


def _label(row):
    for c in ("ref", "name"):
        vals = _values(row.get(c))
        if vals:
            return vals[0]
    return None


def _round6(geom):
    return shapely.transform(geom, lambda c: np.round(c, 6))


def context_features(routes, edges):
    """context.geojson features: `truck_route` lines merged per road, `truck_restriction` points (WGS84, 6 decimals)."""
    feats = []
    r = gpd.GeoDataFrame({"name": [_label(row) for _, row in routes.iterrows()]}, geometry=routes.geometry.values, crs=routes.crs)
    for name, g in r.groupby(r["name"].fillna(""), sort=True):
        line = shapely.line_merge(shapely.union_all(g.geometry.values)).simplify(5)
        geom = gpd.GeoSeries([line], crs=routes.crs).to_crs(config.CRS_WGS84).iloc[0]
        feats.append({"type": "Feature", "geometry": shapely.geometry.mapping(_round6(geom)),
                      "properties": {"layer": "truck_route", "name": name or None}})
    b = blocked(edges)
    hit = edges[b["kind"].notna()]
    pts = gpd.GeoSeries(shapely.line_interpolate_point(hit.geometry.values, 0.5, normalized=True), crs=edges.crs).to_crs(config.CRS_WGS84)
    seen = set()
    for (_, row), p, kind, value in zip(hit.iterrows(), pts, b.loc[hit.index, "kind"], b.loc[hit.index, "value"]):
        key = (kind, round(p.x, 4), round(p.y, 4))  # both directions of a two-way street
        if key in seen:
            continue
        seen.add(key)
        feats.append({"type": "Feature", "geometry": shapely.geometry.mapping(_round6(p)),
                      "properties": {"layer": "truck_restriction", "name": _label(row), "kind": kind,
                                     "value": None if pd.isna(value) else float(value)}})
    return feats


def _selfcheck():
    assert _min_number("3,5 m") == 3.5 and _min_number("['4', '3.2']") == 3.2
    assert _min_number("default") is None and _min_number("12'6\"") is None and _min_number(float("nan")) is None
    e = pd.DataFrame({"hgv": ["no", "destination", None, None], "maxheight": [None, "3.2", "4", None],
                      "maxweight": [None, None, "2.5", "['7.5', '30']"]})
    assert blocked(e)["kind"].fillna("").tolist() == ["ban", "height", "weight", ""]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    _selfcheck()
    out = config.CACHE / "truck_routes.parquet"
    if out.exists() and not args.force:
        print(f"{out.name} exists, skipping (--force to redo)")
        return
    import osmnx as ox
    edges = ox.graph_to_gdfs(ox.load_graphml(config.CACHE / "drive.graphml"), nodes=False).to_crs(config.CRS_METRIC)
    junctions = gpd.read_parquet(config.CACHE / "junctions.parquet").to_crs(config.CRS_METRIC)
    routes, report = digitise(edges, junctions)
    routes.to_parquet(out)
    fc = {"type": "FeatureCollection", "features": context_features(routes, edges)}
    config.TRUCK_NETWORK.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {out.name}: {len(routes)} edges, {report}; {config.TRUCK_NETWORK.name}: {len(fc['features'])} features")


if __name__ == "__main__":
    main()
