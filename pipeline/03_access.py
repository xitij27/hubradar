"""[A2 + A3] Per-site access metrics: bike catchments (A2) and feeder routes (A3).

Spec: docs/05_pipeline.md (03_access). Contract fields: docs/02_data_contract.md (sites.m, catchments).
Inputs: data/raw/candidates.csv, data/raw/points.csv, data/cache/*.
Outputs: data/cache/site_metrics.parquet, data/cache/catchments.parquet.
"""
import argparse

import config  # noqa: F401  (paths and constants)


def load_candidates(*args, **kwargs):
    """TODO(A2 + A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def bike_catchments(*args, **kwargs):
    """TODO(A2 + A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def stem_and_barriers(*args, **kwargs):
    """TODO(A2 + A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def feeder_metrics(*args, **kwargs):
    """TODO(A2 + A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def osm_auto_candidates(*args, **kwargs):
    """TODO(A2 + A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    raise NotImplementedError("TODO: implement, then remove this line")


if __name__ == "__main__":
    main()
