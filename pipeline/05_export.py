"""[A3] Merge hand fields and metrics, compute conv_eur and units, write all web/public/data/* files, validate.

Spec: docs/05_pipeline.md (05_export) and docs/02_data_contract.md. Must end with validate_contract.main() == 0.
meta.json must say "mock": false.
context.geojson also gets data/raw/truck_network.geojson and, when it exists, data/raw/traffic_2018.geojson (pipeline/traffic.py).
"""
import argparse

import config  # noqa: F401  (paths and constants)


def build_sites(*args, **kwargs):
    """TODO(A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def write_geojson(*args, **kwargs):
    """TODO(A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def write_all(*args, **kwargs):
    """TODO(A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    raise NotImplementedError("TODO: implement, then remove this line")


if __name__ == "__main__":
    main()
