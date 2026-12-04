// web/src/lib/suitability.js
// Location suitability per H3 hex: the heat map behind "why a hub belongs here". Tested in web/tests/suitability.test.mjs.
// Pure functions, no DOM. Inputs are contract files only (docs/02_data_contract.md): demand.geojson, context.geojson,
// sites.geojson. The ranking itself is lib/scoring.js scoreSites(), used unchanged: every hex is scored as a stand-in
// site. Spec: docs/03_scoring.md, section "Location heat map".
//
// What a hex can know and a plot cannot (and the reverse):
//   computed here from contract data, straight-line instead of network distance:
//     demand_2km, pressure, stem_km, bike_route_m, feeder_min (proxy), depot_km, neighbours_50m
//   plot-specific, unknown for an area, so null = neutral (half points) in scoreSites():
//     barriers, feeder_sensitive_m, manoeuvre, rent_m2, conv_eur, units, funding, available, planning, synergy
// Min-max normalisation is invariant to any increasing affine transform, so a straight-line proxy that is a
// + b × (network value) ranks hexes exactly as the network value would. That is the assumption behind the proxies.
import { scoreSites } from './scoring.js';
import { excludes } from './nature.js';

/** Bike radius of the catchment the site metric demand_2km uses (docs/02_data_contract.md, IML tour radius). */
export const NETWORK_RADIUS_M = 2000;
/** Buffer around pedestrian zones that counts as parking pressure (pipeline/config.py PRESSURE_BUFFER_M). */
export const PRESSURE_BUFFER_M = 300;
/** Zensus 2022 publishes residents on a 100 m × 100 m grid (Destatis), the finest input behind demand. */
export const ZENSUS_CELL_M2 = 100 * 100;
/** H3 is an aperture-7 grid: each coarser level is 7× the area, each finer level 1/7 (h3geo.org, "Indexing"). */
export const H3_APERTURE = 7;
/** Contract hex resolution (docs/02_data_contract.md, demand.geojson). */
export const H3_RES = 9;
/** Number of colour classes on the map (quintiles of the hex scores). */
export const CLASSES = 5;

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

/** Context geometry projected once: polygons as rings, lines as point lists. */
function shapes(context, proj, layers) {
  const polys = [], lines = [], points = [];
  for (const f of (context && context.features) || []) {
    if (!layers.includes(f.properties && f.properties.layer) || !f.geometry) continue;
    const g = f.geometry;
    if (g.type === 'Polygon') polys.push(g.coordinates.map((r) => r.map(proj)));
    else if (g.type === 'MultiPolygon') g.coordinates.forEach((p) => polys.push(p.map((r) => r.map(proj))));
    else if (g.type === 'LineString') lines.push(g.coordinates.map(proj));
    else if (g.type === 'MultiLineString') g.coordinates.forEach((l) => lines.push(l.map(proj)));
    else if (g.type === 'Point') points.push(proj(g.coordinates));
  }
  return { polys, lines, points };
}
const inPoly = (p, poly) => inRing(p, poly[0]) && !poly.slice(1).some((h) => inRing(p, h));
const distToLines = (p, lines) => {
  let d = Infinity;
  for (const l of lines) for (let i = 1; i < l.length; i++) d = Math.min(d, segDist(p, l[i - 1], l[i]));
  return d;
};
const distToPoly = (p, poly) => (inPoly(p, poly) ? 0 : distToLines(p, poly));
/** Polygons with their bounding box, so a point test can skip the far ones (real reserves have many vertices). */
const boxed = (polys) => polys.map((q) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of q[0]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { q, x0, y0, x1, y1 };
});
const inBoxed = (p, list) => list.some((b) => p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1 && inPoly(p, b.q));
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
    return { id: String(p.h3), xy, ll, area: ringArea(pr), pd: isNum(p.pd_total) ? p.pd_total : 0, people: isNum(p.people) ? p.people : null, feature: f };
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
 * Calibrate the straight-line radius that reproduces the pipeline's 2 km bike-network demand at the candidate sites:
 * r* = argmin Σ_sites (ln(straight-line demand within r) − ln(demand_2km))², r from 1.0 to 3.0 km in 50 m steps.
 * Bike networks detour, so with real data r* < 2 km; the gap is the network's circuity (2 km / r*).
 * Fewer than 3 usable sites: no calibration, r = 2 km.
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

/**
 * One stand-in site per hex, in the shape scoreSites() reads: { type, geometry, properties: { id, h3, ko, m } }.
 * Knock-outs from data: centre inside a nature reserve, a Natura 2000 site or the city's forest → allowed false
 * (lib/nature.js excludes(); a landscape protection area is not a knock-out); inside a water polygon → space false;
 * no demand within reach → reach false. The rest is unknown for an area (null, "to verify").
 */
export function hexSites(demand, context, sites) {
  const { cells, proj } = hexCells(demand);
  if (!cells.length) return { features: [], cells, radius: { r: NETWORK_RADIUS_M, n: 0, calibrated: false, err: null } };
  const radius = calibrateRadius(cells, sites, proj);
  const r2 = radius.r * radius.r;

  const ped = shapes(context, proj, ['pedestrian_zone']).polys;
  const quarter = shapes(context, proj, ['model_quarter']).polys;
  const blocked = boxed(shapes({ features: ((context && context.features) || []).filter((f) => excludes(f.properties)) },
    proj, ['protected', 'forest']).polys);
  const water = shapes(context, proj, ['water']).polys;
  const bike = shapes(context, proj, ['bike_main_route']).lines;
  const junctions = shapes(context, proj, ['junction']).points;
  const depots = shapes(context, proj, ['depot', 'multihub']).points;
  const depotPts = depots.length ? depots : junctions; // contract fallback: motorway junction

  // Parking pressure flag per cell: centre inside a model quarter or within 300 m of a pedestrian zone.
  const pressured = cells.map((c) => quarter.some((q) => inPoly(c.xy, q)) || ped.some((q) => distToPoly(c.xy, q) <= PRESSURE_BUFFER_M));
  const hasPressureData = ped.length + quarter.length > 0;

  const features = cells.map((c) => {
    let d = 0, dp = 0, sx = 0, sy = 0;
    for (let j = 0; j < cells.length; j++) {
      const o = cells[j], dx = o.xy[0] - c.xy[0], dy = o.xy[1] - c.xy[1];
      if (dx * dx + dy * dy > r2) continue;
      d += o.pd; sx += o.pd * o.xy[0]; sy += o.pd * o.xy[1];
      if (pressured[j]) dp += o.pd;
    }
    const stem = d > 0 ? Math.hypot(sx / d - c.xy[0], sy / d - c.xy[1]) / 1000 : null;
    const km = (pts) => (pts.length ? nearest(c.xy, pts) / 1000 : null);
    const m = {
      demand_2km: d,
      pressure: hasPressureData && d > 0 ? dp / d : null,
      stem_km: stem,
      barriers: null,
      bike_route_m: bike.length ? distToLines(c.xy, bike) : null,
      feeder_min: km(junctions), // proxy: straight-line km to the nearest junction (affine in drive time)
      feeder_sensitive_m: null,
      depot_km: km(depotPts),
      manoeuvre: null, rent_m2: null, conv_eur: null, units: null, funding: null,
      available: null,
      // Residents within 50 m, from the hex's own density: people / area × π·50².
      neighbours_50m: c.people !== null && c.area > 0 ? (c.people / c.area) * Math.PI * 50 * 50 : null,
      planning: null, synergy: null,
    };
    const ko = {
      space: water.some((q) => inPoly(c.xy, q)) ? false : null,
      feeder: null, building: null, power: null,
      reach: d > 0 ? true : false,
      allowed: inBoxed(c.xy, blocked) ? false : null,
    };
    return { type: 'Feature', geometry: c.feature.geometry, properties: { id: c.id, h3: c.id, ko, m } };
  });
  return { features, cells, radius };
}

/** Quintile breaks of the scores (4 cut points for 5 classes), from the data itself. */
export function quantileBreaks(scores, k = CLASSES) {
  const v = scores.filter(isNum).sort((a, b) => a - b);
  if (v.length < k) return null;
  return Array.from({ length: k - 1 }, (_, i) => v[Math.floor(((i + 1) / k) * (v.length - 1))]);
}
export const classOf = (score, breaks) => (!isNum(score) || !breaks ? -1 : breaks.filter((b) => score >= b).length);

/**
 * Score every hex with scoreSites() under the given weights and class it by quintile.
 * Returns { results: Map(h3 → scoreSites item + cls + pct), breaks, drivers, fc } where fc is the map source:
 * the hex polygons with properties { h3, score, cls } (cls −1 = knocked out).
 */
export function scoreHexes(features, weights) {
  const scored = scoreSites(features, weights);
  const breaks = quantileBreaks(scored.map((r) => r.score));
  const sorted = scored.map((r) => r.score).filter(isNum).sort((a, b) => a - b);
  const below = (s) => { let lo = 0, hi = sorted.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (sorted[mid] < s) lo = mid + 1; else hi = mid; } return lo; };
  const results = new Map();
  for (const r of scored) {
    results.set(r.id, { ...r, cls: classOf(r.score, breaks), pct: isNum(r.score) && sorted.length ? below(r.score) / sorted.length : null });
  }
  const fc = {
    type: 'FeatureCollection',
    features: features.map((f) => {
      const r = results.get(f.properties.id);
      return { type: 'Feature', geometry: f.geometry, properties: { h3: f.properties.id, score: r && isNum(r.score) ? Math.round(r.score * 10) / 10 : null, cls: r ? r.cls : -1 } };
    }),
  };
  return { results, breaks, drivers: drivers(results), fc };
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
  const nnOf = cells.map((c) => cells.reduce((d, o) => (o === c ? d : Math.min(d, Math.hypot(o.xy[0] - c.xy[0], o.xy[1] - c.xy[1]))), Infinity));
  const nn = median(nnOf);
  const pairs = [];
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
    if (Math.hypot(cells[i].xy[0] - cells[j].xy[0], cells[i].xy[1] - cells[j].xy[1]) <= 1.5 * nn) pairs.push([cells[i].id, cells[j].id]);
  }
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
 * Verdict: keep res 9 when one level finer drops below MIN_CENSUS_CELLS and one level coarser mixes classes in at
 * least MAX_MIXED_SHARE of cells.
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
    finer_too_fine: cellsPerHex / H3_APERTURE < MIN_CENSUS_CELLS,
    coarser_blurs: coarserMixed !== null && coarserMixed >= MAX_MIXED_SHARE,
  };
}
