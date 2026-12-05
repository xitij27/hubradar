"""Logistics sites from data/raw/points.csv as context features (docs/02_data_contract.md, v1.5).

The file is kept by hand: carrier depots (layer `depot`), MultiHub Westfalen (`multihub`) and other logistics sites such
as terminals, ports and warehouses (`logistics`). Positions come from OpenStreetMap (column `osm`) and stay
`coord_verified: false` until a human has checked them on a map. make_mock.py reads this now and 05_export.py later;
03_access.py takes `depot`/`multihub` rows for `depot_km`. No network.
"""
import csv

import config

PROPS = ("id", "name", "category", "status", "operator", "osm", "source", "note_en", "note_de")


def features(path=config.POINTS):
    """One Point feature per row; a row without coordinates is skipped and named, never placed."""
    if not path.exists():
        return []
    out = []
    for r in csv.DictReader(open(path, encoding="utf-8")):
        if not (r.get("lat") or "").strip() or not (r.get("lon") or "").strip():
            print(f"points.csv: {r['id']} has no coordinates, skipped")
            continue
        props = {"layer": r["layer"].strip(), **{k: (r.get(k) or "").strip() or None for k in PROPS},
                 "coord_verified": (r.get("coord_verified") or "").strip().lower() == "true"}
        out.append({"type": "Feature", "properties": props,
                    "geometry": {"type": "Point", "coordinates": [round(float(r["lon"]), 6), round(float(r["lat"]), 6)]}})
    return out
