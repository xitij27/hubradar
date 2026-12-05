"""[A2] Reach sample: the 2 km bike-network demand at sample hexes, for the web app's reach-radius calibration.

Since contract v1.8 (5 Dec 2026) there is no fixed candidate list: the web app ranks the hexes themselves
(web/src/lib/suitability.js) with straight-line distances. Its reach radius r* is fitted so that straight-line demand
within r* matches the demand of real 2 km bike-network catchments; this step computes those catchments at
config.REACH_SAMPLE hexes drawn by demand (seed 7), and 05_export writes them to meta.json `reach_sample`.
A catchment is the union of the bike edges reachable within 2 km, buffered by EDGE_BUFFER_M; it holds the hexes whose
centre lies inside. Bike distances use the bike graph as undirected (docs/05_pipeline.md, gotchas).
Inputs: data/cache/demand_hex.parquet, bike.graphml. Output: data/cache/reach_sample.json.
Usage: python pipeline/03_access.py [--force]
"""
import argparse
import json

import geopandas as gpd
import h3
import networkx as nx
import numpy as np
import shapely

import config


def _graph(kind):
    """(graph, nodes, edges) of a cached osmnx graph; nodes and edges in EPSG:25832."""
    import osmnx as ox
    G = ox.load_graphml(config.CACHE / f"{kind}.graphml")
    nodes, edges = ox.graph_to_gdfs(G)
    return G, nodes.to_crs(config.CRS_METRIC), edges.to_crs(config.CRS_METRIC)


def nearest_nodes(nodes, pts):
    """Id of the nearest graph node to each point (both EPSG:25832). A shapely STRtree: the venv has neither scipy nor
    scikit-learn, which ox.distance.nearest_nodes needs."""
    return nodes.index.values[shapely.STRtree(nodes.geometry.values).nearest(np.asarray(pts))]


def catchment_demand(G, edges, node, hx, hy, pd_total, r=config.NETWORK_RADIUS_M):
    """Parcels/day in hexes whose centre lies in the bike catchment of `node` (edges reachable within r, buffered)."""
    near = set(nx.single_source_dijkstra_path_length(G, node, cutoff=r, weight="length"))
    u, v = edges.index.get_level_values("u"), edges.index.get_level_values("v")
    poly = shapely.union_all(shapely.buffer(edges.geometry.values[u.isin(near) & v.isin(near)], config.EDGE_BUFFER_M, quad_segs=4))
    return float(pd_total[shapely.contains_xy(poly, hx, hy)].sum())


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if the output exists")
    args = parser.parse_args()
    out = config.CACHE / "reach_sample.json"
    if out.exists() and not args.force:
        print(f"{out.name} exists, skipping (--force to redo)")
        return
    hexes = gpd.read_parquet(config.CACHE / "demand_hex.parquet")
    ll = np.array([h3.cell_to_latlng(h)[::-1] for h in hexes.h3])
    c = gpd.GeoSeries(gpd.points_from_xy(ll[:, 0], ll[:, 1]), crs=config.CRS_WGS84).to_crs(config.CRS_METRIC)
    hx, hy, pd_total = c.x.values, c.y.values, hexes.pd_total.values

    pick = np.random.RandomState(config.SEED).choice(len(hexes), size=config.REACH_SAMPLE, replace=False, p=pd_total / pd_total.sum())
    G, nodes, edges = _graph("bike")
    G = G.to_undirected()
    site_nodes = nearest_nodes(nodes, shapely.points(hx[pick], hy[pick]))
    sample = [{"coordinates": [round(float(ll[i, 0]), 6), round(float(ll[i, 1]), 6)],
               "demand_2km": round(catchment_demand(G, edges, n, hx, hy, pd_total), 1)} for i, n in zip(pick, site_nodes)]
    out.write_text(json.dumps(sample), encoding="utf-8")
    d = [s["demand_2km"] for s in sample]
    print(f"wrote {out.name}: {len(sample)} hexes drawn by demand (seed {config.SEED}); 2 km bike-network demand "
          f"{min(d):,.0f}–{max(d):,.0f} parcels/day, median {np.median(d):,.0f}")


if __name__ == "__main__":
    main()
