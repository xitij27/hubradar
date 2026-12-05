"""[A3] Maximal covering location for k = 1..3 hubs (OR-Tools, CBC) and one synthetic example tour (OR-Tools).

Spec: docs/05_pipeline.md (04_network_tour). Contract: network.json, tour.json in docs/02_data_contract.md.
Inputs: data/cache/site_metrics.parquet, catchments.parquet, demand_hex.parquet, bike.graphml, drive.graphml.
Outputs: data/cache/network.json, data/cache/tour.json.

- Coverage a_ij: hex i's centre lies in site j's 2 km bike catchment (the polygon demand_2km is summed over), so the
  network and the site metric count the same parcels. `share` = covered / bike-suitable demand of all demand hexes (the
  city of Hamm, 02_demand).
- Tour site: the k = 1 site of the network, or --site <id>. The ranking lives in web/src/lib/scoring.js, which Python
  does not re-implement.
- Van minutes: drive km / van_kmh_city + 7 min per stop, so tour.json agrees with its own `assumptions`.
Usage: python pipeline/04_network_tour.py [--site <id>] [--force]
"""
import argparse
import importlib
import json
import random

import geopandas as gpd
import h3
import networkx as nx
import numpy as np
import shapely

import config
import points

access = importlib.import_module("03_access")
A = config.TOUR_ASSUMPTIONS


def solve_mclp(d, cover, k):
    """Best k sites: maximise covered bike-suitable demand, each hub capped at HUB_CAPACITY_PD.
    d: demand per hex (array), cover: {site_id: boolean mask over hexes}. Returns (site_ids, covered parcels/day).
    CBC through OR-Tools: PuLP 4 no longer bundles CBC, and its CP-SAT backend ran > 10 min on this model.
    Ties (several sets fill their capacity equally, e.g. any central site for k = 1) go to the set with more bike-suitable
    demand in reach: a term too small (< 0.01 parcels/day in total) to trade away any coverage."""
    from ortools.linear_solver import pywraplp
    s = pywraplp.Solver.CreateSolver("CBC")
    y = {j: s.BoolVar(f"y{n}") for n, j in enumerate(cover)}
    x = {(i, j): s.NumVar(0, 1, f"x{i}_{n}") for n, (j, m) in enumerate(cover.items()) for i in np.flatnonzero(m)}
    covered = sum(d[i] * v for (i, _), v in x.items())
    reach = {j: float(d[m].sum()) for j, m in cover.items()}
    s.Maximize(covered + 0.01 / sum(reach.values()) * sum(reach[j] * y[j] for j in cover))
    for i in {i for i, _ in x}:
        s.Add(sum(x[i, j] for j in cover if (i, j) in x) <= 1)
    for (i, j), v in x.items():
        s.Add(v <= y[j])
    for j in cover:
        s.Add(sum(d[i] * v for (i, jj), v in x.items() if jj == j) <= config.HUB_CAPACITY_PD * y[j])
    s.Add(sum(y.values()) == k)
    assert s.Solve() == pywraplp.Solver.OPTIMAL, "MCLP not solved to optimality"
    return [j for j in cover if y[j].solution_value() > 0.5], covered.solution_value()


def sample_stops(hexes, mask, rnd):
    """TOUR_STOPS points (EPSG:25832): hexes in the catchment drawn by pd_total, a uniform point inside each."""
    pool = hexes[mask]
    picks = rnd.choices(list(pool.h3), weights=list(pool.pd_total), k=A["stops"])
    pts = []
    for cell in picks:
        poly = gpd.GeoSeries([shapely.Polygon([(lng, lat) for lat, lng in h3.cell_to_boundary(cell)])],
                             crs=config.CRS_WGS84).to_crs(config.CRS_METRIC).iloc[0]
        x0, y0, x1, y1 = poly.bounds
        while True:
            p = shapely.Point(rnd.uniform(x0, x1), rnd.uniform(y0, y1))
            if poly.contains(p):
                pts.append(p)
                break
    return pts


def _tsp(D):
    """Closed tour through all nodes of matrix D (ints), starting and ending at 0; OR-Tools, 10 s limit."""
    from ortools.constraint_solver import pywrapcp, routing_enums_pb2
    mgr = pywrapcp.RoutingIndexManager(len(D), 1, 0)
    rt = pywrapcp.RoutingModel(mgr)
    cb = rt.RegisterTransitCallback(lambda a, b: int(D[mgr.IndexToNode(a)][mgr.IndexToNode(b)]))
    rt.SetArcCostEvaluatorOfAllVehicles(cb)
    p = pywrapcp.DefaultRoutingSearchParameters()
    p.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    p.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    p.time_limit.seconds = 10
    sol = rt.SolveWithParameters(p)
    i, order = rt.Start(0), []
    while not rt.IsEnd(i):
        order.append(mgr.IndexToNode(i))
        i = sol.Value(rt.NextVar(i))
    return order + [0]


def _route(G, nodes, stops, weight="length"):
    """Tour over graph nodes `stops` (first = start): (km, [lon, lat] path in WGS84)."""
    D = np.zeros((len(stops), len(stops)))
    for a, s in enumerate(stops):
        d = nx.single_source_dijkstra_path_length(G, s, weight=weight)
        D[a] = [d.get(t, 1e9) for t in stops]
    order = _tsp(np.round(D))
    path = [stops[0]]
    for a, b in zip(order, order[1:]):
        path += nx.shortest_path(G, stops[a], stops[b], weight=weight)[1:]
    m = sum(D[a][b] for a, b in zip(order, order[1:]))
    ll = gpd.GeoSeries(nodes.geometry.loc[path].values, crs=config.CRS_METRIC).to_crs(config.CRS_WGS84)
    return m / 1000, [[round(p.x, 6), round(p.y, 6)] for p in ll]


def solve_bike_tour(hub_pt, stop_pts):
    G, nodes, _ = access._graph("bike")
    G = G.to_undirected()
    stops = list(access.nearest_nodes(nodes, [hub_pt, *stop_pts]))
    km, geom = _route(G, nodes, stops)
    ll = gpd.GeoSeries(nodes.geometry.loc[stops[1:]].values, crs=config.CRS_METRIC).to_crs(config.CRS_WGS84)
    return km, geom, [[round(p.x, 6), round(p.y, 6)] for p in ll]


def solve_van_tour(hub_pt, stop_pts):
    """From the carrier depot nearest the hub by drive distance (contract: `depot` points; the MultiHub is only planned)
    through the same stops, on the drive network."""
    G, nodes, _ = access._graph("drive")
    depots = [f for f in points.features() if f["properties"]["layer"] == "depot"]
    dp = gpd.GeoSeries(gpd.points_from_xy(*zip(*[f["geometry"]["coordinates"] for f in depots])),
                       crs=config.CRS_WGS84).to_crs(config.CRS_METRIC)
    d_nodes = access.nearest_nodes(nodes, dp.values)
    to_hub = nx.single_source_dijkstra_path_length(G.reverse(copy=False), access.nearest_nodes(nodes, [hub_pt])[0], weight="length")
    start = min(d_nodes, key=lambda n: to_hub.get(n, float("inf")))
    name = depots[list(d_nodes).index(start)]["properties"]["name"]
    stops = [start, *access.nearest_nodes(nodes, stop_pts)]
    km, geom = _route(G, nodes, stops)
    return km, geom, name


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--site", help="site id for the example tour (default: the k = 1 network site)")
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    out_net, out_tour = config.CACHE / "network.json", config.CACHE / "tour.json"
    if out_net.exists() and out_tour.exists() and not args.force:
        print(f"{out_net.name} and {out_tour.name} exist, skipping (--force to redo)")
        return
    sites = gpd.read_parquet(config.CACHE / "site_metrics.parquet")
    catch = gpd.read_parquet(config.CACHE / "catchments.parquet")
    hexes = gpd.read_parquet(config.CACHE / "demand_hex.parquet")
    c = gpd.GeoSeries(gpd.points_from_xy(*zip(*[h3.cell_to_latlng(h)[::-1] for h in hexes.h3])),
                      crs=config.CRS_WGS84).to_crs(config.CRS_METRIC)
    hx, hy = c.x.values, c.y.values

    ko = sites[[f"ko_{k}" for k in access.KO]]
    eligible = sites[~ko.eq(False).any(axis=1)]
    print(f"  {len(eligible)} of {len(sites)} sites pass every knock-out: {', '.join(eligible.id)}")
    two = catch[catch.r_km == 2].set_index("site_id").geometry
    cover = {j: shapely.contains_xy(two[j], hx, hy) for j in eligible.id}
    d = hexes.pd_total.values * config.BIKE_SHARE_FOR_NETWORK
    network = []
    for k in (1, 2, 3):
        if k > len(cover):
            break
        ids, cov = solve_mclp(d, cover, k)
        network.append({"k": k, "site_ids": ids, "covered_pd": round(cov, 1), "share": round(cov / d.sum(), 3)})
        print(f"  k={k}: {ids}, {cov:,.0f} of {d.sum():,.0f} bike-suitable parcels/day")

    site_id = args.site or network[0]["site_ids"][0]
    hub = sites.set_index("id").loc[site_id]
    rnd = random.Random(config.SEED)
    stop_pts = sample_stops(hexes, shapely.contains_xy(two[site_id], hx, hy), rnd)
    bkm, bgeom, stops = solve_bike_tour(hub.geometry, stop_pts)
    vkm, vgeom, depot = solve_van_tour(hub.geometry, stop_pts)
    tour = {"site_id": site_id, "synthetic": True, "stops": stops,
            "bike": {"km": round(bkm, 1), "min": round(bkm / A["bike_kmh"] * 60 + A["stops"] * A["min_per_stop_bike"]),
                     "geometry": bgeom},
            "van": {"km": round(vkm, 1), "min": round(vkm / A["van_kmh_city"] * 60 + A["stops"] * A["min_per_stop_van"]),
                    "geometry": vgeom},
            "assumptions": A}
    print(f"  tour from {site_id}: bike {bkm:.1f} km / {tour['bike']['min']} min; van from {depot} {vkm:.1f} km / "
          f"{tour['van']['min']} min")
    out_net.write_text(json.dumps(network), encoding="utf-8")
    out_tour.write_text(json.dumps(tour), encoding="utf-8")
    print(f"wrote {out_net.name}, {out_tour.name}")


if __name__ == "__main__":
    main()
