"""[A3] Maximal covering location for k = 1..3 hubs (PuLP) and one synthetic example tour (OR-Tools).

Spec: docs/05_pipeline.md (04_network_tour). Contract: network.json, tour.json in docs/02_data_contract.md.
Outputs: data/cache/network.json, data/cache/tour.json.
"""
import argparse

import config  # noqa: F401  (paths and constants)


def solve_mclp(*args, **kwargs):
    """TODO(A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def sample_stops(*args, **kwargs):
    """TODO(A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def solve_bike_tour(*args, **kwargs):
    """TODO(A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def solve_van_tour(*args, **kwargs):
    """TODO(A3): see the module docstring and the linked spec."""
    raise NotImplementedError


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    raise NotImplementedError("TODO: implement, then remove this line")


if __name__ == "__main__":
    main()
