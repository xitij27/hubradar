"""[A1 -> A3] Truck network for the feeder: the city's LKW-Routenplan and OSM truck restrictions.

Run after 01_fetch.py:  python pipeline/trucks.py [--force]
Reads:  config.LKW_PLAN_PDF (Stadt Hamm, LKW-Routenplan, Stand 06/2013), data/cache/drive.graphml, data/cache/junctions.parquet.
Writes: data/cache/truck_routes.parquet, the stretches of drive edges that run along a signed LKW route of the plan (EPSG:25832;
        index u, v, key; from_m/to_m along the edge, at_u/at_v whether the stretch reaches that node);
        data/raw/truck_network.geojson, the same routes, the plan's signs and the OSM truck restrictions as context.geojson
        features (committed, since the PDF is not: 05_export.py copies it into context.geojson).
Spec: docs/05_pipeline.md. Newest edition: the city's dataset "Lkw-Routenplan der Stadt Hamm" (geoportal.ruhr) dates from 2010
and is not downloadable; this 06/2013 sheet is the latest.

The plan is a raster map, stored at ~300 dpi, and OSM has no signed truck network for Hamm (no hgv=designated), so the routes
are traced from the plan onto OSM streets without placing any coordinate by hand:
1. Georeference (at 100 dpi, 8.4 m per pixel): the page's labelled motorway junctions ("18 AS Hamm") are matched to OSM
   junctions by number for a first affine fit, refined by ICP of the plan's red and yellow road strokes onto OSM main roads.
2. The red route paths at 300 dpi (2.8 m per pixel), by colour (250, 52, 20); the sign rings (250, 3, 3) and their arrows
   (250, 84, 3) have other colours. Where a road-number box, a sign or a green direction arrow is drawn over a route, the stroke
   is drawn on through it, between stroke ends on opposite sides (boxes and sign values come from the PDF's text layer, signs
   without text and arrows from their colour).
3. A drive edge runs along a route where, across the street, the red is a band about one stroke wide centred within 22 m of
   it: side streets crossing a route and streets beside one fail. Edges are clipped to the stretch on red, short gaps inside an
   edge are closed, and loose route ends that a short street path joins (no detour, near the red) are joined.
4. The plan's signs: height and weight values from the text layer, LKW bans as red rings without text; each placed where its
   orange arrow points, or else where it is drawn.
"""
import argparse
import ast
import json
import re

import geopandas as gpd
import networkx as nx
import numpy as np
import pandas as pd
import shapely
import shapely.ops

import config

GEOREF_DPI = 100                                # 8.4 m per pixel for the georeference (validated fit, see docs)
DPI = 300                                       # the sheet's native raster: 2.8 m per pixel; a route stroke is ~15 px wide
LEGEND_X = 0.83                                 # georeference: right 17 % of the sheet is legend and title block
FRAME = (230, 830, 9806, 6895)                  # map frame at 300 dpi: x0, y0, x1, y1 (measured on the sheet)
LEGEND = (8231, 3700)                           # legend and title block at 300 dpi: x >= 8231 and y >= 3700
MAIN_ROADS = {"trunk", "primary", "secondary", "tertiary", "trunk_link", "primary_link", "secondary_link", "tertiary_link"}
NEVER_ROUTE = {"motorway", "service", "track", "living_street", "pedestrian"}   # ramps may be: the plan draws AS Hamm's red
ICP_GATES_M = (400, 300, 200, 150, 100, 80, 60, 50, 40, 40, 40, 40)
STROKE_PX = 15
PROFILE_PX = 20                                 # half-length of the profile across a street
BAND_MAX_PX = 26                                # wider red across a street is a route crossing it, not running along it
OFFSET_PX = 8                                   # 22 m: a street on a route runs within this of the red band's centre
CORRIDOR_PX = 4                                 # edges shorter than SHORT_M: within this of red
WIDE_PX = 25                                    # 70 m: between two on-route stretches an edge may stray this far (hand-drawn)
LABEL_PAD_PX = 10                               # a road-number box around its text
SIGN_R_PX = 56                                  # sign circles are ~103 px across
SAMPLE_M = 3
CLOSE_M = 45                                    # gaps inside an edge up to this are closed (a main road painted across a route)
STUB_M = 120                                    # a stretch from a junction ending mid-edge, shorter than this: a side street
SHORT_M = 50                                    # shorter edges count only as links between route stretches
GAP_M = 150                                     # loose route ends this close along the streets are joined ...
JOIN_PX = 22                                    # ... if the path keeps within this of red (62 m)


# --- OSM restrictions -------------------------------------------------------------------------------------------

def _values(v):
    """OSM tag value(s) as strings; osmnx keeps merged ways' values as a list (a string after graphml)."""
    if isinstance(v, str) and v.startswith("["):
        v = ast.literal_eval(v)
    return [x for x in (v if isinstance(v, list) else [v]) if isinstance(x, str)]


def _min_number(v):
    """Smallest metric number in a tag ('3,5 m' -> 3.5); None if there is none (default, below_default, 12'6")."""
    nums = [float(n.replace(",", ".")) for s in _values(v) if "'" not in s and '"' not in s
            for n in re.findall(r"\d+(?:[.,]\d+)?", s)[:1]]
    return min(nums) if nums else None


def blocked(edges):
    """Per drive edge, what stops a 7.5 t feeder: kind 'ban' (hgv=no) > 'height' > 'weight', else None; value in m or t."""
    col = lambda c: edges[c] if c in edges else pd.Series(None, index=edges.index, dtype=object)
    ban = col("hgv").map(lambda v: "no" in _values(v)).astype(bool)
    height = col("maxheight").map(_min_number).astype(float)
    weight = col("maxweight").map(_min_number).astype(float)
    kind = pd.Series(None, index=edges.index, dtype=object)
    kind[weight < config.FEEDER_MAX_WEIGHT_T] = "weight"
    kind[height < config.MIN_CLEARANCE_M] = "height"
    kind[ban] = "ban"
    value = weight.where(kind == "weight", height.where(kind == "height"))
    return pd.DataFrame({"kind": kind, "value": value})


# --- Georeferencing the plan ------------------------------------------------------------------------------------

def render_plan(pdf=config.LKW_PLAN_PDF, dpi=DPI):
    """The plan sheet as an RGB array, its motorway-junction labels as (number, x0, y) in pixels, and the PDF page."""
    import pymupdf  # only this step reads PDFs
    if not pdf.exists():
        raise SystemExit(f"{pdf} not found: copy the event material folder materials/ into the repo root")
    page = pymupdf.open(pdf)[0]
    pix = page.get_pixmap(dpi=dpi)
    img = np.frombuffer(pix.samples, np.uint8).reshape(pix.h, pix.w, pix.n)[..., :3].copy()
    s, rot = dpi / 72, page.rotation_matrix  # the sheet is stored portrait and shown landscape
    labels = []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            m = re.match(r"(\d+)\s+(AS\b|Kamener Kreuz)", " ".join(sp["text"] for sp in line["spans"]).strip())
            if m:
                r = pymupdf.Rect(line["bbox"]) * rot
                labels.append((m.group(1), r.x0 * s, (r.y0 + r.y1) / 2 * s))
    return img, labels, page


def _masks(img):
    r, g, b = (img[..., i].astype(int) for i in range(3))
    return {"route": (r > 200) & (g > 20) & (g < 100) & (b < 70),   # orange-red: Beschilderte LKW-Routen
            "yellow": (r > 200) & (g > 200) & (b < 60),             # Hauptverkehrsstraßen
            "blue": (b > 180) & (r < 60) & (g < 150)}               # motorways, junction dots


def _dot(blue, x0, y):
    """Centre of the densest 9x9 px blue box in the 50x50 px window left of a junction label: the junction dot."""
    xa, ya, k = int(x0 - 45), int(y - 25), 9
    c = np.pad(blue[ya:ya + 50, xa:xa + 50].astype(int), ((1, 0), (1, 0))).cumsum(0).cumsum(1)
    box = c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]
    iy, ix = np.unravel_index(box.argmax(), box.shape)
    return xa + ix + k / 2, ya + iy + k / 2


def _fit(P, Q):
    """Least-squares affine A (3x2) with [x y 1] @ A = [E N]."""
    return np.linalg.lstsq(np.c_[P, np.ones(len(P))], Q, rcond=None)[0]


def _apply(A, P):
    return np.c_[P, np.ones(len(P))] @ A


def _sample(geoms, step):
    """Points every `step` m along each line, both ends included: (n, 2) coordinates and each point's line index."""
    n = np.maximum(2, np.ceil(shapely.length(geoms) / step).astype(int) + 1)
    idx = np.repeat(np.arange(len(geoms)), n)
    frac = np.concatenate([np.linspace(0, 1, k) for k in n])
    return shapely.get_coordinates(shapely.line_interpolate_point(geoms[idx], frac, normalized=True)), idx


def georeference(img, labels, junctions, roads):
    """Affine pixel -> EPSG:25832, and a quality report. junctions (with `ref`) and roads (main-road lines) in 25832."""
    masks = _masks(img)
    j = junctions[junctions["ref"].map(lambda r: isinstance(r, str))]
    ref = {r: (g.x.mean(), g.y.mean()) for r, g in j.geometry.groupby(j["ref"])}  # one node per carriageway
    pairs = [(_dot(masks["blue"], x0, y), ref[n]) for n, x0, y in labels if n in ref]
    assert len(pairs) >= 3, f"LKW plan: only {len(pairs)} junction labels matched OSM junction refs, need 3"
    A = _fit(np.array([p for p, _ in pairs]), np.array([q for _, q in pairs]))

    road_pts, _ = _sample(roads.geometry.values, 10)
    tree = shapely.STRtree(shapely.points(road_pts))
    ys, xs = np.nonzero((masks["route"] | masks["yellow"])[:, : int(img.shape[1] * LEGEND_X)])
    px = np.c_[xs, ys][::2].astype(float)
    for gate in ICP_GATES_M:  # shrinking gate: far pixels (labels, symbols, roads OSM lacks) drop out
        U = _apply(A, px)
        near = road_pts[tree.nearest(shapely.points(U))]
        d = np.linalg.norm(near - U, axis=1)
        A = _fit(px[d < gate], near[d < gate])
    d = d[d < gate]
    sx, sy = np.linalg.norm(A[0]), np.linalg.norm(A[1])
    report = {"control_points": len(pairs), "median_m": round(float(np.median(d)), 1), "p90_m": round(float(np.percentile(d, 90)), 1),
              "m_per_px": (round(float(sx), 2), round(float(sy), 2)), "rotation_deg": round(float(np.degrees(np.arctan2(A[0, 1], A[0, 0]))), 2)}
    # A projected city map has one scale and no rotation; a fit that drifted off breaks these.
    assert report["median_m"] < 25 and report["p90_m"] < 60, f"LKW plan georeference too loose: {report}"
    assert abs(sx / sy - 1) < 0.02 and abs(report["rotation_deg"]) < 1, f"LKW plan georeference distorted: {report}"
    return A, report


# --- The red route paths on the sheet (300 dpi) ------------------------------------------------------------------

def _dilate(m, k):
    """Square dilation of a bool mask by k px."""
    out = m.copy()
    for d in range(1, k + 1):
        out[d:] |= m[:-d]
        out[:-d] |= m[d:]
    m2 = out.copy()
    for d in range(1, k + 1):
        out[:, d:] |= m2[:, :-d]
        out[:, :-d] |= m2[:, d:]
    return out


def _components(mask, block=4):
    """Connected components of a sparse mask, found on a block grid: pixel bboxes (y0, x0, y1, x1)."""
    H, W = mask.shape
    g = mask[: H // block * block, : W // block * block].reshape(H // block, block, W // block, block).any((1, 3))
    seen = np.zeros_like(g)
    out = []
    for sy, sx in zip(*np.nonzero(g)):
        if seen[sy, sx]:
            continue
        stack, seen[sy, sx] = [(sy, sx)], True
        y0, x0, y1, x1 = sy, sx, sy, sx
        while stack:
            y, x = stack.pop()
            y0, x0, y1, x1 = min(y0, y), min(x0, x), max(y1, y), max(x1, x)
            for yy in (y - 1, y, y + 1):
                for xx in (x - 1, x, x + 1):
                    if 0 <= yy < g.shape[0] and 0 <= xx < g.shape[1] and g[yy, xx] and not seen[yy, xx]:
                        seen[yy, xx] = True
                        stack.append((yy, xx))
        out.append((y0 * block, x0 * block, (y1 + 1) * block, (x1 + 1) * block))
    return out


def _colours(img):
    r, g, b = (img[..., i].astype(np.int16) for i in range(3))
    keep = np.ones(img.shape[:2], bool)
    keep[LEGEND[1]:, LEGEND[0]:] = False
    return {"route": (r > 200) & (g >= 30) & (g < 72) & (b >= 6) & (b < 60) & (g - b >= 12) & keep,   # (250, 52, 20)
            "ring": (r > 200) & (g < 45) & (b < 45) & keep,                                           # signs (250, 3, 3)
            "arrow": (r > 200) & (g >= 70) & (g <= 105) & (b < 30) & keep,                            # sign arrows (250, 84, 3)
            "green": (g > 180) & (r < 150) & (b < 100) & keep}                                        # arrows, hatching


def lettering(page, dpi=DPI):
    """From the plan's text layer, in pixels: road-number boxes (drawn on the routes), and sign values with their centres."""
    import pymupdf
    s, rot = dpi / 72, page.rotation_matrix
    boxes, values = [], []
    for block in page.get_text("dict")["blocks"]:
        for line in block.get("lines", []):
            t = " ".join(sp["text"] for sp in line["spans"]).strip()
            r = pymupdf.Rect(line["bbox"]) * rot * s
            if r.x1 >= LEGEND[0] and r.y1 >= LEGEND[1] or r.y0 < FRAME[1]:
                continue                                                  # legend, title
            if re.match(r"[ABLK] ?\d+", t):
                boxes.append((r.x0 - LABEL_PAD_PX, r.y0 - LABEL_PAD_PX, r.x1 + LABEL_PAD_PX, r.y1 + LABEL_PAD_PX))
            elif re.fullmatch(r"\d,\d\d ?m|\d+ ?t", t):                    # "3,80m" height, "40 t" weight
                values.append((t, ((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)))
    return boxes, values


def sign_centres(ring, values):
    """Centres of the plan's sign circles: each sign value's text, then red rings without text (the LKW bans)."""
    out = [c for _, c in values]
    for y0, x0, y1, x1 in _components(ring):
        c = ((x0 + x1) / 2, (y0 + y1) / 2)
        if 70 <= y1 - y0 <= 140 and 70 <= x1 - x0 <= 140 and all(np.hypot(c[0] - a, c[1] - b) > 40 for a, b in out):
            out.append(c)
    return out


def plan_signs(ring, arrow, values):
    """The plan's signs in pixels: (kind, value, (x, y)); kind ban | height | weight, value in m or t (None for a ban). Placed
    where the sign's orange arrow points, if it has one (the plan draws the sign beside the spot), else at the sign."""
    signs = [("weight" if t.endswith("t") else "height", float(t.rstrip("mt ").replace(",", ".")), c) for t, c in values]
    signs += [("ban", None, c) for c in sign_centres(ring, values)[len(values):]]
    at = [c for _, _, c in signs]
    for y0, x0, y1, x1 in _components(arrow, block=2):
        ys, xs = np.nonzero(arrow[y0:y1, x0:x1])
        if len(xs) < 60:
            continue
        xs, ys = xs + x0, ys + y0
        d = [np.min(np.hypot(xs - c[0], ys - c[1])) for _, _, c in signs]
        k = int(np.argmin(d))
        if d[k] <= SIGN_R_PX + 15:                                          # the arrow starts at this sign's rim
            c = signs[k][2]
            far = int(np.argmax(np.hypot(xs - c[0], ys - c[1])))
            at[k] = (xs[far], ys[far])
    return [(kind, value, xy) for (kind, value, _), xy in zip(signs, at)]


def _occluders(shape, green, boxes, centres):
    """What the plan draws over its routes: road-number boxes, sign circles, green direction arrows."""
    occ = np.zeros(shape, bool)
    for x0, y0, x1, y1 in boxes:
        occ[max(int(y0), 0):int(y1) + 1, max(int(x0), 0):int(x1) + 1] = True
    k = SIGN_R_PX
    yy, xx = np.mgrid[-k:k + 1, -k:k + 1]
    for cx, cy in centres:
        occ[int(cy) - k:int(cy) + k + 1, int(cx) - k:int(cx) + k + 1] |= yy ** 2 + xx ** 2 <= k * k
    occ |= _dilate(~_dilate(~green, 6), 9)                                  # arrows: hatching is thinner than 13 px
    return occ


def _thick_line(shape, p, q, w):
    yy, xx = np.mgrid[:shape[0], :shape[1]]
    d = np.subtract(q, p)
    t = np.clip(((xx - p[0]) * d[0] + (yy - p[1]) * d[1]) / max(d @ d, 1e-9), 0, 1)
    return (xx - p[0] - t * d[0]) ** 2 + (yy - p[1] - t * d[1]) ** 2 <= (w / 2) ** 2


def _stroke_dir(route, occ, x, y, r=30):
    """Unit direction of the red stroke just outside an occluder near (x, y): principal axis of its pixels; None if no stroke."""
    y0, x0 = max(int(y) - r, 0), max(int(x) - r, 0)
    ys, xs = np.nonzero(route[y0:int(y) + r, x0:int(x) + r] & ~occ[y0:int(y) + r, x0:int(x) + r])
    if len(xs) < 20:
        return None
    pts = np.c_[xs, ys] - np.c_[xs, ys].mean(0)
    w, v = np.linalg.eigh(pts.T @ pts)
    return v[:, 1] if w[1] > 3 * max(w[0], 1e-9) else None


def bridge(route, occ, pad=8, align=np.cos(np.radians(45)), max_px=320):
    """Draw the routes on through what is drawn over them: in each occluding blob, join stroke ends on opposite sides of its
    rim of which one stroke heads along the join (each end once); then a stroke ending at such a join (a T-junction).
    Blobs over max_px are clusters of signs beside the routes and are skipped. Returns the mask and the number of joins."""
    out, n = route.copy(), 0
    for y0, x0, y1, x1 in _components(occ, block=2):
        y0, x0, y1, x1 = max(y0 - pad, 0), max(x0 - pad, 0), min(y1 + pad, occ.shape[0]), min(x1 + pad, occ.shape[1])
        if max(y1 - y0, x1 - x0) > max_px:
            continue
        o = occ[y0:y1, x0:x1]
        entry = route[y0:y1, x0:x1] & _dilate(o, 6) & ~o
        centre = np.argwhere(o).mean(0)[::-1] + (x0, y0)
        ends = []
        for a, b, c, d in _components(entry, block=2):
            ys, xs = np.nonzero(entry[a:c, b:d])
            if len(xs) >= 12:
                e = np.array([xs.mean() + b + x0, ys.mean() + a + y0])
                ends.append((e, _stroke_dir(route, occ, *e)))
        pairs = []
        for i in range(len(ends)):
            for j in range(i + 1, len(ends)):
                (p, dp), (q, dq) = ends[i], ends[j]
                a1, a2 = p - centre, q - centre
                if a1 @ a2 > -0.5 * np.linalg.norm(a1) * np.linalg.norm(a2):
                    continue                                                  # not on opposite sides
                v = (q - p) / max(np.linalg.norm(q - p), 1e-9)
                fit = max(abs(v @ dp) if dp is not None else 0, abs(v @ dq) if dq is not None else 0)
                if fit >= align:
                    pairs.append((fit, i, j))
        used, segs = set(), []
        for _, i, j in sorted(pairs, reverse=True):
            if not {i, j} & used:
                used |= {i, j}
                segs.append((ends[i][0], ends[j][0]))
        for i, (p, d) in enumerate(ends):
            if i in used or d is None or not segs:
                continue
            c = min((a + np.clip((p - a) @ (b - a) / max((b - a) @ (b - a), 1e-9), 0, 1) * (b - a) for a, b in segs),
                    key=lambda f: np.linalg.norm(f - p))
            if np.linalg.norm(c - p) > 1 and abs((c - p) @ d) >= align * np.linalg.norm(c - p):
                segs.append((p, c))
        for a, b in segs:
            out[y0:y1, x0:x1] |= _thick_line(o.shape, a - (x0, y0), b - (x0, y0), STROKE_PX)
        n += len(segs)
    return out, n


# --- OSM streets along the red ----------------------------------------------------------------------------------

def _to_px(A, pts):
    """EPSG:25832 -> sheet pixels for the affine A (3x2, [x y 1] @ A = [E N])."""
    return (np.c_[pts, np.ones(len(pts))] @ np.linalg.inv(np.r_[A.T, [[0, 0, 1]]]).T)[:, :2]


def _on_sheet(xy):
    x0, y0, x1, y1 = FRAME
    return ((xy[:, 0] >= x0) & (xy[:, 0] < x1) & (xy[:, 1] >= y0) & (xy[:, 1] < y1)
            & ~((xy[:, 0] >= LEGEND[0]) & (xy[:, 1] >= LEGEND[1])))


def _lookup(mask, xy):
    xi = np.clip(np.rint(xy[..., 0]).astype(int), 0, mask.shape[1] - 1)
    yi = np.clip(np.rint(xy[..., 1]).astype(int), 0, mask.shape[0] - 1)
    return mask[yi, xi]


def band_test(route, xy, tangent):
    """Per street sample: across the street, is the nearest red within OFFSET_PX a band at most BAND_MAX_PX wide (not
    reaching the profile's ends), centred within OFFSET_PX of the street? Then the street runs along that red stroke."""
    n = np.c_[-tangent[:, 1], tangent[:, 0]]
    t = np.arange(-PROFILE_PX, PROFILE_PX + 1)
    prof = _lookup(route, xy[:, None, :] + t[None, :, None] * n[:, None, :])
    c = PROFILE_PX
    ok, done = np.zeros(len(xy), bool), np.zeros(len(xy), bool)
    for s in sorted(range(-OFFSET_PX, OFFSET_PX + 1), key=abs):
        j = c + s
        seed = prof[:, j] & ~done
        if seed.any():
            a = j - np.cumprod(prof[seed, j::-1], axis=1).sum(1) + 1
            b = j + np.cumprod(prof[seed, j:], axis=1).sum(1) - 1
            ok[seed] = (a > 0) & (b < 2 * c) & (b - a + 1 <= BAND_MAX_PX) & (np.abs((a + b) / 2 - c) <= OFFSET_PX)
            done |= seed
    return ok


def _runs(flags):
    """(first, last) index of each run of True."""
    f = np.diff(np.r_[False, flags, False].astype(np.int8))
    return list(zip(np.nonzero(f == 1)[0], np.nonzero(f == -1)[0] - 1))


def _fill(f, near, k):
    """Close gaps inside an edge of up to k samples, or of any length that stays near the red; extend a long run that stops
    within k samples of an end to that end (at junctions the red of crossing roads breaks the band)."""
    out = f.copy()
    for s, e in _runs(~f):
        if s > 0 and e < len(f) - 1 and (e - s + 1 <= k or near[s:e + 1].all()):
            out[s:e + 1] = True
    for s, e in _runs(out):
        if e - s + 1 >= STUB_M / SAMPLE_M:
            if 0 < s <= k:
                out[:s] = True
            if len(f) - 1 - e <= k:
                out[e + 1:] = True
    return out


def stretches(edges, route, A):
    """Stretches of drive edges along the red: u, v, key, from_m, to_m, at_u, at_v, edge_m, sheet_end."""
    sub = edges[~edges["highway"].map(lambda v: set(_values(v)) <= NEVER_ROUTE).to_numpy()]
    geoms = sub.geometry.values
    L = shapely.length(geoms)
    n = np.maximum(3, np.ceil(L / SAMPLE_M).astype(int) + 1)
    idx = np.repeat(np.arange(len(geoms)), n)
    frac = np.concatenate([np.linspace(0, 1, k) for k in n])
    xy = _to_px(A, shapely.get_coordinates(shapely.line_interpolate_point(geoms[idx], frac, normalized=True)))
    starts, ends = np.r_[0, np.cumsum(n)[:-1]], np.cumsum(n) - 1
    tangent = np.gradient(xy, axis=0)
    tangent[starts], tangent[ends] = xy[starts + 1] - xy[starts], xy[ends] - xy[ends - 1]
    tangent /= np.maximum(np.linalg.norm(tangent, axis=1, keepdims=True), 1e-9)
    sheet = _on_sheet(xy)
    cand = _lookup(_dilate(route, OFFSET_PX + STROKE_PX // 2 + 2), xy) & sheet
    along = np.zeros(len(xy), bool)
    along[cand] = band_test(route, xy[cand], tangent[cand])
    near_red = _lookup(_dilate(route, CORRIDOR_PX), xy) & sheet
    wide = _lookup(_dilate(route, WIDE_PX), xy) & sheet
    out = []
    for i in np.nonzero(np.add.reduceat(cand.astype(int), starts) > 0)[0]:
        s0, k = starts[i], n[i]
        step = L[i] / (k - 1)
        f = near_red[s0:s0 + k] if L[i] < SHORT_M else _fill(along[s0:s0 + k], wide[s0:s0 + k], int(CLOSE_M / step))
        sh = sheet[s0:s0 + k]
        for a, b in _runs(f):
            out.append((*sub.index[i], a * step, b * step, a == 0, b == k - 1, L[i], (a > 0 and not sh[a - 1]) or (b < k - 1 and not sh[b + 1])))
    return pd.DataFrame(out, columns=["u", "v", "key", "from_m", "to_m", "at_u", "at_v", "edge_m", "sheet_end"])


def select(p):
    """Whole edges and long stretches; edges shorter than SHORT_M only where they link route stretches (dead ends pruned).
    A stretch that reaches neither end of its edge (and not the sheet's edge) is a street running beside a route."""
    length = p["to_m"] - p["from_m"]
    full = p["at_u"] & p["at_v"]
    short = full & (p["edge_m"] < SHORT_M)
    floating = ~p["at_u"] & ~p["at_v"] & ~p["sheet_end"]
    kept = p[(full & ~short) | (~full & ~floating & (p["edge_m"] >= SHORT_M) & ((length >= STUB_M) | (p["sheet_end"] & (length >= SHORT_M))))]
    route_nodes = set(kept.loc[kept["at_u"], "u"]) | set(kept.loc[kept["at_v"], "v"])
    links = p[short]
    while len(links):
        nb = {}
        for r in links.itertuples():
            nb.setdefault(r.u, set()).add(r.v)
            nb.setdefault(r.v, set()).add(r.u)
        dead = np.array([(r.u not in route_nodes and len(nb[r.u]) < 2) or (r.v not in route_nodes and len(nb[r.v]) < 2)
                         for r in links.itertuples()])
        if not dead.any():
            break
        links = links[~dead]
    return pd.concat([kept, links], ignore_index=True)


def join_ends(sel, edges, route, A):
    """Join loose route ends (no other stretch within 12 m but the reverse of the same street) to each other, or else to the
    nearest route node, along a street path of at most GAP_M that is no detour (<= 1.6 x straight + 30/60 m) and keeps
    within JOIN_PX of red: junctions where a main road is painted across a route, roundabouts, a route turning under a box."""
    geo = dict(zip(edges.index, edges.geometry.values))
    keys = {}
    for u, v, k in edges.index:
        keys.setdefault((u, v), []).append(k)
    G = nx.Graph()
    for (u, v, k), g in geo.items():
        if not set(_values(edges.at[(u, v, k), "highway"])) <= NEVER_ROUTE and (not G.has_edge(u, v) or G[u][v]["w"] > g.length):
            G.add_edge(u, v, w=g.length, edge=(u, v, k))
    near = _dilate(route, JOIN_PX)
    rows = list(sel.itertuples(index=False))
    lines = [geo[(r.u, r.v, r.key)] for r in rows]
    tree = shapely.STRtree([shapely.ops.substring(g, r.from_m, r.to_m) for g, r in zip(lines, rows)])
    street = [frozenset((r.u, r.v)) for r in rows]

    def rest(i, end):  # the edge beyond a loose end, to the node ahead
        r = rows[i]
        return shapely.ops.substring(lines[i], r.to_m, r.edge_m) if end == "to" else shapely.ops.substring(lines[i], 0, r.from_m)

    def keeps_to_red(parts):
        pts = [shapely.get_coordinates(shapely.line_interpolate_point(g, np.arange(0, g.length + 1, 5))) for g in parts if g.length > 0]
        return bool(pts) and _lookup(near, _to_px(A, np.concatenate(pts))).all()

    loose = []                                                   # (piece, end, xy, node ahead, metres to it)
    for i, r in enumerate(rows):
        for end, m, node, gap in (("from", r.from_m, r.u, r.from_m), ("to", r.to_m, r.v, r.edge_m - r.to_m)):
            xy = shapely.get_coordinates(shapely.line_interpolate_point(lines[i], m))[0]
            if all(street[j] == street[i] for j in tree.query(shapely.Point(xy), predicate="dwithin", distance=12)):
                loose.append((i, end, xy, node, gap))
    route_nodes = {r.u for r in rows if r.at_u} | {r.v for r in rows if r.at_v}
    node_xy = {n: shapely.get_coordinates(shapely.get_point(geo[(r.u, r.v, r.key)], 0 if n == r.u else -1))[0]
               for r in rows for n in (r.u, r.v) if n in route_nodes}
    joins = []
    for a, (i, end_i, p, n_i, x_i) in enumerate(loose):
        if n_i not in G or x_i > GAP_M:
            continue
        dist, path = nx.single_source_dijkstra(G, n_i, cutoff=GAP_M - x_i, weight="w")
        for b, (j, end_j, q, n_j, x_j) in enumerate(loose):              # another loose end
            if b > a and n_j in dist and street[i] != street[j]:
                total = x_i + dist[n_j] + x_j
                if total <= min(GAP_M, 1.6 * np.linalg.norm(p - q) + 30):
                    nodes = path[n_j]
                    if keeps_to_red([rest(i, end_i), rest(j, end_j)] + [geo[G[u][v]["edge"]] for u, v in zip(nodes, nodes[1:])]):
                        joins.append((0, total, a, b, nodes))
        own = {rows[i].u} if rows[i].at_u else set()
        own |= {rows[i].v} if rows[i].at_v else set()
        for n, d in sorted(dist.items(), key=lambda kv: kv[1]):         # else the nearest route node (a T-junction)
            if n in route_nodes and n not in own and x_i + d <= 1.6 * np.linalg.norm(p - node_xy[n]) + 60:
                nodes = path[n]
                if not any(m in route_nodes and m not in own for m in nodes[:-1]) and \
                        keeps_to_red([rest(i, end_i)] + [geo[G[u][v]["edge"]] for u, v in zip(nodes, nodes[1:])]):
                    joins.append((1, x_i + d, a, None, nodes))
                break
    out, add, used = sel.copy(), [], set()
    for _, _, a, b, nodes in sorted(joins, key=lambda j: j[:2]):
        if a in used or b in used:
            continue
        used |= {a, b} - {None}
        for i, end in [loose[a][:2]] + ([loose[b][:2]] if b is not None else []):
            r = rows[i]
            twins = out.index[(out["u"] == r.v) & (out["v"] == r.u)]       # the same street the other way
            if end == "to":
                out.loc[out.index[i], ["to_m", "at_v"]] = [r.edge_m, True]
                out.loc[twins, ["from_m", "at_u"]] = [0.0, True]
            else:
                out.loc[out.index[i], ["from_m", "at_u"]] = [0.0, True]
                out.loc[twins, ["to_m", "at_v"]] = [r.edge_m, True]
        for u, v in zip(nodes, nodes[1:]):
            for uu, vv in ((u, v), (v, u)):
                for k in keys.get((uu, vv), []):
                    L = geo[(uu, vv, k)].length
                    add.append((uu, vv, k, 0.0, L, True, True, L, False))
    joined = pd.concat([out, pd.DataFrame(add, columns=sel.columns)], ignore_index=True)
    return joined.drop_duplicates(["u", "v", "key", "from_m", "to_m"]), len(used)


def digitise(edges, junctions, pdf=config.LKW_PLAN_PDF):
    """Stretches of drive edges on signed LKW routes (GeoDataFrame, 25832, index u, v, key), the plan's signs (points with
    kind, value) and a report."""
    img100, labels, _ = render_plan(pdf, GEOREF_DPI)
    roads = edges[edges["highway"].map(lambda v: bool(set(_values(v)) & MAIN_ROADS))]
    A100, report = georeference(img100, labels, junctions, roads)
    del img100
    img, _, page = render_plan(pdf, DPI)
    r = DPI // GEOREF_DPI                                       # pixel x at DPI is pixel (x - 1) / r at GEOREF_DPI (centres)
    A = np.r_[A100[:2] / r, [A100[2] - (A100[0] + A100[1]) / r]]
    m = _colours(img)
    del img
    boxes, values = lettering(page)
    route, report["bridges"] = bridge(m["route"], _occluders(m["route"].shape, m["green"], boxes, sign_centres(m["ring"], values)))
    found = plan_signs(m["ring"], m["arrow"], values)
    signs = gpd.GeoDataFrame({"kind": [k for k, _, _ in found], "value": [v for _, v, _ in found]},
                             geometry=shapely.points(_apply(A, np.array([xy for _, _, xy in found], float))), crs=edges.crs)
    report["signs"] = signs["kind"].value_counts().to_dict()
    sel = select(stretches(edges, route, A))
    sel, report["joined_ends"] = join_ends(sel, edges, route, A)
    sel = sel.reset_index(drop=True)
    geo = dict(zip(edges.index, edges.geometry.values))
    geoms = [geo[(r.u, r.v, r.key)] if r.at_u and r.at_v else shapely.ops.substring(geo[(r.u, r.v, r.key)], r.from_m, r.to_m)
             for r in sel.itertuples()]
    tags = edges.loc[list(zip(sel.u, sel.v, sel.key))].filter(["name", "ref", "highway"]).map(lambda v: (_values(v) or [None])[0])
    out = gpd.GeoDataFrame(tags.reset_index(drop=True).join(sel[["u", "v", "key", "from_m", "to_m", "at_u", "at_v"]]),
                           geometry=geoms, crs=edges.crs).set_index(["u", "v", "key"])
    report["route_km"] = round(float(out.length.sum()) / 1000 / 2, 1)  # two-way streets are two edges
    return out, signs, report


# --- Uses in 03_access and 05_export ----------------------------------------------------------------------------

def truck_route_m(G, routes, nodes):
    """Drive metres from the nearest LKW-route node to each node (route -> site, as the feeder drives); None if unreachable.
    G is the feeder graph, i.e. with `blocked` edges removed. A route node is a node a route stretch reaches."""
    u, v = routes.index.get_level_values("u"), routes.index.get_level_values("v")
    sources = (set(u[routes["at_u"].to_numpy()]) | set(v[routes["at_v"].to_numpy()])) & set(G.nodes)
    d = nx.multi_source_dijkstra_path_length(G, sources, weight="length") if sources else {}
    return {n: (round(d[n]) if n in d else None) for n in nodes}


def _label(row):
    for c in ("ref", "name"):
        vals = _values(row.get(c))
        if vals:
            return vals[0]
    return None


def _round6(geom):
    return shapely.transform(geom, lambda c: np.round(c, 6))


def context_features(routes, edges, signs=None):
    """context.geojson features: `truck_route` lines merged per road, `truck_sign` points (the plan's signs) and
    `truck_restriction` points (OSM), in WGS84 with 6 decimals."""
    feats = []
    if signs is not None:
        for p, kind, value in zip(signs.to_crs(config.CRS_WGS84).geometry, signs["kind"], signs["value"]):
            feats.append({"type": "Feature", "geometry": shapely.geometry.mapping(_round6(p)),
                          "properties": {"layer": "truck_sign", "kind": kind, "value": None if pd.isna(value) else float(value)}})
    r = gpd.GeoDataFrame({"name": [_label(row) for _, row in routes.iterrows()]}, geometry=routes.geometry.values, crs=routes.crs)
    for name, g in r.groupby(r["name"].fillna(""), sort=True):
        line = shapely.line_merge(shapely.union_all(g.geometry.values)).simplify(5)
        geom = gpd.GeoSeries([line], crs=routes.crs).to_crs(config.CRS_WGS84).iloc[0]
        feats.append({"type": "Feature", "geometry": shapely.geometry.mapping(_round6(geom)),
                      "properties": {"layer": "truck_route", "name": name or None}})
    b = blocked(edges)
    hit = edges[b["kind"].notna()]
    pts = gpd.GeoSeries(shapely.line_interpolate_point(hit.geometry.values, 0.5, normalized=True), crs=edges.crs).to_crs(config.CRS_WGS84)
    seen = set()
    for (_, row), p, kind, value in zip(hit.iterrows(), pts, b.loc[hit.index, "kind"], b.loc[hit.index, "value"]):
        key = (kind, round(p.x, 4), round(p.y, 4))  # both directions of a two-way street
        if key in seen:
            continue
        seen.add(key)
        feats.append({"type": "Feature", "geometry": shapely.geometry.mapping(_round6(p)),
                      "properties": {"layer": "truck_restriction", "name": _label(row), "kind": kind,
                                     "value": None if pd.isna(value) else float(value)}})
    return feats


def _selfcheck():
    assert _min_number("3,5 m") == 3.5 and _min_number("['4', '3.2']") == 3.2
    assert _min_number("default") is None and _min_number("12'6\"") is None and _min_number(float("nan")) is None
    e = pd.DataFrame({"hgv": ["no", "destination", None, None], "maxheight": [None, "3.2", "4", None],
                      "maxweight": [None, None, "2.5", "['7.5', '30']"]})
    assert blocked(e)["kind"].fillna("").tolist() == ["ban", "height", "weight", ""]
    assert _runs(np.array([0, 1, 1, 0, 1], bool)) == [(1, 2), (4, 4)]
    f = _fill(np.array([1] * 50 + [0] * 3 + [1] * 30 + [0] * 4, bool), np.zeros(87, bool), 5)
    assert f.all(), "an inner gap of 3 and an end gap of 4 samples (k = 5) close"
    # a horizontal stroke (rows 50-64): a street on it runs along it; one 20 px off, or one crossing it, does not
    red = np.zeros((120, 200), bool)
    red[50:65] = True
    xs = np.arange(30, 170, 10.0)
    along = lambda y, t: band_test(red, np.c_[xs, np.full(len(xs), y)], np.tile(t, (len(xs), 1)))
    assert along(57, [1.0, 0.0]).all() and not along(77, [1.0, 0.0]).any()
    assert not band_test(red, np.c_[np.full(5, 100.0), np.arange(54, 59.0)], np.tile([0.0, 1.0], (5, 1))).any()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--force", action="store_true", help="recompute even if outputs exist")
    args = parser.parse_args()
    _selfcheck()
    out = config.CACHE / "truck_routes.parquet"
    if out.exists() and not args.force:
        print(f"{out.name} exists, skipping (--force to redo)")
        return
    import osmnx as ox
    edges = ox.graph_to_gdfs(ox.load_graphml(config.CACHE / "drive.graphml"), nodes=False).to_crs(config.CRS_METRIC)
    junctions = gpd.read_parquet(config.CACHE / "junctions.parquet").to_crs(config.CRS_METRIC)
    routes, signs, report = digitise(edges, junctions)
    routes.to_parquet(out)
    fc = {"type": "FeatureCollection", "features": context_features(routes, edges, signs)}
    config.TRUCK_NETWORK.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {out.name}: {len(routes)} stretches, {report}; {config.TRUCK_NETWORK.name}: {len(fc['features'])} features")


if __name__ == "__main__":
    main()
