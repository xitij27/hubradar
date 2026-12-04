"""[A1 -> A3] Nature layer: protected areas (OpenStreetMap) and the city's own forest (Stadt Hamm open data).

Run after 01_fetch.py (steps protected, stadtwald):  python pipeline/nature.py [--force]
Reads:  data/cache/protected.parquet (OSM boundary=protected_area or leisure=nature_reserve, with their tags),
        data/cache/stadtwald.geojson (Stadt Hamm, "Wald der Stadt Hamm": city-owned and planned forest; licence
        dl-de/by-2-0), data/cache/boundary.parquet. No network.
Writes: data/raw/nature.geojson: context features `protected` (with `protect` = nsg | natura2000 | lsg) and `forest`,
        committed like truck_network.geojson; make_mock.py and 05_export.py copy it into context.geojson.
Spec: docs/05_pipeline.md (nature.py), docs/02_data_contract.md (context layers), docs/03_scoring.md (knock-out `allowed`).

Why: a hub may not go into a nature reserve (§ 23 Abs. 2 BNatSchG) or, by our decision, a Natura 2000 site (§ 34
BNatSchG requires an assessment there), nor into forest (§ 9 Abs. 1 BWaldG; ICEM 2018 pp. 14, 16, 20: sealed land, not
greenfield). A landscape protection area (§ 26 Abs. 2 BNatSchG) is drawn but is no knock-out: its rules must be checked.

Classification of an OSM area (OSM wiki DE:Tag:boundary=protected_area and Key:protect_class, read 4 Dec 2026), first
rule that matches:
  nsg         protection_title or designation "Naturschutzgebiet", short_protection_title "NSG", or protect_class 4
  natura2000  title with FFH / Fauna-Flora-Habitat / Vogelschutz / Natura 2000, short FFH / VSG / SPA, protect_class 97
              ("continentally-protected nature areas"; that this is Natura 2000 is our reading), or ref:DE shaped like
              dddd-ddd (the wiki gives Natura 2000 areas their code there)
  lsg         title "Landschaftsschutzgebiet", short "LSG", or protect_class 5 unless the title says Naturpark
  nsg         leisure=nature_reserve with no class information at all (the wiki asks NSGs to carry it in addition)
  (dropped)   everything else: Naturpark, protected biotopes and natural monuments (class 7), water, soil and heritage
              protection (12 and up); the run counts them

Cross-check: the city's forest table names each parcel's protection (column schutz, e.g. "NSG 26, LSG 53"). The run lists
parcels whose schutz names NSG, LSG or FFH while no OSM area of that class covers at least 10 % of the parcel: either
OSM lacks the area or the rules above missed it. A human looks at those before the pitch.

Other modes:  --sites       for candidates.csv rows with coordinates: inside a reserve or city forest? Distance to the
                            nearest reserve and forest (the mentor's "right next to" has no distance in any source,
                            so a human judges it from these figures and the map)
              --selfcheck   test the classification, the site check and the axis-order guard on toy data
"""
import argparse
import csv
import json
import math
import re
import sys
from collections import Counter

import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import mapping, shape

import config

TO_M = Transformer.from_crs(config.CRS_WGS84, config.CRS_METRIC, always_xy=True)
TO_LL = Transformer.from_crs(config.CRS_METRIC, config.CRS_WGS84, always_xy=True)
STRICT = ("nsg", "natura2000")                  # classes that knock out a hub (docs/03_scoring.md)
ORDER = ("lsg", "natura2000", "nsg")            # output order, weakest first, so the strict classes draw on top
RE_NATURA_REF = re.compile(r"^\d{4}-\d{3}$")    # Natura 2000 code in OSM key ref:DE (OSM wiki)
NATURA_WORDS = ("ffh", "fauna-flora-habitat", "vogelschutz", "natura 2000", "natura2000")
SCHUTZ_CLASS = {"NSG": "nsg", "LSG": "lsg", "FFH": "natura2000"}   # tokens in the city's schutz column
MIN_SHARE = 0.10                                # cross-check: share of a parcel an OSM area must cover to agree


def _s(v):
    """A tag value as a stripped string; '' for missing (None, NaN, pandas NA)."""
    if v is None:
        return ""
    s = str(v).strip()
    return "" if s.lower() in ("nan", "<na>", "none") else s


def classify(tags):
    """Protection class of an OSM area: 'nsg' | 'natura2000' | 'lsg', or None if it is not kept (module docstring)."""
    title = " ".join(_s(tags.get(k)).lower() for k in ("protection_title", "designation")).strip()
    short = _s(tags.get("short_protection_title")).upper()
    pc = re.sub(r"^(\d+)\.0$", r"\1", _s(tags.get("protect_class")).lower())   # "4.0" if a reader made it a number
    if "naturschutzgebiet" in title or short == "NSG" or pc == "4":
        return "nsg"
    if any(w in title for w in NATURA_WORDS) or short in ("FFH", "VSG", "SPA") or pc == "97" \
            or RE_NATURA_REF.match(_s(tags.get("ref:DE"))):
        return "natura2000"
    if "landschaftsschutzgebiet" in title or short == "LSG" or (pc == "5" and "naturpark" not in title):
        return "lsg"
    if _s(tags.get("leisure")) == "nature_reserve" and not (title or short or pc):
        return "nsg"
    return None


# --- geometry -----------------------------------------------------------------------------------------------------

def _reproject(tr):
    return lambda g: shapely.transform(g, lambda c: np.column_stack(tr.transform(c[:, 0], c[:, 1])))


to_m, to_ll = _reproject(TO_M), _reproject(TO_LL)


def _round6(geom):
    return shapely.transform(geom, lambda c: np.round(c, 6))


def _polys(g):
    """The polygon parts of any geometry (make_valid and intersection can return collections)."""
    if g is None or g.is_empty:
        return []
    if g.geom_type == "Polygon":
        return [g]
    if g.geom_type in ("MultiPolygon", "GeometryCollection"):
        return [p for part in g.geoms for p in _polys(part)]
    return []


def _clean(geom_m, region_m):
    """Make valid, clip to the region, simplify, drop slivers (EPSG:25832). None if nothing is left."""
    g = shapely.make_valid(geom_m)
    if region_m is not None:
        g = shapely.intersection(g, region_m)
    g = shapely.simplify(g, config.NATURE_SIMPLIFY_M, preserve_topology=True)
    parts = [p for p in _polys(g) if p.area >= config.NATURE_MIN_AREA_M2]
    if not parts:
        return None
    return parts[0] if len(parts) == 1 else shapely.MultiPolygon(parts)


def city_geom_m(g):
    """A geometry from the city's WFS in EPSG:25832, whatever order or CRS the server used. On 4 Dec 2026 it sent
    WGS84 lon/lat; a lat/lon answer is swapped back, a metric answer (the layer's own EPSG:25832) is kept as it is."""
    minx, miny = g.bounds[:2]
    if 5 < minx < 10 and 50 < miny < 53:
        return to_m(g)
    if 50 < minx < 53 and 5 < miny < 10:
        return to_m(shapely.transform(g, lambda c: np.ascontiguousarray(c[:, ::-1])))
    if 300_000 < minx < 500_000 and 5_600_000 < miny < 5_800_000:
        return g
    raise SystemExit(f"stadtwald.geojson: coordinates are neither WGS84 nor EPSG:25832 near Hamm (bounds {g.bounds})")


# --- inputs -------------------------------------------------------------------------------------------------------

def _region():
    """City boundary + NATURE_CLIP_M, EPSG:25832."""
    import geopandas as gpd
    path = config.CACHE / "boundary.parquet"
    if not path.exists():
        raise SystemExit(f"{path} missing: run python pipeline/01_fetch.py --only boundary,protected,stadtwald first")
    b = gpd.read_parquet(path).to_crs(config.CRS_METRIC)
    return shapely.union_all(b.geometry.values).buffer(config.NATURE_CLIP_M)


def _osm_id(tags):
    el = _s(tags.get("element")) or _s(tags.get("element_type"))
    oid = tags.get("id") if _s(tags.get("id")) else tags.get("osmid")
    try:
        return f"osm:{el or 'way'}/{int(float(oid))}"
    except (TypeError, ValueError):
        return f"osm:{el or 'area'}/{_s(oid) or 'unknown'}"


def load_reserves(region_m):
    """OSM protected areas kept by classify(), clipped: ([(geometry EPSG:25832, properties)], Counter of dropped)."""
    path = config.CACHE / "protected.parquet"
    if not path.exists():
        print(f"{path.name} missing: run python pipeline/01_fetch.py --only protected (reserves are left out)")
        return [], Counter()
    import geopandas as gpd
    gdf = gpd.read_parquet(path).to_crs(config.CRS_METRIC)
    out, dropped = [], Counter()
    for _, row in gdf.iterrows():
        tags = row.drop(labels="geometry").to_dict()
        cls = classify(tags)
        if cls is None:
            dropped[_s(tags.get("protection_title")) or f"protect_class {_s(tags.get('protect_class')) or '-'}"] += 1
            continue
        geom = _clean(row.geometry, region_m)
        if geom is None:
            dropped["outside the city + 1 km"] += 1
            continue
        out.append((geom, {"layer": "protected", "id": _osm_id(tags), "name": _s(tags.get("name")) or None, "protect": cls}))
    out.sort(key=lambda gp: (ORDER.index(gp[1]["protect"]), gp[1]["name"] or "", gp[1]["id"]))
    return out, dropped


def _number(v):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def load_forests(region_m):
    """The city's forest parcels: [(geometry EPSG:25832, properties)], ordered by the server's feature id."""
    path = config.CACHE / "stadtwald.geojson"
    if not path.exists():
        print(f"{path.name} missing: run python pipeline/01_fetch.py --only stadtwald (forest is left out)")
        return []
    fc = json.loads(path.read_text(encoding="utf-8"))
    out = []
    for i, f in enumerate(fc.get("features") or []):
        if not f.get("geometry"):
            continue
        geom = _clean(city_geom_m(shape(f["geometry"])), region_m)
        if geom is None:
            continue
        p = f.get("properties") or {}
        fid = _s(f.get("id")).split(".")[-1] or _s(p.get("fid")) or str(i)
        schutz = _s(p.get("schutz"))
        out.append((geom, {
            "layer": "forest", "id": f"stadtwald:{fid}", "name": _s(p.get("flaeche")) or None,
            "wald_nr": _s(p.get("wald_nr")) or None, "schutz": None if schutz in ("", "-") else schutz,
            "leitziel": _s(p.get("leitziel")) or None, "area_m2": _number(p.get("groesse")),
        }))
    out.sort(key=lambda gp: (len(gp[1]["id"]), gp[1]["id"]))   # numeric id order, stable across runs
    return out


# --- checks -------------------------------------------------------------------------------------------------------

def cross_check(forests, reserves):
    """Per class token (NSG, LSG, FFH): parcels naming it, parcels OSM agrees on, and the disagreeing parcels."""
    union = {c: shapely.union_all([g for g, p in reserves if p["protect"] == c]) for c in ORDER}
    stats = {t: [0, 0, []] for t in SCHUTZ_CLASS}
    for g, p in forests:
        s = (p["schutz"] or "").upper()
        for token, cls in SCHUTZ_CLASS.items():
            if not re.search(rf"\b{token}\b", s):
                continue
            u = union[cls]
            share = shapely.intersection(g, u).area / g.area if g.area and not u.is_empty else 0.0
            stats[token][0] += 1
            if share >= MIN_SHARE:
                stats[token][1] += 1
            else:
                stats[token][2].append((p["wald_nr"], p["name"], p["schutz"], share))
    return stats


def site_status(lon, lat, reserves, forests):
    """For a site (WGS84): the reserve (nsg, natura2000) or city forest it lies in, if any, which fails `allowed`; and
    the distances to the nearest such reserve and forest in metres (None if there is none). reserves and forests are
    lists of (geometry EPSG:25832, properties), as load_output() returns them."""
    pt = shapely.Point(*TO_M.transform(lon, lat))
    strict = [(g, p) for g, p in reserves if p.get("protect") in STRICT]
    inside = next((p for g, p in strict if g.covers(pt)), None) or next((p for g, p in forests if g.covers(pt)), None)
    return {"inside": inside,
            "reserve_m": min((g.distance(pt) for g, _ in strict), default=None),
            "forest_m": min((g.distance(pt) for g, _ in forests), default=None)}


def load_output(path=config.NATURE_NETWORK):
    """nature.geojson as metric geometries: (reserves, forests), each a list of (geometry EPSG:25832, properties).
    For 05_export.py: a site with site_status(...)["inside"] fails the knock-out `allowed` (docs/05_pipeline.md)."""
    fc = json.loads(path.read_text(encoding="utf-8"))
    reserves, forests = [], []
    for f in fc["features"]:
        (forests if f["properties"]["layer"] == "forest" else reserves).append((to_m(shape(f["geometry"])), f["properties"]))
    return reserves, forests


def print_sites():
    if not config.NATURE_NETWORK.exists():
        raise SystemExit(f"{config.NATURE_NETWORK.name} missing: run python pipeline/nature.py first")
    reserves, forests = load_output()
    fmt = lambda m: "–" if m is None else f"{m:,.0f} m"
    with open(config.RAW / "candidates.csv", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            if not (_s(r.get("lat")) and _s(r.get("lon"))):
                print(f"{r['id']}: no coordinates yet")
                continue
            s = site_status(float(r["lon"]), float(r["lat"]), reserves, forests)
            where = s["inside"]
            verdict = (f"INSIDE {where.get('protect') or 'city forest'} {where.get('name') or where.get('wald_nr') or ''}"
                       f" -> allowed fails" if where else "outside")
            print(f"{r['id']}: {verdict}; nearest reserve {fmt(s['reserve_m'])}, nearest city forest {fmt(s['forest_m'])}")


# --- run ----------------------------------------------------------------------------------------------------------

def _feature(geom_m, props):
    return {"type": "Feature", "geometry": mapping(_round6(to_ll(geom_m))), "properties": props}


def build(region_m):
    reserves, dropped = load_reserves(region_m)
    forests = load_forests(region_m)
    return reserves, forests, dropped


def report(reserves, forests, dropped, size_kb):
    for cls in reversed(ORDER):
        names = sorted({p["name"] or "(no name)" for _, p in reserves if p["protect"] == cls})
        ha = sum(g.area for g, p in reserves if p["protect"] == cls) / 1e4
        print(f"  {cls}: {len(names)} areas, {ha:,.0f} ha within the city + {config.NATURE_CLIP_M} m: {'; '.join(names[:12])}"
              f"{' …' if len(names) > 12 else ''}")
    if dropped:
        print(f"  dropped (not a reserve class we use): {dict(dropped.most_common(10))}")
    print(f"  city forest: {len(forests)} parcels, {sum(g.area for g, _ in forests) / 1e4:,.0f} ha (Stadt Hamm, Wald der Stadt Hamm)")
    if forests and reserves:
        for token, (n, agree, misses) in cross_check(forests, reserves).items():
            print(f"  cross-check {token}: the city names it for {n} parcels; OSM ({SCHUTZ_CLASS[token]}) covers {agree} of them")
            for nr, name, schutz, share in misses[:10]:
                print(f"     check: {nr} {name or ''} (schutz '{schutz}'): OSM covers {share:.0%}")
    if size_kb > 1500:
        print(f"  WARNING: {size_kb:.0f} KB; raise NATURE_SIMPLIFY_M in config.py so context.geojson stays small")


def _selfcheck():
    cases = [
        ({"boundary": "protected_area", "protect_class": "4", "protection_title": "Naturschutzgebiet"}, "nsg"),
        ({"boundary": "protected_area", "short_protection_title": "NSG", "protect_class": float("nan")}, "nsg"),
        ({"boundary": "protected_area", "protect_class": 4.0}, "nsg"),
        ({"leisure": "nature_reserve"}, "nsg"),
        ({"leisure": "nature_reserve", "protection_title": "Naturpark"}, None),
        ({"boundary": "protected_area", "protect_class": "97", "protection_title": "FFH-Gebiet"}, "natura2000"),
        ({"boundary": "protected_area", "protection_title": "Vogelschutzgebiet"}, "natura2000"),
        ({"boundary": "protected_area", "ref:DE": "1234-567"}, "natura2000"),
        ({"boundary": "protected_area", "protect_class": "4", "protection_title": "Naturschutzgebiet", "ref:DE": "1234-567"}, "nsg"),
        ({"boundary": "protected_area", "protect_class": "5", "protection_title": "Landschaftsschutzgebiet"}, "lsg"),
        ({"leisure": "nature_reserve", "protect_class": "5", "short_protection_title": "LSG"}, "lsg"),
        ({"boundary": "protected_area", "protect_class": "5", "protection_title": "Naturpark"}, None),
        ({"boundary": "protected_area", "protect_class": "12", "protection_title": "Wasserschutzgebiet"}, None),
        ({"boundary": "protected_area", "protect_class": "7", "protection_title": "Geschützter Landschaftsbestandteil"}, None),
    ]
    for tags, want in cases:
        got = classify(tags)
        assert got == want, (tags, got, want)

    x, y = TO_M.transform(7.8, 51.68)
    sq = lambda cx, cy, r: shapely.box(cx - r, cy - r, cx + r, cy + r)
    reserves = [(sq(x + 1000, y, 100), {"protect": "lsg", "name": "L"}), (sq(x, y, 100), {"protect": "nsg", "name": "N"})]
    forests = [(sq(x, y + 1000, 100), {"name": "W", "wald_nr": "W 1", "schutz": "NSG 1"})]
    at = lambda dx, dy: TO_LL.transform(x + dx, y + dy)
    s = site_status(*at(0, 0), reserves, forests)
    assert s["inside"]["name"] == "N" and s["reserve_m"] == 0, s
    s = site_status(*at(1000, 0), reserves, forests)          # inside the LSG only: no knock-out, 900 m to the NSG
    assert s["inside"] is None and abs(s["reserve_m"] - 900) < 1, s
    s = site_status(*at(0, 1000), reserves, forests)          # inside the city forest
    assert s["inside"]["wald_nr"] == "W 1" and s["forest_m"] == 0, s
    stats = cross_check(forests, reserves)                    # the parcel says NSG but lies 900 m from the NSG
    assert stats["NSG"][0] == 1 and stats["NSG"][1] == 0 and stats["NSG"][2][0][0] == "W 1", stats

    lonlat = shapely.box(7.80, 51.67, 7.81, 51.68)
    latlon = shapely.box(51.67, 7.80, 51.68, 7.81)
    a, b = city_geom_m(lonlat), city_geom_m(latlon)
    assert abs(a.area - b.area) < 1 and a.distance(b) < 1, (a.bounds, b.bounds)
    assert city_geom_m(a).equals(a)                           # EPSG:25832 kept as it is
    print("selfcheck ok")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="rewrite nature.geojson if it exists")
    parser.add_argument("--sites", action="store_true", help="check candidates.csv sites against nature.geojson and stop")
    parser.add_argument("--selfcheck", action="store_true", help="test the rules on toy data and stop")
    args = parser.parse_args()
    if args.selfcheck:
        _selfcheck()
        return 0
    if args.sites:
        print_sites()
        return 0
    out = config.NATURE_NETWORK
    if out.exists() and not args.force:
        print(f"{out.name} exists, skipping (--force to redo)")
        return 0
    reserves, forests, dropped = build(_region())
    if not reserves and not forests:
        raise SystemExit("nothing to write: run python pipeline/01_fetch.py --only boundary,protected,stadtwald first")
    feats = [_feature(g, p) for g, p in reserves] + [_feature(g, p) for g, p in forests]
    out.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")),
                   encoding="utf-8")
    size_kb = out.stat().st_size / 1024
    print(f"wrote {out.name}: {len(reserves)} protected areas, {len(forests)} city forest parcels, {size_kb:.0f} KB")
    report(reserves, forests, dropped, size_kb)
    return 0


if __name__ == "__main__":
    sys.exit(main())
