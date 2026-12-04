"""[A1] Fetch and cache all raw data. The ONLY pipeline step that uses the network.

Spec: docs/05_pipeline.md (01_fetch). Acceptance: docs/07_tasks.md (A1).
Outputs (data/cache/): bike.graphml, drive.graphml, boundary.parquet, mitte.parquet, pois.parquet,
parking.parquet, brownfield.parquet, pedestrian.parquet, water.parquet, protected.parquet, rail.parquet,
junctions.parquet, schools.parquet, bike_routes.parquet, zensus_hamm.parquet.
Skip outputs that exist unless --force.
"""
import argparse

import config  # noqa: F401  (paths and constants)


def fetch_boundary(*args, **kwargs):
    """TODO(A1): see the module docstring and the linked spec."""
    raise NotImplementedError


def fetch_graphs(*args, **kwargs):
    """TODO(A1): see the module docstring and the linked spec."""
    raise NotImplementedError


def fetch_features(*args, **kwargs):
    """TODO(A1): see the module docstring and the linked spec."""
    raise NotImplementedError


def cut_zensus_grid(*args, **kwargs):
    """TODO(A1): see the module docstring and the linked spec."""
    raise NotImplementedError


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    raise NotImplementedError("TODO: implement, then remove this line")


if __name__ == "__main__":
    main()
