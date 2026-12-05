// web/src/lib/suitability.js
// Location suitability per H3 hex: the heat map behind "why a hub belongs here". Tested in web/tests/suitability.test.mjs.
// Pure functions, no DOM. Inputs are contract files only (docs/02_data_contract.md): demand.geojson, context.geojson,
// meta.json reach_sample. The ranking itself is lib/scoring.js scoreSites(), used unchanged: every hex is scored as a stand-in
// site. Spec: docs/03_scoring.md, section "Location heat map".
//
// What a hex can know and a plot cannot (and the reverse):
//   computed here from contract data, straight-line instead of network distance:
//     demand_2km, pressure, stem_km, bike_route_m, feeder_min (proxy), truck_route_m, neighbours_50m,
//     rent_m2 (the IHK asking rent for shop units in the `rent_zone` the centre lies in; null where the IHK has none)
//   plot-specific, unknown for an area, so null = neutral (half points) in scoreSites():
//     barriers, feeder_sensitive_m, manoeuvre, conv_eur, units, funding, available, planning, synergy
// Two corrections keep the map from drawing the data instead of the city: hexes whose catchment runs off the data are
// not scored (MAX_OUTSIDE), and with hubs placed on the map, demand those hubs already reach does not count again.
// The ranked list is the best hexes, a reach radius apart (pickHexes); there is no fixed candidate list (contract v1.8).
// Min-max normalisation is invariant to any increasing affine transform, so a straight-line proxy that is a
// + b × (network value) ranks hexes exactly as the network value would. That is the assumption behind the proxies.
import { scoreSites } from './scoring.js';
import { excludes } from './nature.js';

/** Bike radius of the catchment the site metric demand_2km uses (docs/02_data_contract.md, IML tour radius). */
export const NETWORK_RADIUS_M = 2000;
/** Buffer around pedestrian zones that counts as parking pressure (pipeline/config.py PRESSURE_BUFFER_M). */
export const PRESSURE_BUFFER_M = 300;
/**
 * A counted street section (context `traffic`, `kfz` vehicles/day) above this volume is a major road: over three million
 * motor vehicles a year, the volume of a "Hauptverkehrsstraße" in § 47b Nr. 3 BImSchG (which also asks for a federal, state
 * or cross-border road; only the volume is borrowed). Hamm's noise action plan applies the same line to its streets
 * (Lärmaktionsplanung Stufe 4, 2024, ch. 7). Hexes near one count as parking pressure: a van stopping there blocks a lane.
 */
export const MAJOR_ROAD_KFZ = 3e6 / 365;
/** How near a major road a hex centre counts as parking pressure. 100 m is our judgement, not a source. */
export const MAJOR_ROAD_BUFFER_M = 100;
/**
 * Room for a hub: about 600 m² of open lot incl. manoeuvring, or at least 100 m² indoors (docs/01_context.md: ICEM 2018,
 * IML Herne 2022 p. 16). A hex has room when a plot (context `plot`: car park ≥ 600 m², parking garage, brownfield lot
 * ≥ 600 m²; pipeline/05_export.py) lies within this many metres of its centre. 300 m is our judgement, not a source.
 */
export const PLOT_RADIUS_M = 300;
/** Zensus 2022 publishes residents on a 100 m × 100 m grid (Destatis), the finest input behind demand. */
export const ZENSUS_CELL_M2 = 100 * 100;
/** H3 is an aperture-7 grid: each coarser level is 7× the area, each finer level 1/7 (h3geo.org, "Indexing"). */
export const H3_APERTURE = 7;
/** Contract hex resolution (docs/02_data_contract.md, demand.geojson). */
export const H3_RES = 10;
/** Fifths of the hex scores: the pattern checks (drivers, resolutionCheck) compare them. The map colour is continuous. */
export const CLASSES = 5;
/**
 * A hex is scored only when at most this share of its catchment disk lies outside the data. Beyond that its parcel
 * count falls because the data ends, not because the place is worse: that drew a red rim around the first heat map.
 * 10 % is our judgement, not a source.
 */
export const MAX_OUTSIDE = 0.1;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const R_EARTH = 6371008.8;

/** Local equirectangular projection in metres around lat0: < 0.1 % error across a 10 km city. */
export function projector(lat0) {
  const ky = (R_EARTH * Math.PI) / 180, kx = ky * Math.cos((lat0 * Math.PI) / 180);
  return ([lon, lat]) => [lon * kx, lat * ky];
}

const segDist = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const inRing = (p, ring) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

/** Longest piece a line is cut into, in segments: a short piece has a tight bounding box, so distToLines skips more. */
const PIECE = 16;
/** Context geometry projected once: polygons as rings, lines as point lists (cut into pieces of PIECE segments). */
function shapes(context, proj, layers = null) {
  const polys = [], lines = [], points = [];
  const addLine = (l) => { for (let i = 0; i < l.length - 1; i += PIECE) lines.push(l.slice(i, i + PIECE + 1)); };
  for (const f of (context && context.features) || []) {
    if ((layers && !layers.includes(f.properties && f.properties.layer)) || !f.geometry) continue;
    const g = f.geometry;
    if (g.type === 'Polygon') polys.push(g.coordinates.map((r) => r.map(proj)));
    else if (g.type === 'MultiPolygon') g.coordinates.forEach((p) => polys.push(p.map((r) => r.map(proj))));
    else if (g.type === 'LineString') addLine(g.coordinates.map(proj));
    else if (g.type === 'MultiLineString') g.coordinates.forEach((l) => addLine(l.map(proj)));
    else if (g.type === 'Point') points.push(proj(g.coordinates));
  }
  return { polys, lines, points };
}
/** Bounding box [x0, y0, x1, y1] of a point list, computed once per list, so point tests skip far geometry. */
const boxes = new WeakMap();
const boxOf = (pts) => {
  let b = boxes.get(pts);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
    boxes.set(pts, b);
  }
  return b;
};
const boxDist = (p, [x0, y0, x1, y1]) => Math.hypot(Math.max(x0 - p[0], 0, p[0] - x1), Math.max(y0 - p[1], 0, p[1] - y1));
const inPoly = (p, poly) => boxDist(p, boxOf(poly[0])) === 0 && inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h));
const distToLines = (p, lines) => {
  let d = Infinity;
  for (const l of lines) {
    if (boxDist(p, boxOf(l)) >= d) continue; // no segment of l can be nearer
    for (let i = 1; i < l.length; i++) d = Math.min(d, segDist(p, l[i - 1], l[i]));
  }
  return d;
};
const distToPoly = (p, poly) => (inPoly(p, poly) ? 0 : distToLines(p, poly));
const nearest = (p, pts) => pts.reduce((d, q) => Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1])), Infinity);

/** Shoelace area of a projected ring, m². */
const ringArea = (ring) => {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]);
  return Math.abs(a) / 2;
};

/**
 * Demand hexes as cells: { id, xy (m), ll ([lon, lat]), area (m²), pd, people, feature }. The projection is centred
 * on the data.
 * Centroid = mean of the hex corners (exact for a hexagon).
 */
export function hexCells(demand) {
  const feats = ((demand && demand.features) || []).filter((f) => f.geometry && f.geometry.type === 'Polygon');
  if (!feats.length) return { cells: [], proj: null };
  const lat0 = feats.reduce((a, f) => a + f.geometry.coordinates[0][0][1], 0) / feats.length;
  const proj = projector(lat0);
  const cells = feats.map((f) => {
    const ring = f.geometry.coordinates[0];
    const open = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring;
    const pr = open.map(proj);
    const xy = [pr.reduce((a, p) => a + p[0], 0) / pr.length, pr.reduce((a, p) => a + p[1], 0) / pr.length];
    const ll = [open.reduce((a, q) => a + q[0], 0) / open.length, open.reduce((a, q) => a + q[1], 0) / open.length];
    const p = f.properties || {};
    return { id: String(p.h3), xy, ll, corners: pr, area: ringArea(pr), pd: isNum(p.pd_total) ? p.pd_total : 0, people: isNum(p.people) ? p.people : null, feature: f };
  });
  return { cells, proj };
}

/** Straight-line demand within radius r of point p (metres). */
const demandWithin = (p, cells, r) => {
  const r2 = r * r;
  let s = 0;
  for (const c of cells) { const dx = c.xy[0] - p[0], dy = c.xy[1] - p[1]; if (dx * dx + dy * dy <= r2) s += c.pd; }
  return s;
};

/**
 * Calibrate the straight-line radius that reproduces the pipeline's 2 km bike-network demand at sample points (meta.json
 * reach_sample, as { geometry: { coordinates }, properties: { m: { demand_2km } } }):
 * r* = argmin Σ_points (ln(straight-line demand within r) − ln(demand_2km))², r from 1.0 to 3.0 km in 50 m steps.
 * Bike networks detour, so with real data r* < 2 km; the gap is the network's circuity (2 km / r*).
 * Fewer than 3 usable points: no calibration, r = 2 km.
 */
export function calibrateRadius(cells, sites, proj) {
  const pts = (sites || [])
    .filter((s) => s.geometry && isNum(s.properties && s.properties.m && s.properties.m.demand_2km) && s.properties.m.demand_2km > 0)
    .map((s) => ({ xy: proj(s.geometry.coordinates), d: s.properties.m.demand_2km }));
  if (pts.length < 3 || !cells.length) return { r: NETWORK_RADIUS_M, n: pts.length, calibrated: false, err: null };
  let best = { r: NETWORK_RADIUS_M, e: Infinity };
  for (let r = 1000; r <= 3000; r += 50) {
    let e = 0;
    for (const p of pts) { const s = demandWithin(p.xy, cells, r); e += s > 0 ? Math.log(s / p.d) ** 2 : 100; }
    if (e < best.e - 1e-12) best = { r, e };
  }
  // Typical remaining mismatch at r*, as a ratio: exp(RMS of the log error).
  return { r: best.r, n: pts.length, calibrated: true, err: Math.exp(Math.sqrt(best.e / pts.length)) - 1 };
}

/** Convex hull (Andrew's monotone chain), counter-clockwise, without a repeated end point. */
export function convexHull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (pts) => {
    const h = [];
    for (const q of pts) { while (h.length >= 2 && cross(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop(); h.push(q); }
    return h.slice(0, -1);
  };
  return half(p).concat(half(p.reverse()));
}

/** Share of a disk of radius r, centred d inside a straight data edge, that lies beyond the edge (a circular segment). */
export function outsideShare(d, r) {
  if (d >= r) return 0;
  const th = 2 * Math.acos(Math.max(-1, d / r));
  return (th - Math.sin(th)) / (2 * Math.PI);
}

/**
 * The part of hexSites() that depends on the data only, not on placed hubs: the cells, the calibrated radius
 * and, per cell, the distances, the knock-outs from data, the pressure flag and the data-edge flag. Compute it once per
 * data load and pass it to hexSites(), so placing a hub only redoes the demand sums.
 */
export function hexBase(demand, context, reach) {
  const { cells, proj } = hexCells(demand);
  if (!cells.length) return { cells, proj, radius: { r: NETWORK_RADIUS_M, n: 0, calibrated: false, err: null }, info: [], pressured: [], hasPressureData: false };
  const radius = calibrateRadius(cells, reach, proj);

  const ped = shapes(context, proj, ['pedestrian_zone']).polys;
  const quarter = shapes(context, proj, ['model_quarter']).polys;
  const blocked = shapes({ features: ((context && context.features) || []).filter((f) => excludes(f.properties)) },
    proj, ['protected', 'forest']).polys;
  const water = shapes(context, proj, ['water']).polys;
  const plots = shapes(context, proj, ['plot']).polys;
  const nearPlot = (p) => plots.some((q) => boxDist(p, boxOf(q[0])) <= PLOT_RADIUS_M && distToPoly(p, q) <= PLOT_RADIUS_M);
  const bike = shapes(context, proj, ['bike_main_route']).lines;
  const junctions = shapes(context, proj, ['junction']).points;
  const trucks = shapes(context, proj, ['truck_route']).lines; // the city's LKW-Routenplan
  const major = shapes({ features: ((context && context.features) || []).filter((f) => f.properties && f.properties.kfz > MAJOR_ROAD_KFZ) },
    proj, ['traffic']).lines;
  // IHK rent zones (pipeline/rent.py): a hex takes the rent_m2 of the zone its centre lies in, else null (neutral).
  const rentZones = ((context && context.features) || []).filter((f) => f.properties && f.properties.layer === 'rent_zone')
    .map((f) => ({ rent: f.properties.rent_m2, polys: shapes({ features: [f] }, proj).polys }));
  const rentAt = (p) => { const z = rentZones.find((r) => r.polys.some((q) => inPoly(p, q))); return z && isNum(z.rent) ? z.rent : null; };
  const hull = convexHull(cells.flatMap((c) => c.corners));
  const hullEdge = [hull.concat([hull[0]])];

  // Parking pressure flag per cell: centre inside a model quarter, within 300 m of a pedestrian zone or within 100 m of a
  // major road (distToLines of no lines is Infinity, so without traffic data only the first two count).
  const nearPed = (p, q) => boxDist(p, boxOf(q[0])) <= PRESSURE_BUFFER_M && distToPoly(p, q) <= PRESSURE_BUFFER_M;
  const pressured = cells.map((c) => quarter.some((q) => inPoly(c.xy, q)) || ped.some((q) => nearPed(c.xy, q))
    || distToLines(c.xy, major) <= MAJOR_ROAD_BUFFER_M);
  const info = cells.map((c) => ({
    bike_route_m: bike.length ? distToLines(c.xy, bike) : null,
    feeder_min: junctions.length ? nearest(c.xy, junctions) / 1000 : null, // proxy: straight-line km to the nearest junction (affine in drive time)
    truck_route_m: trucks.length ? distToLines(c.xy, trucks) : null, // straight-line proxy of the drive distance
    // Residents within 50 m, from the hex's own density: people / area × π·50².
    neighbours_50m: c.people !== null && c.area > 0 ? (c.people / c.area) * Math.PI * 50 * 50 : null,
    rent_m2: rentAt(c.xy),
    // no room: centre in water, or no plot within PLOT_RADIUS_M (only when the data has plots; older data: unknown)
    space: water.some((q) => inPoly(c.xy, q)) ? false : plots.length ? nearPlot(c.xy) : null,
    allowed: blocked.some((q) => inPoly(c.xy, q)) ? false : null,
    edge: outsideShare(distToLines(c.xy, hullEdge), radius.r) > MAX_OUTSIDE,
  }));
  return { cells, proj, radius, info, pressured, hasPressureData: ped.length + quarter.length + major.length > 0 };
}

/**
 * One stand-in site per hex, in the shape scoreSites() reads: { type, geometry, properties: { id, h3, ko, m } },
 * plus centre ([lon, lat]) and edge (true: catchment runs off the data, so the hex is not scored).
 * Knock-outs from data: centre inside a nature reserve, a Natura 2000 site or the city's forest → allowed false
 * (lib/nature.js excludes(); a landscape protection area is not a knock-out); inside a water polygon, or no `plot`
 * within PLOT_RADIUS_M → space false (a plot nearby → true); no demand within reach → reach false. The rest is unknown for an area (null, "to verify").
 * placed: hubs the user set on the map ([lon, lat], in the order set). Demand within r* of one counts as reached and
 * no longer counts for the hexes around it, so the map shows where one more hub adds the most (IML Herne 2022 p. 20: a
 * second search area once the first is set); each hub gets `added`: the parcels/day within its r* that no earlier
 * placed hub reaches. coverage: parcels/day the placed hubs reach together, of all parcels/day in the data.
 * reach: the radius calibration points (calibrateRadius). base: hexBase() of the same demand, context and reach, when
 * the caller keeps it between calls.
 * @param {[number, number][]} [placed]
 */
export function hexSites(demand, context, reach, placed = [], base = hexBase(demand, context, reach)) {
  const { cells, proj, radius, info, pressured, hasPressureData } = base;
  if (!cells.length) return { features: [], cells, radius, placed: [], coverage: { covered: 0, total: 0 } };
  const r2 = radius.r * radius.r;

  const hubs = placed.map((ll) => proj(ll));
  const near = (c, h) => (c.xy[0] - h[0]) ** 2 + (c.xy[1] - h[1]) ** 2 <= r2;
  const open = cells.map((c) => !hubs.some((h) => near(c, h)));
  const placedStats = hubs.map((h, i) => {
    const mine = cells.filter((c) => near(c, h) && !hubs.slice(0, i).some((e) => near(c, e)));
    return { added: mine.reduce((a, c) => a + c.pd, 0), people: mine.reduce((a, c) => a + (c.people ?? 0), 0) };
  });
  const coverage = { covered: cells.reduce((a, c, j) => a + (open[j] ? 0 : c.pd), 0), total: cells.reduce((a, c) => a + c.pd, 0) };

  const features = cells.map((c, i) => {
    let d = 0, dAll = 0, dp = 0, sx = 0, sy = 0;
    for (let j = 0; j < cells.length; j++) {
      const o = cells[j], dx = o.xy[0] - c.xy[0], dy = o.xy[1] - c.xy[1];
      if (dx * dx + dy * dy > r2) continue;
      dAll += o.pd;
      if (!open[j]) continue;
      d += o.pd; sx += o.pd * o.xy[0]; sy += o.pd * o.xy[1];
      if (pressured[j]) dp += o.pd;
    }
    const stem = d > 0 ? Math.hypot(sx / d - c.xy[0], sy / d - c.xy[1]) / 1000 : null;
    const s = info[i];
    const m = {
      demand_2km: d,
      pressure: hasPressureData && d > 0 ? dp / d : null,
      stem_km: stem,
      barriers: null,
      bike_route_m: s.bike_route_m,
      feeder_min: s.feeder_min,
      feeder_sensitive_m: null,
      truck_route_m: s.truck_route_m,
      manoeuvre: null, rent_m2: s.rent_m2, conv_eur: null, units: null, funding: null,
      available: null,
      neighbours_50m: s.neighbours_50m,
      planning: null, synergy: null,
    };
    const ko = {
      space: s.space,
      feeder: null, building: null, power: null,
      reach: dAll > 0, // all demand: a hex whose parcels are already served is weak, not knocked out
      allowed: s.allowed,
    };
    return { type: 'Feature', geometry: c.feature.geometry, properties: { id: c.id, h3: c.id, ko, m, centre: c.ll, edge: s.edge } };
  });
  return { features, cells, radius, placed: placedStats, coverage };
}

/** Quintile breaks of the scores (4 cut points for 5 classes), from the data itself. */
export function quantileBreaks(scores, k = CLASSES) {
  const v = scores.filter(isNum).sort((a, b) => a - b);
  if (v.length < k) return null;
  return Array.from({ length: k - 1 }, (_, i) => v[Math.floor(((i + 1) / k) * (v.length - 1))]);
}
export const classOf = (score, breaks) => (!isNum(score) || !breaks ? -1 : breaks.filter((b) => score >= b).length);

/**
 * Score the hexes inside the data with scoreSites() under the given weights. Edge hexes (hexSites) are left out, so
 * they neither get a colour nor stretch the min-max range of the others.
 * Returns { results: Map(h3 → scoreSites item + cls + pct + v), breaks, range, drivers, fc, pts }:
 *   v    0..1, the score's position between the lowest and the highest hex: the map colour (continuous, not classed)
 *   cls  fifth of the scores (0..4) for drivers() and resolutionCheck(); −1 = knocked out
 *   fc   hex polygons { h3, score, v, cls } for the hexagon view; pts hex centres { h3, v } for the heat map view
 */
export function scoreHexes(features, weights) {
  const inData = features.filter((f) => !f.properties.edge);
  const scored = scoreSites(inData, weights);
  const breaks = quantileBreaks(scored.map((r) => r.score));
  const sorted = scored.map((r) => r.score).filter(isNum).sort((a, b) => a - b);
  const lo = sorted.length ? sorted[0] : null, hi = sorted.length ? sorted[sorted.length - 1] : null;
  const vOf = (s) => (!isNum(s) ? null : hi > lo ? (s - lo) / (hi - lo) : 0.5);
  const below = (s) => { let a = 0, b = sorted.length; while (a < b) { const mid = (a + b) >> 1; if (sorted[mid] < s) a = mid + 1; else b = mid; } return a; };
  const results = new Map();
  for (const r of scored) {
    results.set(r.id, { ...r, cls: classOf(r.score, breaks), pct: isNum(r.score) && sorted.length ? below(r.score) / sorted.length : null, v: vOf(r.score) });
  }
  const round = (x, k) => (isNum(x) ? Math.round(x * k) / k : null);
  const fc = {
    type: 'FeatureCollection',
    features: inData.map((f) => {
      const r = results.get(f.properties.id);
      return { type: 'Feature', geometry: f.geometry, properties: { h3: f.properties.id, score: round(r.score, 10), v: round(r.v, 1000), cls: r.cls } };
    }),
  };
  const pts = {
    type: 'FeatureCollection',
    features: inData.filter((f) => isNum(results.get(f.properties.id).v)).map((f) => (
      { type: 'Feature', geometry: { type: 'Point', coordinates: f.properties.centre }, properties: { h3: f.properties.id, v: round(results.get(f.properties.id).v, 1000) } }
    )),
  };
  return { results, breaks, range: [lo, hi], drivers: drivers(results), fc, pts };
}

/**
 * Smooth surface of the hex scores for the heat map view. The colour is a Gaussian-weighted average of the hex values v
 * (Nadaraya-Watson), so it is the local score and never the kernel's fall-off: a summed density (MapLibre's heatmap layer)
 * would fade through the low end of the ramp at the edge of the data and paint a red rim there. The edge fades through
 * transparency instead: a = the kernel support at the pixel against a full field of hexes, eased from 0.25 to 0.6.
 * σ = 2/3 of the hex spacing (cut off at 3σ); pixels of spacing / 8 on a Web Mercator grid, so the image lines up with the
 * map; at most maxSide pixels a side.
 * points: [{ ll: [lon, lat], v }]. holes: outer rings [[lon, lat], …] of knocked-out hexes; a = 0 inside them, because
 * the kernels of their neighbours would otherwise paint a score over a nature reserve, forest or water.
 * Returns { width, height, v: Float32Array, a: Float32Array, corners } with corners in
 * the order of a MapLibre image source: [[west, north], [east, north], [east, south], [west, south]].
 */
export function scoreSurface(points, spacing, holes = [], maxSide = 1024) {
  const pts = points.filter((p) => p && p.ll && isNum(p.v));
  if (!pts.length || !(spacing > 0)) return { width: 0, height: 0, v: new Float32Array(0), a: new Float32Array(0), corners: null };
  const sigma = (2 / 3) * spacing, cut = 3 * sigma;
  const lat0 = pts.reduce((a, p) => a + p.ll[1], 0) / pts.length;
  const proj = projector(lat0);
  const xy = pts.map((p) => proj(p.ll));
  // buckets of side `cut`, so a pixel only visits the 3 × 3 buckets around it
  const key = (x, y) => `${Math.floor(x / cut)},${Math.floor(y / cut)}`;
  const buckets = new Map();
  xy.forEach((q, i) => { const k = key(q[0], q[1]); if (!buckets.has(k)) buckets.set(k, []); buckets.get(k).push(i); });
  // extent: the hex centres plus the cut-off, in degrees
  const ky = (R_EARTH * Math.PI) / 180, kx = ky * Math.cos((lat0 * Math.PI) / 180);
  const west = Math.min(...pts.map((p) => p.ll[0])) - cut / kx, east = Math.max(...pts.map((p) => p.ll[0])) + cut / kx;
  const south = Math.min(...pts.map((p) => p.ll[1])) - cut / ky, north = Math.max(...pts.map((p) => p.ll[1])) + cut / ky;
  const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const unmerc = (y) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90;
  const px = Math.max(spacing / 8, Math.max((east - west) * kx, (north - south) * ky) / maxSide);
  const width = Math.max(1, Math.ceil(((east - west) * kx) / px)), height = Math.max(1, Math.ceil(((north - south) * ky) / px));
  const yN = merc(north), yS = merc(south);
  // a full field of hexes (centres on a triangular lattice) sums to ≈ 2πσ² / (√3/2 · spacing²) kernels
  const full = (2 * Math.PI * sigma * sigma) / ((Math.sqrt(3) / 2) * spacing * spacing);
  const v = new Float32Array(width * height), a = new Float32Array(width * height);
  const inv2s2 = 1 / (2 * sigma * sigma), cut2 = cut * cut;
  for (let j = 0; j < height; j++) {
    const lat = unmerc(yN - ((j + 0.5) / height) * (yN - yS));
    for (let i = 0; i < width; i++) {
      const [x, y] = proj([west + ((i + 0.5) / width) * (east - west), lat]);
      const bx = Math.floor(x / cut), by = Math.floor(y / cut);
      let sk = 0, skv = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const n of buckets.get(`${bx + dx},${by + dy}`) || []) {
          const ex = xy[n][0] - x, ey = xy[n][1] - y, d2 = ex * ex + ey * ey;
          if (d2 > cut2) continue;
          const k = Math.exp(-d2 * inv2s2);
          sk += k; skv += k * pts[n].v;
        }
      }
      const at = j * width + i;
      v[at] = sk > 0 ? skv / sk : NaN;
      const t = Math.min(1, Math.max(0, (sk / full - 0.25) / 0.35));
      a[at] = t * t * (3 - 2 * t); // smoothstep
    }
  }
  // cut the knocked-out hexes out: only the pixels of each hole's bounding box are tested, at the same pixel centres
  for (const ring of holes) {
    const lons = ring.map((p) => p[0]), lats = ring.map((p) => p[1]);
    const col = (lon) => Math.floor(((lon - west) / (east - west)) * width), row = (lat) => Math.floor(((yN - merc(lat)) / (yN - yS)) * height);
    for (let j = Math.max(0, row(Math.max(...lats))); j <= Math.min(height - 1, row(Math.min(...lats))); j++) {
      const lat = unmerc(yN - ((j + 0.5) / height) * (yN - yS));
      for (let i = Math.max(0, col(Math.min(...lons))); i <= Math.min(width - 1, col(Math.max(...lons))); i++) {
        if (inRing([west + ((i + 0.5) / width) * (east - west), lat], ring)) a[j * width + i] = 0;
      }
    }
  }
  return { width, height, v, a, corners: [[west, north], [east, north], [east, south], [west, south]] };
}

/**
 * What separates the top class from the bottom class: mean points per criterion in the top quintile minus the bottom
 * quintile, largest first. This is the map's own answer to "why are the green areas green?".
 */
export function drivers(results, n = 3) {
  const top = [...results.values()].filter((r) => r.cls === CLASSES - 1);
  const bottom = [...results.values()].filter((r) => r.cls === 0);
  if (!top.length || !bottom.length) return [];
  const mean = (rs, key) => rs.reduce((a, r) => a + (r.contributions.find((c) => c.key === key) || { points: 0 }).points, 0) / rs.length;
  // Criteria unknown for every hex score the same neutral points in both classes, so their difference is 0.
  return top[0].contributions
    .map((c) => ({ key: c.key, diff: mean(top, c.key) - mean(bottom, c.key) }))
    .filter((d) => Math.abs(d.diff) >= 0.05)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff))
    .slice(0, n);
}

/** Parent of an H3 cell id at a coarser resolution, by bit layout (resolution in bits 52–55, digit d in bits 3·(15−d)). */
export function h3Parent(id, res) {
  let x = BigInt('0x' + id);
  const r = Number((x >> 52n) & 0xfn);
  if (res >= r) return id;
  for (let d = res + 1; d <= r; d++) x |= 7n << BigInt(3 * (15 - d));
  x = (x & ~(0xfn << 52n)) | (BigInt(res) << 52n);
  return x.toString(16);
}

const median = (v) => {
  const s = v.filter(isNum).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** A hex must average at least this many census cells, else it maps the noise of single 100 m cells. */
export const MIN_CENSUS_CELLS = 2;
/** A coarser grid is rejected when it would merge hexes of different colour classes in at least this share of cells. */
export const MAX_MIXED_SHARE = 0.25;

/**
 * Geometry of the hex grid, independent of the weights (compute once): median hex area, centre spacing,
 * adjacent pairs (centres within 1.5 × the median nearest-centre distance) and the res-8 parent of every hex.
 */
export function hexGrid(cells) {
  if (cells.length < 2) return null;
  const dist = (a, b) => Math.hypot(a.xy[0] - b.xy[0], a.xy[1] - b.xy[1]);
  // Square buckets of side s: every cell within s of c sits in the 3 × 3 buckets around c's own, so the search stays
  // local instead of comparing all pairs (thousands of hexes).
  const bucketed = (s) => {
    const at = (c) => [Math.floor(c.xy[0] / s), Math.floor(c.xy[1] / s)], b = new Map();
    cells.forEach((c, i) => { const k = at(c).join(); if (!b.has(k)) b.set(k, []); b.get(k).push(i); });
    return (c) => { const [x, y] = at(c), out = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(b.get(`${x + i},${y + j}`) ?? [])); return out; };
  };
  const s = 2 * Math.sqrt(median(cells.map((c) => c.area))); // > 1.5 × the spacing of a hex grid (≈ 1.07 √area)
  const around = bucketed(s);
  const nnOf = cells.map((c, i) => {
    const d = Math.min(...around(c).filter((j) => j !== i).map((j) => dist(c, cells[j])));
    return d <= s ? d : cells.reduce((m, o) => (o === c ? m : Math.min(m, dist(c, o))), Infinity); // isolated: search all
  });
  const nn = median(nnOf);
  const near = bucketed(Math.max(s, 1.5 * nn));
  const pairs = [];
  cells.forEach((c, i) => { for (const j of near(c)) if (j > i && dist(c, cells[j]) <= 1.5 * nn) pairs.push([c.id, cells[j].id]); });
  const parents = new Map();
  for (const c of cells) {
    const k = h3Parent(c.id, H3_RES - 1);
    if (!parents.has(k)) parents.set(k, []);
    parents.get(k).push(c.id);
  }
  return { area: median(cells.map((c) => c.area)), nn, pairs, parents: [...parents.values()] };
}

/**
 * Is the hex size right for this score surface? Three measurements from the data:
 *  finer:   census cells behind one hex (hex area ÷ 100 m Zensus cell). One level finer holds 7× fewer.
 *  same:    median score step between adjacent hexes, against the width of one colour class.
 *  coarser: the 7 hexes of each res-8 parent, merged: share of parents whose children span two or more colour
 *           classes, and their median score spread. A high share means a coarser grid would blur the pattern.
 * Verdict: a level fits when one level finer drops below MIN_CENSUS_CELLS and one level coarser mixes classes in at
 * least MAX_MIXED_SHARE of cells. too_fine: the level in use is itself below MIN_CENSUS_CELLS (level 10 is, by choice).
 */
export function resolutionCheck(grid, results, breaks) {
  if (!grid || !breaks) return null;
  const ok = (id) => { const r = results.get(id); return r && isNum(r.score) ? r : null; };
  const steps = [];
  let changed = 0;
  for (const [a, b] of grid.pairs) {
    const ra = ok(a), rb = ok(b);
    if (!ra || !rb) continue;
    steps.push(Math.abs(ra.score - rb.score));
    if (ra.cls !== rb.cls) changed++;
  }
  const groups = grid.parents.map((ids) => ids.map(ok).filter(Boolean)).filter((g) => g.length >= 2);
  const mixed = groups.filter((g) => new Set(g.map((r) => r.cls)).size >= 2).length;
  const spread = groups.map((g) => Math.max(...g.map((r) => r.score)) - Math.min(...g.map((r) => r.score)));
  const cellsPerHex = grid.area / ZENSUS_CELL_M2;
  const coarserMixed = groups.length ? mixed / groups.length : null;
  return {
    res: H3_RES,
    area_m2: grid.area,
    across_m: grid.nn, // centre-to-centre distance = width across flats
    census_cells: cellsPerHex,
    finer_census_cells: cellsPerHex / H3_APERTURE,
    neighbour_step: median(steps),
    neighbour_changed: steps.length ? changed / steps.length : null,
    coarser_area_m2: grid.area * H3_APERTURE,
    coarser_mixed: coarserMixed,
    coarser_spread: median(spread),
    class_width: median(breaks.slice(1).map((b, i) => b - breaks[i])),
    too_fine: cellsPerHex < MIN_CENSUS_CELLS,
    finer_too_fine: cellsPerHex / H3_APERTURE < MIN_CENSUS_CELLS,
    coarser_blurs: coarserMixed !== null && coarserMixed >= MAX_MIXED_SHARE,
  };
}

/**
 * The n best hexes as hub locations (user's choice, 5 Dec 2026: the ranking lists hexes, not a fixed candidate list).
 * Highest score first (scoreHexes() results, i.e. lib/scoring.js over all hexes), each at least `spacing` metres from
 * every better pick, so the list names n separate areas rather than n neighbouring hexes; hexes that fail a knock-out or
 * have no score are skipped. features: hexSites() stand-in sites. Returns [{ id, result, feature, xy }] best first.
 * keep: optional test a hex's stand-in site must pass to be listed (plan.ts: a new hub there keeps a cargo bike busy,
 * from lib/model.js); when fewer than n hexes pass, fewer are returned, so the list can end.
 * @param {number} [n]
 * @param {null | ((site: any) => boolean)} [keep]
 */
export function pickHexes(results, features, spacing, n = 5, keep = null) {
  if (!features.length) return [];
  const proj = projector(features[0].properties.centre[1]);
  const byId = new Map(features.map((f) => [f.properties.id, f]));
  const ranked = [...results.values()].filter((r) => isNum(r.score) && r.ko !== 'fail').sort((a, b) => b.score - a.score);
  const picks = [];
  for (const r of ranked) {
    if (picks.length === n) break;
    const f = byId.get(r.id);
    if (keep && !keep(f)) continue;
    const xy = proj(f.properties.centre);
    if (picks.every((p) => Math.hypot(p.xy[0] - xy[0], p.xy[1] - xy[1]) >= spacing)) picks.push({ id: r.id, result: r, feature: f, xy });
  }
  return picks;
}

/** Name of the nearest named `streets` line in context.geojson within maxM metres of ll ([lon, lat]), else null.
 *  Names in `skip` do not count, so a list can give each area its own name.
 * @param {number} [maxM]
 * @param {Set<string> | null} [skip]
 */
export function streetNear(context, ll, maxM = 400, skip = null) {
  const proj = projector(ll[1]), p = proj(ll);
  let best = null, d = maxM;
  for (const f of (context && context.features) || []) {
    const pr = f.properties || {}, g = f.geometry;
    if (pr.layer !== 'streets' || !pr.name || !g || (skip && skip.has(pr.name))) continue;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    const dd = distToLines(p, lines.map((l) => l.map(proj)));
    if (dd < d) { d = dd; best = pr.name; }
  }
  return best;
}

/**
 * The plots (context `plot`) within maxM metres of ll ([lon, lat]), nearest first, for the entry's "room nearby" list:
 * [{ id, land, name, area_m2, access, dist }] with dist in metres (0 = ll lies on the plot).
 */
export function plotsNear(context, ll, maxM = PLOT_RADIUS_M) {
  const proj = projector(ll[1]), p = proj(ll), out = [];
  for (const f of (context && context.features) || []) {
    const pr = f.properties || {};
    if (pr.layer !== 'plot' || !f.geometry) continue;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
    const dist = Math.min(...polys.map((poly) => distToPoly(p, poly.map((r) => r.map(proj)))));
    if (dist <= maxM) out.push({ id: pr.id, land: pr.land, name: pr.name ?? null, area_m2: pr.area_m2, access: pr.access ?? null, dist });
  }
  return out.sort((a, b) => a.dist - b.dist);
}
