"""Write MOCK data to web/public/data/ that follows docs/02_data_contract.md, so the web app can be built now.

Everything here is fake except the site coordinates in data/raw/candidates.csv (Banning-Parkplatz from ICEM 2018,
five more geocoded from OSM on 5 Dec 2026, all unverified; sites without coordinates go on a mock spiral), the truck layers, the traffic layer and the
nature layer, which are real: data/raw/truck_network.geojson, the city's LKW-Routenplan (06/2013) digitised by
pipeline/trucks.py; data/raw/traffic_2018.geojson, the Verkehrsbericht 2018 figures placed on OSM by pipeline/traffic.py;
and data/raw/nature.geojson, protected areas (OSM) and the city's own forest (Stadt Hamm open data) from
pipeline/nature.py, which replaces the mock protected rectangle; and data/raw/points.csv, the carrier depots, MultiHub
Westfalen and other logistics sites (positions from OSM, not yet human-checked; pipeline/points.py), which replace the
mock depot and MultiHub points. Mock positions, shapes and metrics must never be shown
as real: meta.json and every site carry "mock": true. Mock sites are not checked against the real nature layer (their
positions are invented); the heat map is, because it scores areas.

Usage: python pipeline/make_mock.py
"""
import csv
import datetime as dt
import itertools
import json
import math
import random

import h3
import shapely
from pyproj import Transformer

import points

from config import (CRS_METRIC, CRS_WGS84, CONV_LOT_EUR, FIT_OUT_EUR_M2, GROWTH, H3_RES, HUB_CAPACITY_PD, LOT_MANOEUVRE_M2, M2_PER_BIKE,
                    MAX_UNITS, MITTE_PARCELS_PER_DAY, MITTE_PARCELS_PER_DAY_2018, NATURE_NETWORK, RAW, SEED, SPLIT,
                    TOUR_ASSUMPTIONS, TRAFFIC_NETWORK, TRUCK_NETWORK, WEB_DATA)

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


def circle(c, r_km, n=48):
    ring = [r6(offset(*c, r_km * math.cos(2 * math.pi * i / n), r_km * math.sin(2 * math.pi * i / n))) for i in range(n)]
    return [ring + [ring[0]]]


def rect(c, w_km, h_km):
    pts = [offset(*c, dx, dy) for dx, dy in [(-w_km / 2, -h_km / 2), (w_km / 2, -h_km / 2), (w_km / 2, h_km / 2), (-w_km / 2, h_km / 2)]]
    ring = [r6(p) for p in pts]
    return [ring + [ring[0]]]


def val(v, kind=float):
    v = (v or "").strip()
    if v == "":
        return None
    if kind is bool:
        return v.lower() == "true"
    return kind(v)


def conv_eur(typ, area):
    if typ == "lot":
        return CONV_LOT_EUR
    if typ in ("building", "garage") and area is not None:
        return FIT_OUT_EUR_M2 * min(max(area, 100), 300)
    return None


def units(typ, area):
    if area is None:
        return None
    usable = area - LOT_MANOEUVRE_M2 if typ == "lot" else area
    return max(0, min(MAX_UNITS, int(usable // M2_PER_BIKE)))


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

    # Real truck layers (see docstring); a mock site's truck_route_m is its straight distance to them x 1.3 detour.
    trucks = json.loads(TRUCK_NETWORK.read_text(encoding="utf-8"))["features"] if TRUCK_NETWORK.exists() else []
    to_m = Transformer.from_crs(CRS_WGS84, CRS_METRIC, always_xy=True).transform
    truck_lines = shapely.union_all([shapely.transform(shapely.geometry.shape(f["geometry"]), to_m, interleaved=False)
                                     for f in trucks if f["properties"]["layer"] == "truck_route"])

    # Sites from candidates.csv plus two mock OSM finds.
    rows = list(csv.DictReader(open(RAW / "candidates.csv", encoding="utf-8")))
    rows += [
        {"id": "osm_parking_1", "name": "Surface car park (OSM find, mock)", "type": "lot", "status": "osm", "area_m2": "1400",
         "owner": "", "source": "OpenStreetMap amenity=parking (mock)", "note_en": "Mock OSM candidate.", "note_de": "Mock-OSM-Kandidat."},
        {"id": "osm_brownfield_1", "name": "Brownfield plot (OSM find, mock)", "type": "lot", "status": "osm", "area_m2": "2500",
         "owner": "", "source": "OpenStreetMap landuse=brownfield (mock)", "note_en": "Mock OSM candidate.", "note_de": "Mock-OSM-Kandidat."},
    ]
    sites, catchments = [], []
    for i, row in enumerate(rows):
        lat, lon = val(row.get("lat")), val(row.get("lon"))
        if lat is None or lon is None:
            ang = 2 * math.pi * i / len(rows) + 0.4
            lon, lat = offset(*CENTRE, (0.7 + 0.12 * i) * math.cos(ang), (0.7 + 0.12 * i) * math.sin(ang))
        pt = (lon, lat)
        dc = km(CENTRE, pt)
        area = val(row.get("area_m2"))
        typ = row["type"]
        d2, p2, b2 = sums(pt, 2.0)
        owner = (row.get("owner") or "").strip() or None
        rent = val(row.get("rent_m2"))
        if rent is None:
            rent = 0.0 if owner == "city" else round(4 + 5 * rnd.random(), 1)
        m = {
            "demand_2km": round(d2, 1), "people_2km": p2, "biz_2km": b2,
            "pressure": round(min(0.95, max(0.05, 0.85 - 0.3 * dc + rnd.uniform(-0.1, 0.1))), 2),
            "stem_km": round(0.3 + 0.8 * dc + 0.3 * rnd.random(), 2),
            "barriers": rnd.choice([0, 0.5, 1, 1.5, 2, 3]),
            "bike_route_m": round(50 + 750 * rnd.random()),
            "feeder_min": round(5 + 9 * rnd.random(), 1),
            "feeder_sensitive_m": round(max(0, 1500 - 500 * dc + rnd.uniform(-200, 200))),
            "truck_route_m": None if truck_lines.is_empty else round(truck_lines.distance(shapely.Point(to_m(*pt))) * 1.3),
            "depot_km": round(3 + 7 * rnd.random(), 1),
            "manoeuvre": val(row.get("manoeuvre")) if val(row.get("manoeuvre")) is not None else rnd.choice([0.5, 1]),
            "rent_m2": rent,
            "conv_eur": conv_eur(typ, area),
            "units": units(typ, area),
            "funding": val(row.get("funding")),
            "available": val(row.get("available")),
            "neighbours_50m": round(150 * rnd.random()) if typ in ("building", "garage") else round(40 * rnd.random()),
            "planning": val(row.get("planning")),
            "synergy": val(row.get("synergy")),
        }
        ko = {k: val(row.get(f"ko_{k}"), bool) for k in ("space", "feeder", "building", "power", "reach", "allowed")}
        sites.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": r6(pt)}, "properties": {
            "id": row["id"], "name": row["name"], "type": typ, "status": row["status"], "area_m2": area, "owner": owner,
            "source": row.get("source") or "", "note_en": row.get("note_en") or "", "note_de": row.get("note_de") or "",
            "coord_verified": val(row.get("coord_verified"), bool) or False, "mock": True, "ko": ko, "m": m}})
        for r in (1, 2, 3):
            d, p, b = sums(pt, r)
            catchments.append({"type": "Feature", "geometry": {"type": "Polygon", "coordinates": circle(pt, r)},
                               "properties": {"site_id": row["id"], "r_km": r, "demand_pd": round(d, 1), "people": p, "biz": b}})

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

    # Network: brute-force best k sites (mock stand-in for the MCLP), capacity per hub.
    eligible = [s for s in sites if s["properties"]["ko"]["allowed"] is not False and s["properties"]["ko"]["space"] is not False]
    bike = [(c["c"], c["pd_total"] * 0.16) for c in cells]
    total_bike = sum(d for _, d in bike)

    def covered(combo):
        load = {s["properties"]["id"]: 0.0 for s in combo}
        for pt, d in bike:
            near = [(km(pt, tuple(s["geometry"]["coordinates"])), s["properties"]["id"]) for s in combo]
            near = [n for n in near if n[0] <= 2.0]
            if near:
                load[min(near)[1]] += d
        return sum(min(v, HUB_CAPACITY_PD) for v in load.values())

    network = []
    for k in (1, 2, 3):
        best = max(itertools.combinations(eligible, k), key=covered)
        cov = covered(best)
        network.append({"k": k, "site_ids": [s["properties"]["id"] for s in best], "covered_pd": round(cov, 1),
                        "share": round(cov / total_bike, 3)})

    # Tour: 60 synthetic stops around the k=1 site, nearest-neighbour order.
    hub = next(s for s in sites if s["properties"]["id"] == network[0]["site_ids"][0])
    hp = tuple(hub["geometry"]["coordinates"])
    pool = [c for c in cells if km(hp, c["c"]) <= 2.0]
    stops = []
    for c in rnd.choices(pool, weights=[c["pd_total"] for c in pool], k=TOUR_ASSUMPTIONS["stops"]):
        stops.append(offset(*c["c"], rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12)))

    def nn_path(start, pts):
        path, rest, cur = [start], pts[:], start
        while rest:
            nxt = min(rest, key=lambda p: km(cur, p))
            rest.remove(nxt)
            path.append(nxt)
            cur = nxt
        return path + [start]

    def length(path, detour):
        return sum(km(a, b) for a, b in zip(path, path[1:])) * detour

    # The van starts at the depot nearest the hub (docs/05_pipeline.md, 04_network_tour).
    depot = min((tuple(f["geometry"]["coordinates"]) for f in ctx if f["properties"]["layer"] == "depot"), key=lambda d: km(hp, d))
    bpath, vpath = nn_path(hp, stops), nn_path(depot, stops)
    bkm, vkm = length(bpath, 1.3), length(vpath, 1.4)
    A = TOUR_ASSUMPTIONS
    tour = {"site_id": hub["properties"]["id"], "synthetic": True, "stops": [r6(p) for p in stops],
            "bike": {"km": round(bkm, 1), "min": round(bkm / A["bike_kmh"] * 60 + A["stops"] * A["min_per_stop_bike"]),
                     "geometry": [r6(p) for p in bpath]},
            "van": {"km": round(vkm, 1), "min": round(vkm / A["van_kmh_city"] * 60 + A["stops"] * A["min_per_stop_van"]),
                    "geometry": [r6(p) for p in vpath]},
            "assumptions": A}

    meta = {"version": 1, "generated_at": dt.datetime.now(dt.timezone(dt.timedelta(hours=1))).isoformat(timespec="seconds"),
            "mock": True,
            "calibration": {"area": "Hamm-Mitte (mock: 2 km around the centre)", "parcels_per_day_2018": MITTE_PARCELS_PER_DAY_2018,
                            "growth": GROWTH, "parcels_per_day": MITTE_PARCELS_PER_DAY, "split": SPLIT},
            "sources": ["MOCK DATA, not for decisions", "ICEM 2018 (Banning-Parkplatz coordinates, candidate list)",
                        "OpenStreetMap contributors (ODbL): 5 site positions geocoded 5 Dec 2026, unverified"]
                       + (["Stadt Hamm, Verkehrsbericht 2018 (August 2018): traffic layer"] if traffic else [])
                       + (["OpenStreetMap contributors (ODbL): protected areas",
                           "Stadt Hamm, Wald der Stadt Hamm (Open Data, dl-de/by-2-0)"] if nature else [])
                       + (["OpenStreetMap contributors (ODbL): positions of the carrier depots, MultiHub Westfalen and "
                           "other logistics sites (unverified); facts from the sources named per site"] if logistics else [])}

    out = {"meta.json": meta, "sites.geojson": {"type": "FeatureCollection", "features": sites},
           "catchments.geojson": {"type": "FeatureCollection", "features": catchments}, "demand.geojson": demand,
           "context.geojson": {"type": "FeatureCollection", "features": ctx}, "network.json": network, "tour.json": tour}
    for fn, obj in out.items():
        (WEB_DATA / fn).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote mock data to {WEB_DATA}: {len(sites)} sites, {len(cells)} hexes, network k=1..3, tour {len(stops)} stops")


if __name__ == "__main__":
    main()
