"""Validate web/public/data/* against docs/schemas/*.schema.json plus cross-file checks.

Usage: python pipeline/validate_contract.py      (exit code 1 on any error)
"""
import json
import sys

from jsonschema import Draft202012Validator

from config import SCHEMAS, WEB_DATA

FILES = {
    "meta": "meta.json",
    "demand": "demand.geojson",
    "context": "context.geojson",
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

    # Cross-file checks: the reach sample lies in Hamm and is large enough for the web app's radius fit (≥ 3 points).
    if "meta" in data:
        sample = data["meta"].get("reach_sample", [])
        if not data["meta"]["mock"] and len(sample) < 3:
            print(f"ERR  meta.json: reach_sample has {len(sample)} points, the radius fit needs at least 3")
            errors += 1
        for pt in sample:
            lon, lat = pt["coordinates"]
            if not (7.5 < lon < 8.1 and 51.5 < lat < 51.85):
                print(f"ERR  meta.json: reach_sample point outside the Hamm area ({lon}, {lat})")
                errors += 1

    print("PASS" if errors == 0 else f"FAIL ({errors} errors)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
