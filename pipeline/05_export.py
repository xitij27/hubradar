"""[A3] Write the contract files web/public/data/{meta.json, demand.geojson, context.geojson}, then validate.

Spec: docs/05_pipeline.md (05_export) and docs/02_data_contract.md (v1.8). Must end with validate_contract.main() == 0.
meta.json carries `reach_sample` (03_access), the 2 km bike-network demand at sample hexes that
the web app calibrates its reach radius against. Since v1.8 there are no candidate sites: the web app ranks the hexes,
so sites.geojson, catchments.geojson, network.json and tour.json are no longer written (old copies are deleted).
context.geojson: pedestrian and living streets (`pedestrian_zone`, the geometry `pressure` uses), model quarters if
data/raw/model_quarters.geojson exists, bicycle route relations (`bike_main_route`), water, major roads (`streets`),
motorway junctions, plots a hub could use (`plot`: car parks ≥ PLOT_MIN_M2, parking garages, brownfield lots
≥ PLOT_MIN_M2; contract v1.10), and the frozen layers data/raw/truck_network.geojson, traffic_2018.geojson, nature.geojson,
rent_zones.geojson (contract v1.13) and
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
from trucks import _round6, _values

RETIRED = ("sites.geojson", "catchments.geojson", "network.json", "tour.json")   # no longer in the contract (v1.8)
GARAGE = {"multi-storey", "underground", "rooftop"}                    # OSM parking=*: a building, any size (≥ 100 m² indoors)
STREET_PARKING = {"street_side", "lane", "on_kerb", "half_on_kerb", "layby"}  # strips along a street: no room to turn a truck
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

    # Plots a hub could use: OSM knows their size and type, not whether they are free (docs/02_data_contract.md, `plot`).
    park = gpd.read_parquet(config.CACHE / "parking.parquet").to_crs(config.CRS_METRIC)
    park = park[park.geom_type.isin(["Polygon", "MultiPolygon"]).values & park.intersects(city).values]
    kind = park["parking"].map(_json)
    garage = kind.isin(GARAGE).values
    lot = ~garage & ~kind.isin(STREET_PARKING).values & (park.area >= config.PLOT_MIN_M2).values
    brown = gpd.read_parquet(config.CACHE / "brownfield.parquet").to_crs(config.CRS_METRIC)
    brown = brown[(brown["landuse"] == "brownfield").values & brown.intersects(city).values & (brown.area >= config.PLOT_MIN_M2).values]
    for land, g in (("car_park", park[lot]), ("parking_garage", park[garage]), ("brownfield", brown)):
        acc = g["access"] if "access" in g else [None] * len(g)
        feats += _features(g.geometry.values, [{"layer": "plot", "id": f"osm:{e}/{i}", "land": land, "name": _json(n), "area_m2": round(a),
                                                "access": _json(x)} for e, i, n, a, x in zip(g["element"], g["id"], g["name"], g.area, acc)],
                           simplify_m=2)

    j = gpd.read_parquet(config.CACHE / "junctions.parquet").to_crs(config.CRS_METRIC)
    j = j[j["ref"].notna()]   # exits only: rest areas have no exit number, and trucks cannot leave the motorway there
    feats += _features(j.geometry.values, [{"layer": "junction", "name": _json(n)} for n in j.get("name", [None] * len(j))])

    for path in (config.TRUCK_NETWORK, config.TRAFFIC_NETWORK, config.NATURE_NETWORK, config.RENT_ZONES):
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
    d = gpd.read_parquet(config.CACHE / "demand_hex.parquet")
    d = d[d.pd_total > 0]
    demand = [{"type": "Feature", "geometry": shapely.geometry.mapping(_round6(g)),
               "properties": {"h3": r.h3, **{k: round(float(getattr(r, k)), 1) for k in ("pd_b2c", "pd_b2b", "pd_c2c", "pd_total")},
                              "people": int(r.people), "biz": int(r.biz)}} for r, g in zip(d.itertuples(), d.geometry)]

    context = build_context()
    meta = {"version": 1, "generated_at": dt.datetime.now(ZoneInfo("Europe/Berlin")).isoformat(timespec="seconds"),
            "reach_sample": json.loads((config.CACHE / "reach_sample.json").read_text(encoding="utf-8")),
            "calibration": {"area": "Hamm-Mitte", "parcels_per_day_2018": config.MITTE_PARCELS_PER_DAY_2018,
                            "growth": config.GROWTH, "parcels_per_day": config.MITTE_PARCELS_PER_DAY, "split": config.SPLIT},
            "sources": ["OpenStreetMap contributors (ODbL)", "Zensus 2022 (Destatis), 100 m population grid",
                        "Stadt Hamm, LKW-Routenplan (Stand 06/2013)"]
                       + (["Stadt Hamm, Verkehrsbericht 2018 (August 2018)"] if config.TRAFFIC_NETWORK.exists() else [])
                       + (["Stadt Hamm, Wald der Stadt Hamm (Open Data, dl-de/by-2-0)"] if config.NATURE_NETWORK.exists() else [])
                       + (["IHK zu Dortmund, Gewerbemietpreisspiegel 2025 (asking rents 2023/24)"] if config.RENT_ZONES.exists() else [])
                       + ["OpenStreetMap contributors (ODbL): positions of the carrier depots, MultiHub Westfalen and other "
                          "logistics sites (unverified); facts from the sources named per site"]}
    write_all({"meta.json": meta, "demand.geojson": {"type": "FeatureCollection", "features": demand},
               "context.geojson": {"type": "FeatureCollection", "features": context}})
    for fn in RETIRED:
        (config.WEB_DATA / fn).unlink(missing_ok=True)
    print(f"wrote {config.WEB_DATA}: {len(demand)} hexes, {len(context)} context features, "
          f"reach sample of {len(meta['reach_sample'])}")
    if validate_contract.main() != 0:
        raise SystemExit("validate_contract failed: see the errors above")


if __name__ == "__main__":
    main()
