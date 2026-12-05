"""[A1 -> A3] Traffic layer: the street figures and bottlenecks of Stadt Hamm, Verkehrsbericht 2018, placed on OSM.

Run after 01_fetch.py:  python pipeline/traffic.py [--force]
Reads:  data/raw/traffic_sections.csv and data/raw/bottlenecks.csv (typed in from the report, with pages),
        data/cache/drive.graphml, data/cache/junctions.parquet, data/cache/boundary.parquet. No network.
Writes: data/raw/traffic_2018.geojson, context features `traffic` (LineString) and `bottleneck` (Point), committed like
        truck_network.geojson; 05_export.py copies it into context.geojson.
Spec: docs/05_pipeline.md (traffic.py), docs/02_data_contract.md (context layers).

No coordinate is typed by hand: every section is found on the OSM drive graph from the street name plus a rule in the
CSV column `where`, and every bottleneck from a rule in bottlenecks.csv. Rows stay `verified: false` until a human has
compared the drawn section with the report's maps (pp. 39-46).

`where` rules (all on edges whose OSM `name` is one of `street`, `;`-separated, inside the city boundary):
  between:A|B      from the junction with street A to the junction with street B (one carriageway)
  at:A             TRAFFIC_SPAN_M centred on the junction with street A
  near:junction    TRAFFIC_SPAN_M centred on the point of the street nearest to a motorway junction
  part:west|east|north|south   that half of the whole street
  whole            the whole street, end to end (one carriageway)
  (blank)          not placed yet: the run prints the cross streets along the street so someone can choose ends

Other modes:  --cross "Street name"   list the cross streets along a street, in order, with distances
              --selfcheck             test the rules on a toy graph (networkx, shapely, pyproj only)
"""
import argparse
import csv
import json
import math
import sys

import networkx as nx
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, Point, mapping
from shapely.ops import substring

import config
from trucks import _round6, _values

TO_M = Transformer.from_crs(config.CRS_WGS84, config.CRS_METRIC, always_xy=True)
TO_LL = Transformer.from_crs(config.CRS_METRIC, config.CRS_WGS84, always_xy=True)
MIN_M, MAX_M = 50, 5000                         # sanity range for a section
BRIDGE_CLUSTER_M = 150                          # bridge edges closer than this are one bridge


# --- graph helpers ----------------------------------------------------------------------------------------------

def _names(d):
    return set(_values(d.get("name")))


def street_graph(G, names):
    """Directed subgraph (copy) of the edges named one of `names`."""
    H = nx.MultiDiGraph()
    for u, v, k, d in G.edges(keys=True, data=True):
        if names & _names(d):
            H.add_edge(u, v, k, **d)
    for n in H.nodes:
        H.nodes[n].update(G.nodes[n])
    return H


def touching(G, H, other):
    """Nodes of street H that also touch an edge named one of `other` (a `;`-separated string)."""
    names = {s.strip() for s in other.split(";") if s.strip()}
    hit = set()
    for u, v, d in G.edges(data=True):
        if names & _names(d):
            hit.update((u, v))
    return [n for n in H.nodes if n in hit]


def _shortest(H, sources, targets):
    """Shortest path by length from any source to any target or back; directed first (one carriageway), else undirected."""
    for graph in (H, H.to_undirected(as_view=True)):
        best = None
        for frm, to in ((sources, targets), (targets, sources)):
            for s in frm:
                lengths, paths = nx.single_source_dijkstra(graph, s, weight="length")
                for t in to:
                    if t != s and t in lengths and (best is None or lengths[t] < best[0]):
                        best = (lengths[t], paths[t])
        if best:
            return best[1]
    return None


def _edge_coords(H, u, v):
    """Coordinates from u to v of the shortest u-v edge (or v-u edge, reversed)."""
    data, rev = H.get_edge_data(u, v), False
    if not data:
        data, rev = H.get_edge_data(v, u), True
    d = min(data.values(), key=lambda e: e.get("length", 0))
    g = d.get("geometry")
    a, b = (v, u) if rev else (u, v)
    c = list(g.coords) if g is not None else [(H.nodes[a]["x"], H.nodes[a]["y"]), (H.nodes[b]["x"], H.nodes[b]["y"])]
    return c[::-1] if rev else c


def path_line(H, path):
    """WGS84 LineString along a node path."""
    coords = []
    for u, v in zip(path, path[1:]):
        c = _edge_coords(H, u, v)
        coords.extend(c if not coords else c[1:])
    return LineString(coords)


def to_m(geom):
    return shapely.ops.transform(lambda x, y, z=None: TO_M.transform(x, y), geom)


def to_ll(geom):
    return shapely.ops.transform(lambda x, y, z=None: TO_LL.transform(x, y), geom)


def spine(H):
    """Node path of the whole street, end to end (double sweep for the farthest pair, then one carriageway)."""
    U = H.to_undirected(as_view=True)
    comps = sorted(nx.connected_components(U), key=lambda c: -sum(d.get("length", 0) for _, _, d in U.subgraph(c).edges(data=True)))
    if len(comps) > 1:
        print(f"     note: {len(comps)} separate pieces carry this name; using the longest")
    far = lambda n: max(nx.single_source_dijkstra_path_length(U.subgraph(comps[0]), n, weight="length").items(), key=lambda kv: kv[1])[0]
    a = far(next(iter(comps[0])))
    b = far(a)
    return _shortest(H, [a, b], [a, b])


def _cut(line_m, centre_m, span):
    """Piece of a metric line of length `span` centred on the projection of a point."""
    d = line_m.project(centre_m)
    return substring(line_m, max(0.0, d - span / 2), min(line_m.length, d + span / 2))


def nearest_junction(junctions_m, geom_m):
    """(name, point) of the motorway exit nearest to a metric geometry."""
    best = min(junctions_m, key=lambda j: j[1].distance(geom_m))
    return best


# --- sections ---------------------------------------------------------------------------------------------------

def place_section(G, row, junctions_m, span):
    """WGS84 LineString for one CSV row, or (None, reason)."""
    names = {s.strip() for s in row["street"].split(";") if s.strip()}
    H = street_graph(G, names)
    if H.number_of_edges() == 0:
        return None, f"no OSM edge named {sorted(names)}"
    where = (row.get("where") or "").strip()
    if not where:
        return None, "needs `where` (see the cross streets below)"
    mode, _, arg = where.partition(":")
    if mode == "between":
        a, _, b = arg.partition("|")
        sa, sb = touching(G, H, a), touching(G, H, b)
        if not sa or not sb:
            return None, f"no junction with {a if not sa else b}"
        path = _shortest(H, sa, sb)
        return (path_line(H, path), "") if path else (None, "no path between the two junctions")
    path = spine(H)
    if not path:
        return None, "street has no path"
    whole = to_m(path_line(H, path))
    if mode == "whole":
        return to_ll(whole), ""
    if mode == "part":
        L = whole.length
        halves = [substring(whole, 0, L / 2), substring(whole, L / 2, L)]
        key = {"west": lambda g: g.centroid.x, "east": lambda g: -g.centroid.x,
               "south": lambda g: g.centroid.y, "north": lambda g: -g.centroid.y}.get(arg)
        if not key:
            return None, f"unknown part '{arg}'"
        return to_ll(min(halves, key=key)), ""
    if mode == "at":
        nodes = touching(G, H, arg)
        if not nodes:
            return None, f"no junction with {arg}"
        centre = Point(sum(TO_M.transform(H.nodes[n]["x"], H.nodes[n]["y"])[0] for n in nodes) / len(nodes),
                       sum(TO_M.transform(H.nodes[n]["x"], H.nodes[n]["y"])[1] for n in nodes) / len(nodes))
        return to_ll(_cut(whole, centre, span)), ""
    if mode == "near" and arg == "junction":
        if not junctions_m:
            return None, "no motorway junctions in the cache"
        _, j = nearest_junction(junctions_m, whole)
        return to_ll(_cut(whole, j, span)), ""
    return None, f"unknown rule '{where}'"


# --- bottlenecks ------------------------------------------------------------------------------------------------

def _node_pt_m(H, n):
    return Point(*TO_M.transform(H.nodes[n]["x"], H.nodes[n]["y"]))


def _mean(points):
    return Point(sum(p.x for p in points) / len(points), sum(p.y for p in points) / len(points))


def locate_bottleneck(G, row, junctions_m):
    """List of metric Points for one bottleneck row (bridges can give more than one), or ([], reason)."""
    H = street_graph(G, {s.strip() for s in row["arg1"].split(";") if s.strip()})
    if H.number_of_edges() == 0:
        return [], f"no OSM edge named {row['arg1']}"
    rule = row["rule"]
    edges_m = to_m(shapely.MultiLineString([path_line(H, [u, v]) for u, v in H.edges()]))
    if rule == "meet":
        nodes = touching(G, H, row["arg2"])
        return ([_mean([_node_pt_m(H, n) for n in nodes])], "") if nodes else ([], f"no junction with {row['arg2']}")
    if rule == "junction_near":
        if not junctions_m:
            return [], "no motorway junctions in the cache"
        return [nearest_junction(junctions_m, edges_m)[1]], ""
    if rule == "level_crossing":
        nodes = [n for n in H.nodes if "level_crossing" in _values(H.nodes[n].get("railway"))]
        if not nodes:
            return [], "no node tagged railway=level_crossing on this street"
        if row.get("arg2"):
            other = street_graph(G, {s.strip() for s in row["arg2"].split(";") if s.strip()})
            if other.number_of_edges():
                o = to_m(shapely.MultiLineString([path_line(other, [u, v]) for u, v in other.edges()]))
                nodes = [min(nodes, key=lambda n: _node_pt_m(H, n).distance(o))]
        return [_node_pt_m(H, nodes[0])], ""
    if rule == "bridge":
        mids = [to_m(path_line(H, [u, v])).interpolate(0.5, normalized=True) for u, v, d in H.edges(data=True)
                if [b for b in _values(d.get("bridge")) if b != "no"]]
        if not mids:
            return [], "no edge tagged bridge on this street"
        clusters = []
        for p in mids:
            for c in clusters:
                if p.distance(_mean(c)) < BRIDGE_CLUSTER_M:
                    c.append(p)
                    break
            else:
                clusters.append([p])
        return [_mean(c) for c in clusters], ""
    return [], f"unknown rule '{rule}'"


# --- cross streets (to choose `where`) ---------------------------------------------------------------------------

def cross_streets(G, street):
    """[(metres from the start, names)] of the other streets met along the whole street."""
    names = {s.strip() for s in street.split(";") if s.strip()}
    H = street_graph(G, names)
    if H.number_of_edges() == 0:
        return []
    path = spine(H)
    out, dist = [], 0.0
    for i, n in enumerate(path):
        if i:
            dist += to_m(path_line(H, [path[i - 1], n])).length
        met = set()
        for u, v, d in list(G.in_edges(n, data=True)) + list(G.out_edges(n, data=True)):
            met |= _names(d) - names
        if met:
            out.append((round(dist), sorted(met)))
    return out


def print_cross(G, street):
    rows = cross_streets(G, street)
    print(f"  cross streets along {street} (m from one end):" if rows else f"  {street}: not found")
    for m, met in rows:
        print(f"    {m:>6} m  {' / '.join(met)}")


# --- output -----------------------------------------------------------------------------------------------------

def _num(v, kind=float):
    v = (v or "").strip()
    return kind(v) if v else None


def section_feature(row, line):
    return {"type": "Feature", "geometry": mapping(_round6(line)),
            "properties": {"layer": "traffic", "id": row["id"], "name": row["label"], "tier": row["tier"],
                           "kfz": _num(row["kfz"], int), "lkw": _num(row["lkw"]), "through": _num(row["through"]),
                           "kfz_2030": _num(row["kfz_2030"], int), "lkw_2030": _num(row["lkw_2030"]),
                           "page": _num(row["page"], int), "page_through": _num(row["page_through"], int),
                           "page_2030": _num(row["page_2030"], int), "verified": row["verified"].strip().lower() == "true"}}


def bottleneck_feature(row, pt_ll, i, n):
    return {"type": "Feature", "geometry": mapping(_round6(pt_ll)),
            "properties": {"layer": "bottleneck", "id": row["id"] if n == 1 else f"{row['id']}_{i + 1}", "name": row["name"],
                           "issue": row["issue"], "note_en": row["note_en"], "note_de": row["note_de"], "quote": row["quote"],
                           "page": _num(row["page"], int), "verified": row["verified"].strip().lower() == "true"}}


def _read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def load_graph():
    """Drive graph cut to the city boundary (street names repeat in neighbouring towns), and metric junctions."""
    import geopandas as gpd
    import osmnx as ox
    G = ox.load_graphml(config.CACHE / "drive.graphml")
    boundary = gpd.read_parquet(config.CACHE / "boundary.parquet").to_crs(config.CRS_WGS84).union_all()
    inside = [n for n, d in G.nodes(data=True) if shapely.contains_xy(boundary, d["x"], d["y"])]
    G = G.subgraph(inside).copy()
    j = gpd.read_parquet(config.CACHE / "junctions.parquet").to_crs(config.CRS_METRIC)
    j = j[j["ref"].notna()]   # exits only: rest areas have no exit number
    junctions_m = [(str(r.get("name")), r.geometry) for _, r in j.iterrows()]
    return G, junctions_m


def build(G, junctions_m, sections, bottlenecks, span):
    feats, failed_where, todo = [], [], []
    print(f"{'id':<20} {'label':<46} {'result':>10}  status")
    for row in sections:
        line, why = place_section(G, row, junctions_m, span)
        if line is not None and not (MIN_M <= to_m(line).length <= MAX_M):
            line, why = None, f"length {to_m(line).length:.0f} m outside {MIN_M}-{MAX_M} m"
        if line is None:
            (todo if why.startswith("needs") else failed_where).append(row)
        else:
            feats.append(section_feature(row, line))
        print(f"{row['id']:<20} {row['label'][:46]:<46} {('%.0f m' % to_m(line).length) if line is not None else '-':>10}  {why or 'ok'}")
    for row in bottlenecks:
        pts, why = locate_bottleneck(G, row, junctions_m)
        for i, p in enumerate(pts):
            feats.append(bottleneck_feature(row, to_ll(p), i, len(pts)))
        if not pts:
            failed_where.append(row)
        print(f"{row['id']:<20} {row['name'][:46]:<46} {len(pts):>8} pt  {why or 'ok'}")
    for row in todo + [r for r in failed_where if "street" in r]:
        print_cross(G, row["street"])
    return feats, failed_where, todo


def _selfcheck():
    """Toy graph: Main is a dual carriageway (1-2-3 east, 13-12-11 west) crossed by Cross at 2/12 and Far at 3/13."""
    def ll(x_m, y_m):
        return TO_LL.transform(410000 + x_m, 5725000 + y_m)
    pos = {1: (0, 0), 2: (300, 0), 3: (900, 0), 11: (0, 20), 12: (300, 20), 13: (900, 20), 5: (300, -300), 6: (900, -300)}
    G = nx.MultiDiGraph()
    for n, (x, y) in pos.items():
        G.add_node(n, x=ll(x, y)[0], y=ll(x, y)[1])
    G.nodes[2]["railway"] = "level_crossing"

    def edge(u, v, name, **kw):
        G.add_edge(u, v, name=name, length=math.dist(pos[u], pos[v]), **kw)
    for u, v in ((1, 2), (2, 3), (13, 12), (12, 11)):
        edge(u, v, "Main", **({"bridge": "yes"} if (u, v) == (2, 3) else {}))
    for u, v in ((5, 2), (2, 5), (12, 5)):
        edge(u, v, "Cross")
    for u, v in ((6, 3), (3, 6), (13, 6)):
        edge(u, v, "Far")
    row = lambda where: {"street": "Main", "where": where}
    line, why = place_section(G, row("between:Cross|Far"), [], 400)
    assert line is not None and abs(to_m(line).length - 600) < 1, (why, line)       # one carriageway, not both
    line, _ = place_section(G, row("whole"), [], 400)
    assert abs(to_m(line).length - 900) < 1
    line, _ = place_section(G, row("part:west"), [], 400)
    assert abs(to_m(line).length - 450) < 1 and to_m(line).centroid.x < 410000 + 450
    line, _ = place_section(G, row("at:Far"), [], 400)
    assert abs(to_m(line).length - 200) < 1                                          # cut at the street's end
    assert place_section(G, row(""), [], 400)[0] is None
    pts, _ = locate_bottleneck(G, {"arg1": "Main", "arg2": "Cross", "rule": "meet"}, [])
    assert len(pts) == 1 and abs(pts[0].x - (410000 + 300)) < 1
    pts, _ = locate_bottleneck(G, {"arg1": "Main", "arg2": "Far", "rule": "level_crossing"}, [])
    assert len(pts) == 1 and abs(pts[0].x - (410000 + 300)) < 1
    pts, _ = locate_bottleneck(G, {"arg1": "Main", "arg2": "", "rule": "bridge"}, [])
    assert len(pts) == 1 and abs(pts[0].x - (410000 + 600)) < 1
    assert [m for m, _ in cross_streets(G, "Main")] in ([300, 900], [0, 600])            # either carriageway
    print("selfcheck ok")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="rewrite traffic_2018.geojson if it exists")
    parser.add_argument("--cross", metavar="STREET", help="list the cross streets along STREET and stop")
    parser.add_argument("--selfcheck", action="store_true", help="test the rules on a toy graph and stop")
    args = parser.parse_args()
    if args.selfcheck:
        _selfcheck()
        return 0
    G, junctions_m = load_graph()
    if args.cross:
        print_cross(G, args.cross)
        return 0
    out = config.TRAFFIC_NETWORK
    if out.exists() and not args.force:
        print(f"{out.name} exists, skipping (--force to redo)")
        return 0
    feats, failed, todo = build(G, junctions_m, _read(config.TRAFFIC_SECTIONS), _read(config.BOTTLENECKS), config.TRAFFIC_SPAN_M)
    out.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    n_sec = sum(f["properties"]["layer"] == "traffic" for f in feats)
    print(f"wrote {out.name}: {n_sec} sections, {len(feats) - n_sec} bottleneck points; "
          f"{len(todo)} rows still need `where`, {len(failed)} rows failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
