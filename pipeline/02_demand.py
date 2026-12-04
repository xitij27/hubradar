"""[A2] Build the H3 resolution-9 parcel demand grid, calibrated to 5,200 parcels/day in Hamm-Mitte.

Spec: docs/05_pipeline.md (02_demand). Acceptance: docs/07_tasks.md (A2).
Inputs: data/cache/zensus_hamm.parquet, pois.parquet, mitte.parquet, boundary.parquet.
Output: data/cache/demand_hex.parquet with h3, pd_b2c, pd_b2b, pd_c2c, pd_total, people, biz, geometry.
"""
import argparse

import config  # noqa: F401  (paths and constants)


def assign_to_hexes(*args, **kwargs):
    """TODO(A2): see the module docstring and the linked spec."""
    raise NotImplementedError


def calibrate_rates(*args, **kwargs):
    """TODO(A2): see the module docstring and the linked spec."""
    raise NotImplementedError


def build_demand_grid(*args, **kwargs):
    """TODO(A2): see the module docstring and the linked spec."""
    raise NotImplementedError


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    raise NotImplementedError("TODO: implement, then remove this line")


if __name__ == "__main__":
    main()
