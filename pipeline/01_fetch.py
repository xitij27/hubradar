"""[A1] Fetch and cache all raw data. The ONLY pipeline step that uses the network.

Spec: docs/05_pipeline.md (01_fetch). Acceptance: docs/07_tasks.md (A1).
Outputs (data/cache/): bike.graphml, drive.graphml, boundary.parquet, mitte.parquet, pois.parquet,
parking.parquet, brownfield.parquet, pedestrian.parquet, water.parquet, protected.parquet, rail.parquet,
junctions.parquet, schools.parquet, bike_routes.parquet, zensus_hamm.parquet.
Skip outputs that exist unless --force.

PARTIAL (traffic layer branch): boundary, drive graph and junctions are implemented, because pipeline/trucks.py and
pipeline/traffic.py need them. Everything else is still TODO(A1) and is reported, not raised, so this file can run now.
Usage: python pipeline/01_fetch.py [--only boundary,drive,junctions] [--force]
"""
import argparse

import config

DONE = ("boundary", "drive", "junctions")                       # implemented steps, in run order
TODO = ("bike", "mitte", "pois", "parking", "brownfield", "pedestrian", "water", "protected", "rail", "schools",
        "bike_routes", "zensus")


def _ox():
    """osmnx with the settings of docs/05_pipeline.md, set before any download."""
    import osmnx as ox
    ox.settings.use_cache = True
    ox.settings.timeout = 300
    ox.settings.cache_folder = str(config.CACHE / "osmnx")        # HTTP cache stays inside the git-ignored cache
    for tag in ("maxheight", "maxweight", "hgv", "cycleway", "bicycle"):
        if tag not in ox.settings.useful_tags_way:
            ox.settings.useful_tags_way.append(tag)
    if "railway" not in ox.settings.useful_tags_node:              # level crossings, used by traffic.py
        ox.settings.useful_tags_node.append("railway")
    return ox


def fetch_boundary(force=False):
    """City polygon -> boundary.parquet; returns the study area (boundary + 5 km, WGS84 polygon)."""
    import geopandas as gpd
    out = config.CACHE / "boundary.parquet"
    if out.exists() and not force:
        boundary = gpd.read_parquet(out)
    else:
        boundary = _ox().geocode_to_gdf(config.PLACE)[["geometry"]]
        boundary.to_parquet(out)
        print(f"wrote {out.name}")
    return boundary.to_crs(config.CRS_METRIC).buffer(config.STUDY_BUFFER_M).to_crs(config.CRS_WGS84).iloc[0]


def fetch_graphs(area, kinds=("drive",), force=False):
    """Drive graph with speeds and travel times -> drive.graphml. The bike graph is TODO(A1)."""
    ox = _ox()
    for kind in kinds:
        out = config.CACHE / f"{kind}.graphml"
        if kind != "drive":
            print(f"TODO(A1): {out.name} not implemented yet")
            continue
        if out.exists() and not force:
            print(f"{out.name} exists, skipping (--force to redo)")
            continue
        G = ox.graph_from_polygon(area, network_type="drive")
        G = ox.routing.add_edge_speeds(G)
        G = ox.routing.add_edge_travel_times(G)
        ox.save_graphml(G, out)
        print(f"wrote {out.name}: {G.number_of_nodes()} nodes, {G.number_of_edges()} edges")


def fetch_features(area, names=("junctions",), force=False):
    """Feature layers -> <name>.parquet. Only junctions (highway=motorway_junction nodes) is implemented."""
    for name in names:
        out = config.CACHE / f"{name}.parquet"
        if name != "junctions":
            print(f"TODO(A1): {out.name} not implemented yet")
            continue
        if out.exists() and not force:
            print(f"{out.name} exists, skipping (--force to redo)")
            continue
        g = _ox().features_from_polygon(area, tags={"highway": "motorway_junction"})
        g = g[g.geometry.geom_type == "Point"].reset_index()
        keep = [c for c in ("id", "name", "ref") if c in g.columns]
        g = g[keep + ["geometry"]]
        g.to_parquet(out)
        names = sorted({str(n) for n in g["name"].dropna()}) if "name" in g else []
        print(f"wrote {out.name}: {len(g)} junctions, e.g. {', '.join(names[:8])}")


def cut_zensus_grid(*args, **kwargs):
    """TODO(A1): see the module docstring and the linked spec."""
    raise NotImplementedError


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    parser.add_argument("--only", default=",".join(DONE), help=f"comma list of steps; implemented: {', '.join(DONE)}")
    args = parser.parse_args()
    steps = [s.strip() for s in args.only.split(",") if s.strip()]
    area = fetch_boundary(force=args.force and "boundary" in steps)
    if "drive" in steps:
        fetch_graphs(area, ("drive",), force=args.force)
    if "junctions" in steps:
        fetch_features(area, ("junctions",), force=args.force)
    for s in steps:
        if s not in DONE:
            print(f"TODO(A1): step '{s}' not implemented yet")
    print(f"not implemented yet (A1): {', '.join(TODO)}")


if __name__ == "__main__":
    main()
