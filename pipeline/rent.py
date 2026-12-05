"""[A1 -> A3] Rent zones: the IHK's asking rents for shop units, as polygons a hex can look its rent up in.

Run after 01_fetch.py (steps boundary, districts):  python pipeline/rent.py [--selfcheck]
Reads:  data/cache/boundary.parquet, data/cache/districts.parquet (Rhynern, Bockum-Hövel, Heessen from OSM). No network.
Writes: data/raw/rent_zones.geojson: context features `rent_zone`, committed like truck_network.geojson;
        05_export.py copies it into context.geojson, and web/src/lib/suitability.js gives each hex the `rent_m2` of the
        zone its centre lies in.
Spec: docs/02_data_contract.md (rent_zone), docs/03_scoring.md (rent_m2 for a hex).

Source: IHK zu Dortmund, Gewerbemietpreisspiegel 2025, p. 20 (published 15 Dec 2025). Asking rents 2023/24 from the
ImmoScout offer database, computed by InWIS; the IHK says rents agreed in a lease are about 5-10 % lower, and calls the
figures guide values, not an official rent index. Hamm has figures for Innenstadt (1), Zentrum (2), Rhynern and
"außerhalb der Kerngebiete"; Bockum-Hövel and Heessen had no offers, so their hexes stay neutral (rent_m2 null).

Category: shop units (Ladenlokale), the only one with a figure in every zone (halls only outside the core and in
Rhynern, at the same 4.50-6.50). A hub in town is a ground-floor unit (Nürnberg: a 130 m² commercial unit; IML Herne:
a ground floor; docs/01_context.md), so the shop rate is the nearer one. rent_m2 is the middle of the range.

Outlines: zones 1 and 2 are circles on the IHK's aerial photo, not boundaries. Their centres and radius come from fitting
that photo to the OSM course of the B 63 (scale and offset, north up; mean miss about 5 m on the ground), so they are
our estimate of where the IHK drew them. Rhynern, Bockum-Hövel and Heessen are the OSM Stadtbezirke; "außerhalb der
Kerngebiete" is the rest of the city.
"""
import argparse
import json

import geopandas as gpd
import shapely

import config
from trucks import _round6

SOURCE = "IHK zu Dortmund, Gewerbemietpreisspiegel 2025, p. 20 (asking rents 2023/24, shop units)"
CIRCLE_R_M = 130   # disc radius on the IHK photo: 61 px × 3.42 m (EPSG:3857) per px × cos 51.68° ≈ 129 m
# id: (name, shop range €/m² per month or None, outline). Circles: (lon, lat) of the centre, from the fit above.
ZONES = {
    "innenstadt":    ("Hamm Innenstadt", (9.50, 16.00), (7.816745, 51.680742)),
    "zentrum":       ("Hamm Zentrum", (6.00, 14.50), (7.822567, 51.682758)),
    "rhynern":       ("Hamm Rhynern", (8.00, 12.00), "district"),
    "bockum_hoevel": ("Hamm Bockum-Hövel", None, "district"),   # IHK: no offers in 2023 and 2024
    "heessen":       ("Hamm Heessen", None, "district"),        # IHK: no offers in 2023 and 2024
    "aussen":        ("Hamm außerhalb der Kerngebiete", (6.00, 11.00), "rest"),
}


def build(city, districts):
    """Disjoint zone polygons in EPSG:25832: {id: geometry}. city: polygon; districts: {id: polygon}."""
    geoms = {}
    for zid, (_, _, outline) in ZONES.items():
        if isinstance(outline, tuple):
            pt = gpd.GeoSeries([shapely.Point(outline)], crs=config.CRS_WGS84).to_crs(config.CRS_METRIC).iloc[0]
            geoms[zid] = pt.buffer(CIRCLE_R_M, 32)
        elif outline == "district":
            geoms[zid] = districts[zid].intersection(city)
    geoms["aussen"] = city.difference(shapely.union_all(list(geoms.values())))
    return geoms


def features(geoms):
    out = []
    for zid, g in geoms.items():
        name, rng, outline = ZONES[zid]
        w = gpd.GeoSeries([g.simplify(5)], crs=config.CRS_METRIC).to_crs(config.CRS_WGS84).iloc[0]
        out.append({"type": "Feature", "geometry": shapely.geometry.mapping(_round6(w)), "properties": {
            "layer": "rent_zone", "id": zid, "name": name,
            "rent_m2": round((rng[0] + rng[1]) / 2, 2) if rng else None,
            "rent_min": rng[0] if rng else None, "rent_max": rng[1] if rng else None,
            "outline": "ihk_map" if isinstance(outline, tuple) else "osm_district" if outline == "district" else "rest_of_city",
            "source": SOURCE}})
    return out


def check(geoms, city):
    """Zones are disjoint and together cover the city; the circles lie in what the rest would be."""
    parts = list(geoms.values())
    overlap = sum(a.intersection(b).area for i, a in enumerate(parts) for b in parts[i + 1:])
    assert overlap < 1, f"zones overlap by {overlap:.0f} m²"
    assert abs(sum(g.area for g in parts) - city.area) < 1e-6 * city.area, "zones do not cover the city"
    assert all(g.area > 0 for g in parts), "an empty zone"


def selfcheck():
    city = shapely.box(400000, 5720000, 420000, 5735000)          # toy city in EPSG:25832, around Hamm
    districts = {k: shapely.box(400000 + i * 5000, 5720000, 404000 + i * 5000, 5724000)
                 for i, k in enumerate(("rhynern", "bockum_hoevel", "heessen"))}
    g = build(city, districts)
    check(g, city)
    f = {x["properties"]["id"]: x["properties"] for x in features(g)}
    assert f["innenstadt"]["rent_m2"] == 12.75 and f["aussen"]["rent_m2"] == 8.5 and f["heessen"]["rent_m2"] is None
    assert abs(g["zentrum"].area - 3.14159 * CIRCLE_R_M ** 2) < 0.01 * g["zentrum"].area
    print("selfcheck OK")


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--selfcheck", action="store_true", help="test on toy geometry and stop")
    if parser.parse_args().selfcheck:
        return selfcheck()
    city = gpd.read_parquet(config.CACHE / "boundary.parquet").to_crs(config.CRS_METRIC).union_all()
    d = gpd.read_parquet(config.CACHE / "districts.parquet").to_crs(config.CRS_METRIC)
    geoms = build(city, dict(zip(d["id"], d.geometry)))
    check(geoms, city)
    feats = features(geoms)
    config.RENT_ZONES.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False,
                                            separators=(",", ":")), encoding="utf-8")
    for zid, g in geoms.items():
        print(f"  {zid:14s} {g.area / 1e6:7.2f} km²  rent {feats[list(geoms).index(zid)]['properties']['rent_m2']}")
    print(f"wrote {config.RENT_ZONES.relative_to(config.ROOT)}")


if __name__ == "__main__":
    main()
