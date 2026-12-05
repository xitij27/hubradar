"""[A3] Merge hand fields and metrics, compute conv_eur and units, write all web/public/data/* files, validate.

Spec: docs/05_pipeline.md (05_export) and docs/02_data_contract.md. Must end with validate_contract.main() == 0.
meta.json says "mock": false.
Sites come from data/cache/site_metrics.parquet (03_access: CSV hand fields, final knock-outs incl. the nature check,
metrics); candidates without coordinates are not in it and so not exported (03_access names them).
context.geojson: pedestrian and living streets (`pedestrian_zone`, the geometry `pressure` uses), model quarters if
data/raw/model_quarters.geojson exists, bicycle route relations (`bike_main_route`), water, major roads (`streets`),
motorway junctions, and the frozen layers data/raw/truck_network.geojson, traffic_2018.geojson, nature.geojson and
points.features() (depots, MultiHub, other logistics sites from data/raw/points.csv).
Usage: python pipeline/05_export.py
"""
import argparse
import datetime as dt
import json
from zoneinfo import ZoneInfo

import geopandas as gpd
import pandas as pd
import shapely

import config
import points
import validate_contract
from make_mock import conv_eur, units
from trucks import _round6, _values

KO = ("space", "feeder", "building", "power", "reach", "allowed")
M = ("demand_2km", "people_2km", "biz_2km", "pressure", "stem_km", "barriers", "bike_route_m", "feeder_min",
     "feeder_sensitive_m", "truck_route_m", "depot_km", "manoeuvre", "rent_m2", "conv_eur", "units", "funding",
     "available", "neighbours_50m", "planning", "synergy")
STREETS = {"motorway", "trunk", "primary", "secondary", "tertiary"}     # major roads for the offline basemap
WATER_MIN_M2 = 2000                                                     # drop ponds from the water layer


def _json(v):
    """A JSON-safe scalar: NaN / NA -> None, numpy -> Python."""
    if v is None or (not isinstance(v, str) and pd.isna(v)):
        return None
    return v.item() if hasattr(v, "item") else v


def _features(geoms_m, props, simplify_m=0):
    """GeoJSON features from EPSG:25832 geometries (WGS84 out, 6 decimals); props is a list of dicts."""
    s = gpd.GeoSeries(geoms_m, crs=config.CRS_METRIC)
    if simplify_m:
        s = s.simplify(simplify_m)
    s = s.to_crs(config.CRS_WGS84)
    return [{"type": "Feature", "geometry": shapely.geometry.mapping(_round6(g)), "properties": p}
            for g, p in zip(s, props) if g is not None and not g.is_empty]


def _parts(geom, kinds):
    """The parts of geom of the given geometry types (a clip can return a collection)."""
    parts = getattr(geom, "geoms", [geom])
    return [g for g in parts if g.geom_type in kinds and not g.is_empty]


def build_sites():
    s = gpd.read_parquet(config.CACHE / "site_metrics.parquet")
    feats = []
    for _, r in s.iterrows():
        area = _json(r["area_m2"])
        m = {k: _json(r.get(k)) for k in M}
        m.update(conv_eur=conv_eur(r["type"], area), units=units(r["type"], area))
        feats.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(r.lon, 6), round(r.lat, 6)]},
                      "properties": {"id": r["id"], "name": r["name"], "type": r["type"], "status": r["status"],
                                     "area_m2": area, "owner": r["owner"] or None, "source": r["source"],
                                     "note_en": r["note_en"], "note_de": r["note_de"],
                                     "coord_verified": bool(r["coord_verified"]), "mock": False,
                                     "ko": {k: _json(r[f"ko_{k}"]) for k in KO}, "m": m}})
    return feats


def build_context():
    city = gpd.read_parquet(config.CACHE / "boundary.parquet").to_crs(config.CRS_METRIC).geometry.iloc[0]
    region = city.buffer(config.NATURE_CLIP_M)
    feats = []

    ped = gpd.read_parquet(config.CACHE / "pedestrian.parquet").to_crs(config.CRS_METRIC)
    zone = shapely.union_all(ped.geometry.buffer(5).values).intersection(city)
    polys = _parts(zone, ("Polygon",))
    feats += _features(polys, [{"layer": "pedestrian_zone", "name": None}] * len(polys), simplify_m=2)

    mq = config.RAW / "model_quarters.geojson"
    if mq.exists():
        q = gpd.read_file(mq).to_crs(config.CRS_METRIC)
        feats += _features(q.geometry.values, [{"layer": "model_quarter", "name": n} for n in q.get("name", [None] * len(q))])

    br = gpd.read_parquet(config.CACHE / "bike_routes.parquet").to_crs(config.CRS_METRIC)
    lines = [shapely.line_merge(g.intersection(city)) for g in br.geometry]
    feats += _features(lines, [{"layer": "bike_main_route", "name": _json(n) or _json(ref)} for n, ref in zip(br["name"], br["ref"])],
                       simplify_m=10)

    w = gpd.read_parquet(config.CACHE / "water.parquet").to_crs(config.CRS_METRIC)
    w = w[w.intersects(region)]
    areas = [g for g in w.geometry[w.geom_type.isin(["Polygon", "MultiPolygon"])].intersection(region) if g.area >= WATER_MIN_M2]
    rivers = [shapely.line_merge(g) for g in w.geometry[w.geom_type.isin(["LineString", "MultiLineString"])].intersection(region)]
    feats += _features(areas + rivers, [{"layer": "water", "name": None}] * (len(areas) + len(rivers)), simplify_m=5)

    import osmnx as ox
    edges = ox.graph_to_gdfs(ox.load_graphml(config.CACHE / "drive.graphml"), nodes=False).to_crs(config.CRS_METRIC)
    major = edges[edges["highway"].map(lambda v: bool(set(_values(v)) & STREETS)).values]
    major = major[major.intersects(region)]
    names = major["name"].map(lambda v: (_values(v) or [None])[0])
    streets = [(n, shapely.line_merge(shapely.union_all(g.geometry.values))) for n, g in major.groupby(names.fillna(""))]
    feats += _features([g for _, g in streets], [{"layer": "streets", "name": n or None} for n, _ in streets], simplify_m=10)

    j = gpd.read_parquet(config.CACHE / "junctions.parquet").to_crs(config.CRS_METRIC)
    feats += _features(j.geometry.values, [{"layer": "junction", "name": _json(n)} for n in j.get("name", [None] * len(j))])

    for path in (config.TRUCK_NETWORK, config.TRAFFIC_NETWORK, config.NATURE_NETWORK):
        if path.exists():
            feats += json.loads(path.read_text(encoding="utf-8"))["features"]
    feats += points.features()
    return feats


def write_all(files):
    for fn, obj in files.items():
        (config.WEB_DATA / fn).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.parse_args()
    sites = build_sites()

    c = gpd.read_parquet(config.CACHE / "catchments.parquet")
    catchments = _features(c.geometry.values, [{"site_id": r.site_id, "r_km": int(r.r_km), "demand_pd": float(r.demand_pd),
                                                "people": int(r.people), "biz": int(r.biz)} for r in c.itertuples()],
                           simplify_m=5)

    d = gpd.read_parquet(config.CACHE / "demand_hex.parquet")
    d = d[d.pd_total > 0]
    demand = [{"type": "Feature", "geometry": shapely.geometry.mapping(_round6(g)),
               "properties": {"h3": r.h3, **{k: round(float(getattr(r, k)), 1) for k in ("pd_b2c", "pd_b2b", "pd_c2c", "pd_total")},
                              "people": int(r.people), "biz": int(r.biz)}} for r, g in zip(d.itertuples(), d.geometry)]

    context = build_context()
    meta = {"version": 1, "generated_at": dt.datetime.now(ZoneInfo("Europe/Berlin")).isoformat(timespec="seconds"),
            "mock": False,
            "calibration": {"area": "Hamm-Mitte", "parcels_per_day_2018": config.MITTE_PARCELS_PER_DAY_2018,
                            "growth": config.GROWTH, "parcels_per_day": config.MITTE_PARCELS_PER_DAY, "split": config.SPLIT},
            "sources": ["OpenStreetMap contributors (ODbL)", "Zensus 2022 (Destatis), 100 m population grid",
                        "ICEM 2018 (Banning-Parkplatz coordinates, candidate list)",
                        "OpenStreetMap contributors (ODbL): 5 site positions geocoded 5 Dec 2026, unverified",
                        "Stadt Hamm, LKW-Routenplan (Stand 06/2013)"]
                       + (["Stadt Hamm, Verkehrsbericht 2018 (August 2018)"] if config.TRAFFIC_NETWORK.exists() else [])
                       + (["Stadt Hamm, Wald der Stadt Hamm (Open Data, dl-de/by-2-0)"] if config.NATURE_NETWORK.exists() else [])
                       + ["OpenStreetMap contributors (ODbL): positions of the carrier depots, MultiHub Westfalen and other "
                          "logistics sites (unverified); facts from the sources named per site"]}
    write_all({"meta.json": meta, "sites.geojson": {"type": "FeatureCollection", "features": sites},
               "catchments.geojson": {"type": "FeatureCollection", "features": catchments},
               "demand.geojson": {"type": "FeatureCollection", "features": demand},
               "context.geojson": {"type": "FeatureCollection", "features": context},
               "network.json": json.loads((config.CACHE / "network.json").read_text(encoding="utf-8")),
               "tour.json": json.loads((config.CACHE / "tour.json").read_text(encoding="utf-8"))})
    print(f"wrote {config.WEB_DATA}: {len(sites)} sites, {len(demand)} hexes, {len(catchments)} catchments, "
          f"{len(context)} context features")
    if validate_contract.main() != 0:
        raise SystemExit("validate_contract failed: see the errors above")


if __name__ == "__main__":
    main()
