"""[A2 + A3] Per-site access metrics: bike catchments (A2) and feeder routes (A3).

Spec: docs/05_pipeline.md (03_access). Contract fields: docs/02_data_contract.md (sites.m, catchments).
Inputs: data/raw/candidates.csv, data/raw/points.csv, data/raw/nature.geojson, data/cache/*.
Outputs: data/cache/site_metrics.parquet (one row per site: CSV hand fields, final knock-outs, metrics; EPSG:25832) and
data/cache/catchments.parquet (site_id, r_km, demand_pd, people, biz; EPSG:25832).

A candidate without coordinates is named and left out: positions are never invented (AGENTS.md rule 4).
The nature knock-out is applied here, not in 05_export, because 04_network_tour needs the final knock-outs too: a site
inside a nature reserve, a Natura 2000 site or the city's forest fails `allowed` (nature.site_status), and its notes
say which area.
Bike distances use the bike graph as undirected (docs/05_pipeline.md, gotchas): a cargo bike rides out and back.
Usage: python pipeline/03_access.py [--force]
"""
import argparse
import csv
import json

import geopandas as gpd
import h3
import networkx as nx
import numpy as np
import pandas as pd
import shapely

import config
import nature
import points
import trucks
from make_mock import val

KO = ("space", "feeder", "building", "power", "reach", "allowed")
HAND = ("rent_m2", "manoeuvre", "available", "planning", "funding", "synergy")
TOP_HEXES = 20                                   # barriers: paths to the 20 highest-demand hexes (contract)


def _graph(kind):
    """(graph, nodes, edges) of a cached osmnx graph; nodes and edges in EPSG:25832."""
    import osmnx as ox
    G = ox.load_graphml(config.CACHE / f"{kind}.graphml")
    nodes, edges = ox.graph_to_gdfs(G)
    return G, nodes.to_crs(config.CRS_METRIC), edges.to_crs(config.CRS_METRIC)


def nearest_nodes(nodes, pts):
    """Id of the nearest graph node to each point (both EPSG:25832)."""
    return nodes.index.values[shapely.STRtree(nodes.geometry.values).nearest(np.asarray(pts))]


def load_candidates():
    """Sites from candidates.csv with coordinates (EPSG:25832): hand fields parsed, knock-outs incl. the nature check."""
    reserves, forests = nature.load_output()
    rows = []
    for r in csv.DictReader(open(config.RAW / "candidates.csv", encoding="utf-8")):
        lat, lon = val(r.get("lat")), val(r.get("lon"))
        if lat is None or lon is None:
            print(f"  {r['id']}: no coordinates in candidates.csv, left out (place it on a map first)")
            continue
        site = {k: (r.get(k) or "").strip() for k in ("id", "name", "type", "status", "owner", "source", "note_en", "note_de")}
        site.update(lon=lon, lat=lat, area_m2=val(r.get("area_m2")), coord_verified=val(r.get("coord_verified"), bool) or False,
                    **{k: val(r.get(k)) for k in HAND}, **{f"ko_{k}": val(r.get(f"ko_{k}"), bool) for k in KO})
        inside = nature.site_status(lon, lat, reserves, forests)["inside"]
        if inside:
            what = inside.get("name") or inside.get("id")
            site["ko_allowed"] = False
            site["note_en"] = f"{site['note_en']} Inside a protected area or the city's forest: {what}.".strip()
            site["note_de"] = f"{site['note_de']} Liegt in einem Schutzgebiet oder im Stadtwald: {what}.".strip()
        rows.append(site)
    df = pd.DataFrame(rows)
    return gpd.GeoDataFrame(df, geometry=gpd.points_from_xy(df.lon, df.lat), crs=config.CRS_WGS84).to_crs(config.CRS_METRIC)


def bike_catchments(G, edges, site_node, hexes):
    """Per radius in CATCHMENT_RADII_M: polygon (reachable edges buffered by EDGE_BUFFER_M) and a mask of the hexes whose
    centre lies inside it; plus the bike distances and paths from the site node (cutoff = largest radius)."""
    dist, paths = nx.single_source_dijkstra(G, site_node, cutoff=max(config.CATCHMENT_RADII_M), weight="length")
    u, v = edges.index.get_level_values("u"), edges.index.get_level_values("v")
    out = {}
    for r in config.CATCHMENT_RADII_M:
        near = {n for n, d in dist.items() if d <= r}
        lines = edges.geometry.values[u.isin(near) & v.isin(near)]
        poly = shapely.union_all(shapely.buffer(lines, config.EDGE_BUFFER_M, quad_segs=4))
        out[r] = (poly, shapely.contains_xy(poly, hexes.x.values, hexes.y.values))
    return out, dist, paths


def _crossings(G, path):
    """Bridge or tunnel crossings on a node path: each run of consecutive edges with `bridge` or `tunnel` set (not 'no')
    counts once, so a bridge split into several OSM edges is one crossing."""
    n, prev = 0, False
    for a, b in zip(path, path[1:]):
        d = min(G[a][b].values(), key=lambda e: float(e.get("length", 0)))
        flag = any(x != "no" for k in ("bridge", "tunnel") for x in trucks._values(d.get(k)))
        n += flag and not prev
        prev = flag
    return n


def stem_and_barriers(G, nodes, site_node, dist, paths, hexes, mask2):
    """stem_km: bike km to the node nearest the demand-weighted centre of the 2 km catchment; barriers: mean crossings on
    the bike paths to the TOP_HEXES highest-demand hexes in it."""
    h = hexes[mask2]
    if h.pd_total.sum() <= 0:
        return None, None
    cx, cy = np.average(h.x, weights=h.pd_total), np.average(h.y, weights=h.pd_total)
    centre = nearest_nodes(nodes, [shapely.Point(cx, cy)])[0]
    stem = dist.get(centre)
    if stem is None:
        try:
            stem = nx.shortest_path_length(G, site_node, centre, weight="length")
        except nx.NetworkXNoPath:
            stem = None
    top = h.nlargest(TOP_HEXES, "pd_total")
    targets = nearest_nodes(nodes, shapely.points(top.x.values, top.y.values))
    counts = [_crossings(G, paths[t]) for t in targets if t in paths]
    return (None if stem is None else round(stem / 1000, 2)), (round(float(np.mean(counts)), 2) if counts else None)


def feeder_metrics(sites):
    """feeder_min, feeder_sensitive_m, truck_route_m, depot_km per site, on the drive graph without the edges a 7.5 t
    feeder may not use (trucks.blocked)."""
    G, nodes, edges = _graph("drive")
    b = trucks.blocked(edges)
    G.remove_edges_from(edges.index[b["kind"].notna()])
    print(f"  feeder graph: {int(b['kind'].notna().sum())} restricted edges removed")
    site_nodes = nearest_nodes(nodes, sites.geometry.values)

    junctions = gpd.read_parquet(config.CACHE / "junctions.parquet").to_crs(config.CRS_METRIC)
    junctions = junctions[junctions["ref"].notna()]    # exits only: rest areas have no exit number (docs/05_pipeline.md)
    j_nodes = set(nearest_nodes(nodes, junctions.geometry.values)) & set(G.nodes)
    tt, routes = nx.multi_source_dijkstra(G, j_nodes, weight="travel_time")

    schools = gpd.read_parquet(config.CACHE / "schools.parquet").to_crs(config.CRS_METRIC)
    near_school = shapely.union_all(schools.geometry.buffer(config.SCHOOL_BUFFER_M).values)

    def sensitive_m(path):
        m = 0.0
        for a, c in zip(path, path[1:]):
            k = min(G[a][c], key=lambda k: float(G[a][c][k].get("travel_time", 0)))
            e = edges.loc[(a, c, k)]
            if set(trucks._values(e["highway"])) & config.SENSITIVE_HIGHWAYS:
                m += e.geometry.length
            else:
                m += e.geometry.intersection(near_school).length
        return round(m)

    routes_lkw = gpd.read_parquet(config.CACHE / "truck_routes.parquet")
    truck_m = trucks.truck_route_m(G, routes_lkw, site_nodes)

    depots = [f for f in points.features() if f["properties"]["layer"] in ("depot", "multihub")]
    dpts = gpd.GeoSeries(gpd.points_from_xy(*zip(*[f["geometry"]["coordinates"] for f in depots])), crs=config.CRS_WGS84)
    d_nodes = set(nearest_nodes(nodes, dpts.to_crs(config.CRS_METRIC).values)) if depots else j_nodes
    depot_m = nx.multi_source_dijkstra_path_length(G, d_nodes, weight="length")

    out = []
    for n in site_nodes:
        out.append({"feeder_min": round(tt[n] / 60, 1) if n in tt else None,
                    "feeder_sensitive_m": sensitive_m(routes[n]) if n in routes else None,
                    "truck_route_m": truck_m.get(n),
                    "depot_km": round(depot_m[n] / 1000, 1) if n in depot_m else None})
    return out


def neighbours_50m(sites):
    """Residents within 50 m of each site: Zensus 100 m cells weighted by the share of the cell inside the 50 m disk."""
    z = gpd.read_parquet(config.CACHE / "zensus_hamm.parquet").to_crs(config.CRS_ZENSUS)   # cells are squares in 3035
    cells = gpd.GeoSeries(shapely.box(z.geometry.x - 50, z.geometry.y - 50, z.geometry.x + 50, z.geometry.y + 50),
                          crs=config.CRS_ZENSUS).to_crs(config.CRS_METRIC)
    out = []
    for pt in sites.geometry:
        disk = pt.buffer(50, quad_segs=16)
        hit = cells.intersects(disk).values
        share = cells[hit].intersection(disk).area / cells[hit].area
        out.append(round(float((share * z.people[hit].values).sum())))
    return out


def osm_auto_candidates(*args, **kwargs):
    """Not implemented (a Could in docs/05_pipeline.md): needs parking.parquet and brownfield.parquet from 01_fetch."""
    raise NotImplementedError


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    out_sites, out_catch = config.CACHE / "site_metrics.parquet", config.CACHE / "catchments.parquet"
    if out_sites.exists() and out_catch.exists() and not args.force:
        print(f"{out_sites.name} and {out_catch.name} exist, skipping (--force to redo)")
        return
    sites = load_candidates()
    hexes = gpd.read_parquet(config.CACHE / "demand_hex.parquet")
    c = gpd.GeoSeries(gpd.points_from_xy(*zip(*[h3.cell_to_latlng(h)[::-1] for h in hexes.h3])),
                      crs=config.CRS_WGS84).to_crs(config.CRS_METRIC)
    hexes = hexes.assign(x=c.x.values, y=c.y.values)

    # Parking pressure per hex: centre within 300 m of a pedestrian or living street, or inside a model quarter.
    ped = gpd.read_parquet(config.CACHE / "pedestrian.parquet").to_crs(config.CRS_METRIC)
    pressured = shapely.dwithin(shapely.union_all(ped.geometry.values), shapely.points(hexes.x, hexes.y), config.PRESSURE_BUFFER_M)
    mq = config.RAW / "model_quarters.geojson"
    if mq.exists():
        quarters = shapely.union_all(gpd.read_file(mq).to_crs(config.CRS_METRIC).geometry.values)
        pressured |= shapely.contains_xy(quarters, hexes.x.values, hexes.y.values)
    else:
        print(f"  {mq.name} not drawn yet: pressure counts pedestrian and living streets only")

    # Main bike routes: route=bicycle relations; fallback cycleways of the bike graph.
    G, nodes, edges = _graph("bike")
    br = config.CACHE / "bike_routes.parquet"
    routes = gpd.read_parquet(br).to_crs(config.CRS_METRIC).geometry.values if br.exists() else []
    if not len(routes):
        print("  bike_routes.parquet missing or empty: bike_route_m uses highway=cycleway")
        routes = edges.geometry.values[edges["highway"].map(lambda v: "cycleway" in trucks._values(v)).values]
    bike_routes = shapely.union_all(routes)
    Gu = G.to_undirected()
    site_nodes = nearest_nodes(nodes, sites.geometry.values)

    metrics, catch = [], []
    for (_, s), n in zip(sites.iterrows(), site_nodes):
        cm, dist, paths = bike_catchments(Gu, edges, n, hexes)
        for r, (poly, mask) in cm.items():
            h = hexes[mask]
            catch.append({"site_id": s["id"], "r_km": r // 1000, "demand_pd": round(h.pd_total.sum(), 1),
                          "people": int(h.people.sum()), "biz": int(h.biz.sum()), "geometry": poly})
        mask2 = cm[2000][1]
        h2 = hexes[mask2]
        stem, barriers = stem_and_barriers(Gu, nodes, n, dist, paths, hexes, mask2)
        d2 = h2.pd_total.sum()
        metrics.append({"demand_2km": round(d2, 1), "people_2km": int(h2.people.sum()), "biz_2km": int(h2.biz.sum()),
                        "pressure": round(float(h2.pd_total[pressured[mask2]].sum() / d2), 2) if d2 > 0 else None,
                        "stem_km": stem, "barriers": barriers,
                        "bike_route_m": round(bike_routes.distance(s.geometry))})
        print(f"  {s['id']}: {d2:,.0f} parcels/day within 2 km, stem {stem} km, barriers {barriers}")
    for m, f, nb in zip(metrics, feeder_metrics(sites), neighbours_50m(sites)):
        m.update(f, neighbours_50m=nb)

    sites = pd.concat([sites.reset_index(drop=True), pd.DataFrame(metrics)], axis=1)
    gpd.GeoDataFrame(sites, geometry="geometry", crs=config.CRS_METRIC).to_parquet(out_sites)
    gpd.GeoDataFrame(catch, geometry="geometry", crs=config.CRS_METRIC).to_parquet(out_catch)
    cols = ["id", "demand_2km", "pressure", "stem_km", "barriers", "bike_route_m", "feeder_min", "feeder_sensitive_m",
            "truck_route_m", "depot_km", "neighbours_50m"]
    print(sites[cols].to_string(index=False))
    print(f"wrote {out_sites.name}: {len(sites)} sites; {out_catch.name}: {len(catch)} catchments")


if __name__ == "__main__":
    main()
