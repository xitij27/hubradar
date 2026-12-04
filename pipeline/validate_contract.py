"""Validate web/public/data/* against docs/schemas/*.schema.json plus cross-file checks.

Usage: python pipeline/validate_contract.py      (exit code 1 on any error)
"""
import json
import sys

from jsonschema import Draft202012Validator

from config import SCHEMAS, WEB_DATA

FILES = {
    "meta": "meta.json",
    "sites": "sites.geojson",
    "catchments": "catchments.geojson",
    "demand": "demand.geojson",
    "context": "context.geojson",
    "network": "network.json",
    "tour": "tour.json",
}


def load(name):
    return json.loads((WEB_DATA / FILES[name]).read_text(encoding="utf-8"))


def main() -> int:
    errors = 0
    data = {}
    for name, fn in FILES.items():
        path = WEB_DATA / fn
        if not path.exists():
            print(f"ERR  {fn}: missing")
            errors += 1
            continue
        data[name] = load(name)
        schema = json.loads((SCHEMAS / f"{name}.schema.json").read_text(encoding="utf-8"))
        errs = sorted(Draft202012Validator(schema).iter_errors(data[name]), key=lambda e: list(e.path))
        for e in errs[:10]:
            print(f"     {fn}: /{'/'.join(map(str, e.path))}: {e.message}")
        errors += len(errs)
        size_kb = path.stat().st_size / 1024
        print(f"{'OK ' if not errs else 'ERR'}  {fn}  ({len(errs)} errors, {size_kb:.0f} KB)")

    # Cross-file checks
    if "sites" in data:
        ids = [f["properties"]["id"] for f in data["sites"]["features"]]
        if len(ids) != len(set(ids)):
            print("ERR  sites.geojson: duplicate ids")
            errors += 1
        idset = set(ids)
        for f in data["sites"]["features"]:
            lon, lat = f["geometry"]["coordinates"]
            if not (7.5 < lon < 8.1 and 51.5 < lat < 51.85):
                print(f"ERR  sites.geojson: {f['properties']['id']} lies outside the Hamm area ({lon}, {lat})")
                errors += 1
        if "catchments" in data:
            bad = {f["properties"]["site_id"] for f in data["catchments"]["features"]} - idset
            if bad:
                print(f"ERR  catchments.geojson: unknown site_ids {sorted(bad)}")
                errors += 1
        if "network" in data:
            for n in data["network"]:
                bad = set(n["site_ids"]) - idset
                if bad or len(n["site_ids"]) != n["k"]:
                    print(f"ERR  network.json: k={n['k']} has unknown ids {sorted(bad)} or wrong length")
                    errors += 1
        if "tour" in data and data["tour"]["site_id"] not in idset:
            print("ERR  tour.json: site_id not in sites")
            errors += 1
        if "meta" in data:
            mock_flags = {f["properties"]["mock"] for f in data["sites"]["features"]}
            if data["meta"]["mock"] is False and True in mock_flags:
                print("ERR  meta.json says real data but sites.geojson still contains mock sites")
                errors += 1

    print("PASS" if errors == 0 else f"FAIL ({errors} errors)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
