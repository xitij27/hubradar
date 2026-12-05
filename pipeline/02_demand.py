"""[A2] Build the H3 parcel demand grid (resolution config.H3_RES), calibrated to 5,200 parcels/day in Hamm-Mitte.

Spec: docs/05_pipeline.md (02_demand). Acceptance: docs/07_tasks.md (A2).
Inputs: data/cache/zensus_hamm.parquet, pois.parquet, mitte.parquet, boundary.parquet.
Output: data/cache/demand_hex.parquet with h3, pd_b2c, pd_b2b, pd_c2c, pd_total, people, biz, geometry
(plus in_mitte, used by the calibration check). WGS84, full precision; 05_export rounds.

A hex belongs to Hamm (or Hamm-Mitte) when its centre lies inside that polygon. The calibration uses the
same Mitte hexes, so the 5,200 check measures exactly the hexes that are exported. Residents and POIs are
counted in the hex their point falls in (Zensus 100 m cell centroid; one representative point per POI).
Exit code 1 if the calibration check fails.
"""
import argparse
import sys

import geopandas as gpd
import h3
import pandas as pd
from shapely.geometry import Point, Polygon

import config

C = config.CACHE
INPUTS = {n: C / f"{n}.parquet" for n in ("zensus_hamm", "pois", "mitte", "boundary")}
OUTPUT = C / "demand_hex.parquet"
POP_SHARE = config.SPLIT["b2c"] + config.SPLIT["c2c"]   # B2C + C2C scale with residents, B2B with business POIs


def assign_to_hexes(points: gpd.GeoDataFrame, value: str | None = None) -> pd.Series:
    """Sum of `value` per H3 cell (or the number of points if value is None), indexed by cell id."""
    cells = [h3.latlng_to_cell(lat, lon, config.H3_RES) for lon, lat in zip(points.geometry.x, points.geometry.y)]
    values = points[value].to_numpy() if value else 1
    return pd.Series(values, index=pd.Index(cells, name="h3")).groupby(level=0).sum()


def business_pois(pois: gpd.GeoDataFrame, points_csv=config.POINTS) -> gpd.GeoDataFrame:
    """POIs that receive B2B parcels: a real shop/office/healthcare tag or a listed amenity (OSM's shop=no matched the
    fetch's shop=* query, e.g. fuel stations), minus the logistics sites in points.csv, which ship freight, not parcels."""
    def tagged(col):
        return pois[col].notna() & (pois[col] != "no") if col in pois else False
    real = tagged("shop") | tagged("office") | tagged("healthcare") | pois["amenity"].isin(config.POI_AMENITIES)
    logistics = set(pd.read_csv(points_csv)["osm"].dropna())
    osm = pois["element"].astype(str) + "/" + pois["id"].astype(str)
    return pois[real & ~osm.isin(logistics)]


def calibrate_rates(people_mitte: float, pois_mitte: float) -> tuple[float, float]:
    """Parcels per resident per day and per business POI per day, so Hamm-Mitte totals MITTE_PARCELS_PER_DAY."""
    if people_mitte <= 0 or pois_mitte <= 0:
        raise SystemExit(f"cannot calibrate: Hamm-Mitte has {people_mitte} residents and {pois_mitte} POIs")
    total = config.MITTE_PARCELS_PER_DAY
    return POP_SHARE * total / people_mitte, config.SPLIT["b2b"] * total / pois_mitte


def build_demand_grid(zensus, pois, boundary, mitte) -> gpd.GeoDataFrame:
    """Demand per Hamm hex."""
    people = assign_to_hexes(zensus, "people")
    biz = assign_to_hexes(pois)
    cells = pd.DataFrame({"people": people, "biz": biz}).fillna(0).astype("int64")

    centres = gpd.GeoSeries([Point(lon, lat) for lat, lon in map(h3.cell_to_latlng, cells.index)],
                            index=cells.index, crs=config.CRS_WGS84)
    cells["in_hamm"] = centres.within(boundary.union_all()).to_numpy()
    cells["in_mitte"] = centres.within(mitte.union_all()).to_numpy()
    cells = cells[cells.in_hamm].drop(columns="in_hamm")

    mitte_cells = cells[cells.in_mitte]
    rate_pop, rate_poi = calibrate_rates(mitte_cells.people.sum(), mitte_cells.biz.sum())
    cells["pd_b2c"] = config.SPLIT["b2c"] / POP_SHARE * cells.people * rate_pop
    cells["pd_c2c"] = config.SPLIT["c2c"] / POP_SHARE * cells.people * rate_pop
    cells["pd_b2b"] = cells.biz * rate_poi
    cells["pd_total"] = cells.pd_b2c + cells.pd_b2b + cells.pd_c2c

    rings = [Polygon([(lon, lat) for lat, lon in h3.cell_to_boundary(c)]) for c in cells.index]
    grid = gpd.GeoDataFrame(cells.reset_index(), geometry=rings, crs=config.CRS_WGS84)
    grid["h3"] = grid["h3"].astype("string")
    return grid[["h3", "pd_b2c", "pd_b2b", "pd_c2c", "pd_total", "people", "biz", "in_mitte", "geometry"]]


def summarize(grid: gpd.GeoDataFrame, zensus: gpd.GeoDataFrame, pois: gpd.GeoDataFrame) -> bool:
    """Print the A2 demand summary; return True if the calibration check passes."""
    m = grid[grid.in_mitte]
    rate_pop, rate_poi = calibrate_rates(m.people.sum(), m.biz.sum())
    target = config.MITTE_PARCELS_PER_DAY
    mitte_pd = float(m.pd_total.sum())
    ok = abs(mitte_pd - target) <= 0.01 * target
    km2 = len(grid) * h3.average_hexagon_area(config.H3_RES, "km^2")
    print(f"  Hamm: {len(grid):,} hexes (res {config.H3_RES}, ≈ {km2:,.0f} km²), "
          f"{int(grid.people.sum()):,} residents, {int(grid.biz.sum()):,} business POIs, "
          f"{grid.pd_total.sum():,.0f} parcels/day")
    print(f"    split: B2C {grid.pd_b2c.sum():,.0f} · B2B {grid.pd_b2b.sum():,.0f} · C2C {grid.pd_c2c.sum():,.0f}")
    print(f"    study area outside Hamm (not in the grid): {int(zensus.people.sum() - grid.people.sum()):,} residents, "
          f"{int(len(pois) - grid.biz.sum()):,} POIs")
    print(f"  Hamm-Mitte: {len(m)} hexes, {int(m.people.sum()):,} residents, {int(m.biz.sum()):,} POIs")
    print(f"    rates: {rate_pop:.4f} parcels per resident per day (B2C + C2C), "
          f"{rate_poi:.3f} per business POI per day (B2B)")
    print(f"    demand {mitte_pd:,.1f} parcels/day (target {target:,.0f} ± 1%: {'OK' if ok else 'CHECK FAILED'}); "
          f"{mitte_pd / grid.pd_total.sum():.0%} of Hamm's demand")
    print("  busiest hexes (parcels/day): " + ", ".join(
        f"{r.h3} {r.pd_total:,.0f}" for r in grid.nlargest(5, "pd_total").itertuples()))
    return ok


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()

    missing = [p.name for p in INPUTS.values() if not p.exists()]
    if missing:
        raise SystemExit(f"missing in data/cache/: {', '.join(missing)}. Run pipeline/01_fetch.py first.")
    zensus, pois = gpd.read_parquet(INPUTS["zensus_hamm"]), business_pois(gpd.read_parquet(INPUTS["pois"]))
    if OUTPUT.exists() and not args.force:
        print(f"{OUTPUT.name} exists (use --force to rebuild)")
        grid = gpd.read_parquet(OUTPUT)
    else:
        grid = build_demand_grid(zensus, pois, gpd.read_parquet(INPUTS["boundary"]), gpd.read_parquet(INPUTS["mitte"]))
        grid.to_parquet(OUTPUT)
        print(f"wrote {OUTPUT.relative_to(config.ROOT)}")
    if not summarize(grid, zensus, pois):
        sys.exit("A2 check failed: Hamm-Mitte demand is not 5,200 ± 1%")


if __name__ == "__main__":
    main()
