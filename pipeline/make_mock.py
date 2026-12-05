"""Write MOCK data to web/public/data/ that follows docs/02_data_contract.md (v1.8): meta.json, demand.geojson,
context.geojson.

The demand hexes and their reach sample are fake: density falls with distance from the centre, and the reach sample is
the straight-line 2 km sum at 30 hexes (so the web app's radius fit returns 2 km). Real, from data/raw/ when present:
the truck layers (truck_network.geojson, pipeline/trucks.py), the traffic layer (traffic_2018.geojson,
pipeline/traffic.py), the nature layer (nature.geojson, pipeline/nature.py; replaces the mock protected rectangle) and
the logistics sites (points.csv, pipeline/points.py; replace the mock depot and MultiHub). Mock shapes must never be
shown as real: meta.json carries "mock": true.

Usage: python pipeline/make_mock.py   (overwrites the real export; rerun pipeline/05_export.py to restore it)
"""
import datetime as dt
import json
import math
import random

import h3

import points

from config import (GROWTH, H3_RES, MITTE_PARCELS_PER_DAY, MITTE_PARCELS_PER_DAY_2018, NATURE_NETWORK, REACH_SAMPLE, SEED,
                    SPLIT, TRAFFIC_NETWORK, TRUCK_NETWORK, WEB_DATA)

CENTRE = (7.8165, 51.6805)  # approximate Hamm city centre, mock use only
rnd = random.Random(SEED)


def offset(lon, lat, dx_km, dy_km):
    return lon + dx_km / (111.32 * math.cos(math.radians(lat))), lat + dy_km / 110.574


def km(a, b):
    (lon1, lat1), (lon2, lat2) = a, b
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371.0 * math.asin(math.sqrt(h))


def r6(pt):
    return [round(pt[0], 6), round(pt[1], 6)]


def rect(c, w_km, h_km):
    pts = [offset(*c, dx, dy) for dx, dy in [(-w_km / 2, -h_km / 2), (w_km / 2, -h_km / 2), (w_km / 2, h_km / 2), (-w_km / 2, h_km / 2)]]
    ring = [r6(p) for p in pts]
    return [ring + [ring[0]]]


def main():
    # Demand hexes: density falls with distance; the 2 km core stands in for Hamm-Mitte and sums to 5,200.
    centre_cell = h3.latlng_to_cell(CENTRE[1], CENTRE[0], H3_RES)
    cells = []
    for cell in h3.grid_disk(centre_cell, 13):
        lat, lon = h3.cell_to_latlng(cell)
        d = km(CENTRE, (lon, lat))
        if d > 3.8:
            continue
        w = math.exp(-d / 1.1) * (0.7 + 0.6 * rnd.random())
        cells.append({"cell": cell, "c": (lon, lat), "d": d, "w": w})
    core = sum(c["w"] for c in cells if c["d"] <= 2.0)
    for c in cells:
        total = c["w"] / core * MITTE_PARCELS_PER_DAY
        c.update(pd_b2c=total * SPLIT["b2c"], pd_b2b=total * SPLIT["b2b"], pd_c2c=total * SPLIT["c2c"], pd_total=total,
                 people=round(total / 0.17), biz=round(total * 0.45 / 3.2))
    demand = {"type": "FeatureCollection", "features": [
        {"type": "Feature",
         "geometry": {"type": "Polygon", "coordinates": [[r6((lng, lat)) for lat, lng in h3.cell_to_boundary(c["cell"])] +
                                                         [r6((h3.cell_to_boundary(c["cell"])[0][1], h3.cell_to_boundary(c["cell"])[0][0]))]]},
         "properties": {"h3": c["cell"], **{k: round(c[k], 1) for k in ("pd_b2c", "pd_b2b", "pd_c2c", "pd_total")},
                        "people": c["people"], "biz": c["biz"]}} for c in cells]}

    def sums(pt, r):
        inside = [c for c in cells if km(pt, c["c"]) <= r]
        return (sum(c["pd_total"] for c in inside), sum(c["people"] for c in inside), sum(c["biz"] for c in inside))

    # Reach sample (contract v1.8): straight-line 2 km demand at 30 random hexes, so the web app's radius fit gives 2 km.
    sample = rnd.sample(cells, REACH_SAMPLE)
    reach_sample = [{"coordinates": r6(c["c"]), "demand_2km": round(sums(c["c"], 2.0)[0], 1)} for c in sample]
    trucks = json.loads(TRUCK_NETWORK.read_text(encoding="utf-8"))["features"] if TRUCK_NETWORK.exists() else []

    # Context layers (all shapes are mock).
    ctx = [
        {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": rect(CENTRE, 0.6, 0.35)},
         "properties": {"layer": "pedestrian_zone", "name": "Pedestrian zone (mock shape)"}},
        {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": rect(offset(*CENTRE, -1.6, 0.1), 1.0, 0.9)},
         "properties": {"layer": "model_quarter", "name": "Hammer Westen (mock shape)"}},
        {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": rect(offset(*CENTRE, 0.2, -1.1), 1.2, 0.7)},
         "properties": {"layer": "model_quarter", "name": "Southern city centre (mock shape)"}},
        {"type": "Feature", "geometry": {"type": "LineString", "coordinates": [r6(offset(*CENTRE, x, 1.3)) for x in (-5, -2, 0, 2, 5)]},
         "properties": {"layer": "water", "name": "Canal (mock position)"}},
        {"type": "Feature", "geometry": {"type": "Polygon", "coordinates": rect(offset(*CENTRE, 1.0, 1.9), 2.5, 0.8)},
         "properties": {"layer": "protected", "name": "Protected area (mock shape)"}},
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": r6(offset(*CENTRE, -3.0, 1.6))},
         "properties": {"layer": "multihub", "name": "MultiHub Westfalen (mock position)"}},
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": r6(offset(*CENTRE, 4.5, -3.5))},
         "properties": {"layer": "depot", "name": "Carrier depot (mock position)"}},
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": r6(offset(*CENTRE, -6.0, -4.0))},
         "properties": {"layer": "junction", "name": "Motorway junction (mock position)"}},
    ]
    # Real logistics sites from data/raw/points.csv (pipeline/points.py); a layer the file fills replaces its mock point.
    logistics = points.features()
    ctx = [f for f in ctx if f["properties"]["layer"] not in {f["properties"]["layer"] for f in logistics}] + logistics
    ctx += trucks
    # Real nature layer (OSM protected areas, the city's own forest), once pipeline/nature.py has written it.
    nature = json.loads(NATURE_NETWORK.read_text(encoding="utf-8"))["features"] if NATURE_NETWORK.exists() else []
    if nature:
        ctx = [f for f in ctx if f["properties"]["layer"] != "protected"] + nature
    # Real traffic layer (Verkehrsbericht 2018), once pipeline/traffic.py has written it; positions not yet human-checked.
    traffic = json.loads(TRAFFIC_NETWORK.read_text(encoding="utf-8"))["features"] if TRAFFIC_NETWORK.exists() else []
    ctx += traffic
    for k in range(11):
        a = 2 * math.pi * k / 11
        ctx.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": [r6(offset(*CENTRE, 0.3 * math.cos(a), 0.3 * math.sin(a))),
                                                                                             r6(offset(*CENTRE, 4 * math.cos(a), 4 * math.sin(a)))]},
                    "properties": {"layer": "bike_main_route", "name": f"Main bike route {k + 1} (mock)"}})
    for x in range(-4, 5):
        for orient in ("ns", "ew"):
            line = ([offset(*CENTRE, x, y) for y in (-4, 4)] if orient == "ns" else [offset(*CENTRE, y, x) for y in (-4, 4)])
            ctx.append({"type": "Feature", "geometry": {"type": "LineString", "coordinates": [r6(p) for p in line]},
                        "properties": {"layer": "streets", "name": None}})

    meta = {"version": 1, "generated_at": dt.datetime.now(dt.timezone(dt.timedelta(hours=1))).isoformat(timespec="seconds"),
            "mock": True, "reach_sample": reach_sample,
            "calibration": {"area": "Hamm-Mitte (mock: 2 km around the centre)", "parcels_per_day_2018": MITTE_PARCELS_PER_DAY_2018,
                            "growth": GROWTH, "parcels_per_day": MITTE_PARCELS_PER_DAY, "split": SPLIT},
            "sources": ["MOCK DATA, not for decisions"]
                       + (["Stadt Hamm, Verkehrsbericht 2018 (August 2018): traffic layer"] if traffic else [])
                       + (["OpenStreetMap contributors (ODbL): protected areas",
                           "Stadt Hamm, Wald der Stadt Hamm (Open Data, dl-de/by-2-0)"] if nature else [])
                       + (["OpenStreetMap contributors (ODbL): positions of the carrier depots, MultiHub Westfalen and "
                           "other logistics sites (unverified); facts from the sources named per site"] if logistics else [])}

    out = {"meta.json": meta, "demand.geojson": demand, "context.geojson": {"type": "FeatureCollection", "features": ctx}}
    for fn, obj in out.items():
        (WEB_DATA / fn).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    for fn in ("sites.geojson", "catchments.geojson", "network.json", "tour.json"):   # retired in contract v1.8
        (WEB_DATA / fn).unlink(missing_ok=True)
    print(f"wrote mock data to {WEB_DATA}: {len(cells)} hexes, reach sample of {len(reach_sample)}")


if __name__ == "__main__":
    main()
