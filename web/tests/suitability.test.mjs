// node --test "web/tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROFILES, scoreSites } from '../src/lib/scoring.js';
import { EVIDENCE, PARTICIPATION, run, siteScenario } from '../src/lib/model.js';
import {
  CLASSES, H3_RES, MAJOR_ROAD_BUFFER_M, MAJOR_ROAD_KFZ, MAX_OUTSIDE, calibrateRadius, classOf, convexHull, drivers, h3Parent, hexBase, hexCells, hexGrid, hexSites,
  outsideShare, projector, PLOT_RADIUS_M, pickHexes, plotsNear, quantileBreaks, resolutionCheck, scoreHexes, scoreSurface, streetNear,
} from '../src/lib/suitability.js';

const data = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url)));
const demand = data('demand.geojson'), context = data('context.geojson');
// meta.json reach_sample in the shape calibrateRadius() reads, as plan.ts useSuitability() passes it
const reach = (data('meta.json').reach_sample ?? []).map((s) => ({ geometry: { coordinates: s.coordinates }, properties: { m: { demand_2km: s.demand_2km } } }));

test('h3Parent: ids map to parents one level up, of at most 7 children that sit together', () => {
  assert.equal(h3Parent('891f1211547ffff', 8), '881f121155fffff');
  assert.equal(h3Parent('891f1211547ffff', 9), '891f1211547ffff');
  const { cells } = hexCells(demand);
  const groups = new Map();
  for (const c of cells) { const k = h3Parent(c.id, H3_RES - 1); groups.set(k, [...(groups.get(k) ?? []), c]); }
  for (const g of groups.values()) {
    assert.ok(g.length <= 7);
    for (const a of g) for (const b of g) assert.ok(Math.hypot(a.xy[0] - b.xy[0], a.xy[1] - b.xy[1]) < 1000, 'children within one parent cell');
  }
});

test('hexCells: one cell per demand hex, area and spacing of an H3 res-10 grid', () => {
  const { cells } = hexCells(demand);
  assert.equal(cells.length, demand.features.length);
  const grid = hexGrid(cells);
  // H3 res 10: ~0.013–0.016 km² and ~120 m between centres at this latitude (res 9 is 7× the area).
  assert.equal(H3_RES, 10);
  assert.ok(grid.area > 11000 && grid.area < 17000, `area ${grid.area}`);
  assert.ok(grid.nn > 100 && grid.nn < 140, `spacing ${grid.nn}`);
});

test('calibrateRadius: recovers the radius the sites were summed with', () => {
  const { cells, proj } = hexCells(demand);
  // Stand-in sites whose demand_2km is the straight-line 2 km sum; the reach sample sums a bike-network
  // catchment, which reaches less far, so their straight-line equivalent is smaller.
  const within = (c, r) => cells.reduce((s, o) => s + (Math.hypot(o.xy[0] - c.xy[0], o.xy[1] - c.xy[1]) <= r ? o.pd : 0), 0);
  const stand = [...cells].sort((a, b) => b.pd - a.pd).slice(0, 5)
    .map((c) => ({ geometry: { coordinates: c.ll }, properties: { m: { demand_2km: within(c, 2000) } } }));
  const r = calibrateRadius(cells, stand, proj);
  assert.equal(r.calibrated, true);
  assert.equal(r.r, 2000);
  assert.ok(r.err < 0.01);
  assert.ok(calibrateRadius(cells, reach, proj).r <= 2000, 'network catchments reach no further than the straight radius');
  assert.equal(calibrateRadius(cells, stand.slice(0, 2), proj).calibrated, false, 'needs ≥ 3 sites');
});

test('hexSites: stand-in sites with contract metric keys; plot-specific criteria stay null (neutral)', () => {
  const { features } = hexSites(demand, context, reach);
  assert.equal(features.length, demand.features.length);
  for (const f of features) {
    assert.ok(f.properties.m.demand_2km > 0);
    for (const k of ['conv_eur', 'units', 'available', 'planning', 'synergy', 'manoeuvre', 'funding', 'barriers', 'feeder_sensitive_m']) {
      assert.equal(f.properties.m[k], null, k);
    }
    const p = f.properties.m.pressure;
    assert.ok(p === null || (p >= 0 && p <= 1));
    // the city's truck routes are in the data, so every hex gets a distance to them
    assert.ok(f.properties.m.truck_route_m >= 0, 'truck_route_m');
    assert.equal(f.properties.m.depot_km, undefined, 'depot_km is not scored, so not computed');
  }
});

test('rent_m2: a hex takes the rent of the IHK zone its centre lies in; no zone or no figure is null (neutral)', () => {
  const { cells } = hexCells(demand);
  const a = cells[0], d = 0.001;
  const zone = (rent, dx) => ({ type: 'Feature', properties: { layer: 'rent_zone', id: 'z', rent_m2: rent },
    geometry: { type: 'Polygon', coordinates: [[[a.ll[0] + dx - d, a.ll[1] - d], [a.ll[0] + dx + d, a.ll[1] - d], [a.ll[0] + dx + d, a.ll[1] + d], [a.ll[0] + dx - d, a.ll[1] + d], [a.ll[0] + dx - d, a.ll[1] - d]]] } });
  const rent = (...features) => hexBase(demand, { type: 'FeatureCollection', features }, reach).info[0].rent_m2;
  assert.equal(rent(zone(8.5, 0)), 8.5, 'inside');
  assert.equal(rent(zone(8.5, 0.01)), null, 'outside every zone');
  assert.equal(rent(zone(null, 0)), null, 'a zone without IHK figures');
  // the real data: the zones cover the city, so the centre's hexes have a rent and the dearest is the Innenstadt
  const { features } = hexSites(demand, context, reach);
  const rents = features.map((f) => f.properties.m.rent_m2).filter((v) => v !== null);
  assert.ok(rents.length > features.length / 3, 'most hexes have a rent');
  assert.equal(Math.max(...rents), 12.75);
});

test('scoreHexes: same result as scoreSites over the hexes inside the data, quintiles, knocked-out hexes unclassed', () => {
  const { features } = hexSites(demand, context, reach);
  const s = scoreHexes(features, PROFILES.bal);
  const inData = features.filter((f) => !f.properties.edge);
  const ref = scoreSites(inData, PROFILES.bal);
  for (const r of ref) assert.equal(s.results.get(r.id).score, r.score);
  assert.equal(s.breaks.length, CLASSES - 1);
  const counts = Array(CLASSES).fill(0);
  for (const r of s.results.values()) {
    if (r.ko === 'fail') assert.equal(r.cls, -1);
    else counts[r.cls]++;
  }
  const n = counts.reduce((a, b) => a + b, 0);
  for (const c of counts) assert.ok(Math.abs(c / n - 1 / CLASSES) < 0.05, `class share ${c / n}`);
  // edge hexes are neither drawn nor scored; the colour v runs 0..1 from the weakest to the strongest scored hex
  assert.equal(s.fc.features.length, inData.length);
  const v = s.fc.features.map((f) => f.properties.v).filter((x) => x !== null);
  assert.equal(Math.min(...v), 0);
  assert.equal(Math.max(...v), 1);
  assert.equal(s.pts.features.length, v.length, 'one heat-map point per scored hex');
});

test('outsideShare and convexHull: the share of a catchment disk beyond a straight data edge', () => {
  assert.equal(outsideShare(2000, 2000), 0);
  assert.ok(Math.abs(outsideShare(0, 2000) - 0.5) < 1e-12, 'centre on the edge: half the disk outside');
  assert.ok(outsideShare(500, 2000) > outsideShare(1000, 2000));
  const hull = convexHull([[0, 0], [2, 0], [2, 2], [0, 2], [1, 1], [1, 0]]);
  assert.deepEqual(hull.map((q) => q.join()).sort(), ['0,0', '0,2', '2,0', '2,2']);
});

test('edge hexes: no hex is scored whose catchment runs off the data by more than MAX_OUTSIDE', () => {
  const { features, cells, radius } = hexSites(demand, context, reach);
  const hull = convexHull(cells.flatMap((c) => c.corners));
  const edge = features.filter((f) => f.properties.edge);
  assert.ok(edge.length > 0 && edge.length < features.length);
  for (const f of features) {
    const c = cells.find((x) => x.id === f.properties.id);
    const ring = [...hull, hull[0]];
    let d = Infinity;
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = [ring[i - 1], ring[i]], dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((c.xy[0] - a[0]) * dx + (c.xy[1] - a[1]) * dy) / L));
      d = Math.min(d, Math.hypot(c.xy[0] - a[0] - t * dx, c.xy[1] - a[1] - t * dy));
    }
    assert.equal(f.properties.edge, outsideShare(d, radius.r) > MAX_OUTSIDE, f.properties.id);
  }
});

test('quantileBreaks and classOf', () => {
  const b = quantileBreaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(b.length, 4);
  assert.equal(classOf(1, b), 0);
  assert.equal(classOf(10, b), 4);
  assert.equal(classOf(null, b), -1);
  assert.equal(quantileBreaks([1, 2]), null);
});

test('drivers: demand separates green from red hexes under the balanced profile', () => {
  const { features } = hexSites(demand, context, reach);
  const d = drivers(scoreHexes(features, PROFILES.bal).results);
  assert.ok(d.length > 0 && d.length <= 3);
  assert.equal(d[0].key, 'demand_2km');
  assert.ok(d[0].diff > 0);
});

test('resolutionCheck: res 10 is finer than the census grid and says so; one level coarser would blur the classes', () => {
  const { features, cells } = hexSites(demand, context, reach);
  const s = scoreHexes(features, PROFILES.bal);
  const rc = resolutionCheck(hexGrid(cells), s.results, s.breaks);
  assert.ok(rc.census_cells > 1 && rc.census_cells < 2, `census cells ${rc.census_cells}`);
  assert.equal(rc.too_fine, true);
  assert.equal(rc.finer_too_fine, true);
  assert.ok(rc.neighbour_step < rc.class_width, 'adjacent hexes differ by less than one colour class');
  assert.equal(rc.coarser_blurs, true);
  assert.equal(resolutionCheck(null, s.results, s.breaks), null);
});

test('hexGrid: bucketed neighbours match a search over all pairs; hexSites with a kept hexBase matches a fresh one', () => {
  const { cells } = hexCells(demand);
  const g = hexGrid(cells);
  const dist = (a, b) => Math.hypot(a.xy[0] - b.xy[0], a.xy[1] - b.xy[1]);
  const nnOf = cells.map((c) => cells.reduce((d, o) => (o === c ? d : Math.min(d, dist(c, o))), Infinity)).sort((a, b) => a - b);
  const m = nnOf.length >> 1, nn = nnOf.length % 2 ? nnOf[m] : (nnOf[m - 1] + nnOf[m]) / 2;
  assert.equal(g.nn, nn);
  let pairs = 0;
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) if (dist(cells[i], cells[j]) <= 1.5 * nn) pairs++;
  assert.equal(g.pairs.length, pairs);
  const placed = [[7.82, 51.68], [7.8, 51.67]];
  const kept = hexSites(demand, context, reach, placed, hexBase(demand, context, reach));
  const fresh = hexSites(demand, context, reach, placed);
  assert.deepEqual(kept.features.map((f) => f.properties), fresh.features.map((f) => f.properties));
  assert.deepEqual(kept.placed, fresh.placed);
  assert.deepEqual(kept.coverage, fresh.coverage);
});

// A triangular lattice of hex centres, spacing s metres, around 7.8 E / 51.68 N, with v from a function of x (metres).
const lattice = (s, vOf) => {
  const lat0 = 51.68, ky = (6371008.8 * Math.PI) / 180, kx = ky * Math.cos((lat0 * Math.PI) / 180), pts = [];
  for (let r = -6; r <= 6; r++) for (let q = -6; q <= 6; q++) {
    const x = (q + (r % 2) / 2) * s, y = (r * s * Math.sqrt(3)) / 2;
    pts.push({ ll: [7.8 + x / kx, lat0 + y / ky], v: vOf(x) });
  }
  return pts;
};

test('scoreSurface: the colour is the local score; the edge of the data fades out instead of turning red', () => {
  const sf = scoreSurface(lattice(300, () => 0.3), 300);
  const [[w, n], , [e, so]] = sf.corners;
  assert.ok(w < 7.8 && e > 7.8 && so < 51.68 && n > 51.68, 'corners: west-north … east-south around the data');
  const mid = Math.floor(sf.height / 2) * sf.width + Math.floor(sf.width / 2);
  assert.ok(Math.abs(sf.v[mid] - 0.3) < 1e-6 && sf.a[mid] > 0.99, `inside: v ${sf.v[mid]}, a ${sf.a[mid]}`);
  // every pixel that shows at all shows 0.3: the fall-off at the edge is transparency, not lower values
  let shown = 0;
  for (let k = 0; k < sf.v.length; k++) if (sf.a[k] > 0) { shown++; assert.ok(Math.abs(sf.v[k] - 0.3) < 1e-6); }
  assert.ok(shown > 0 && shown < sf.v.length);
  assert.equal(sf.a[0], 0, 'the corner of the image lies outside the data');
});

test('scoreSurface: a west-east rise in the hexes stays a rise in the surface', () => {
  const sf = scoreSurface(lattice(300, (x) => (x + 1800) / 3600), 300);
  const row = Math.floor(sf.height / 2) * sf.width;
  const inside = [];
  for (let i = 0; i < sf.width; i++) if (sf.a[row + i] > 0.99) inside.push(sf.v[row + i]);
  assert.ok(inside.length > 10);
  for (let i = 1; i < inside.length; i++) assert.ok(inside[i] >= inside[i - 1] - 1e-9, 'monotone west to east');
  assert.equal(scoreSurface([], 300).width, 0);
});

test('scoreSurface: a knocked-out hex is cut out, though its neighbours would paint over it', () => {
  const ky = (6371008.8 * Math.PI) / 180, kx = ky * Math.cos((51.68 * Math.PI) / 180);
  const at = (dx, dy) => [7.8 + dx / kx, 51.68 + dy / ky];
  const merc = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const pixel = (sf, [lon, lat]) => {
    const [[w, n], , [e, s]] = sf.corners;
    return Math.floor(((merc(n) - merc(lat)) / (merc(n) - merc(s))) * sf.height) * sf.width + Math.floor(((lon - w) / (e - w)) * sf.width);
  };
  // the middle hex of the lattice is knocked out: no point of its own, and its cell (corners s/√3 from the centre) is a hole
  const pts = lattice(300, () => 0.5).filter((p) => p.ll[0] !== 7.8 || p.ll[1] !== 51.68);
  const R = 300 / Math.sqrt(3), ring = [0, 1, 2, 3, 4, 5, 0].map((k) => at(R * Math.cos(Math.PI / 6 + (k * Math.PI) / 3), R * Math.sin(Math.PI / 6 + (k * Math.PI) / 3)));
  const open = scoreSurface(pts, 300), cut = scoreSurface(pts, 300, [ring]);
  assert.ok(open.a[pixel(open, at(0, 0))] > 0.5, 'without the cut the neighbours paint the hex');
  for (const p of [at(0, 0), at(100, 50), at(-60, -110)]) assert.equal(cut.a[pixel(cut, p)], 0, 'inside the hex');
  for (const p of [at(300, 0), at(190, 0), at(-190, 0), at(0, 200)]) {
    const k = pixel(cut, p);
    assert.ok(cut.a[k] > 0.5 && cut.a[k] === open.a[k] && cut.v[k] === open.v[k], 'outside the hex the surface is unchanged');
  }
  // the cut is the hex, not its bounding box: hex area (√3/2)·s² over pixels of s/8 → about 55 pixels
  let masked = 0;
  for (let k = 0; k < cut.a.length; k++) if (cut.a[k] === 0 && open.a[k] > 0) masked++;
  const expected = ((Math.sqrt(3) / 2) * 300 * 300) / (300 / 8) ** 2;
  assert.ok(Math.abs(masked / expected - 1) < 0.2, `${masked} pixels cut, expected about ${expected.toFixed(0)}`);
});

test('hexSites(placed): a hub set on the map reaches the demand within r*; a second one adds only what the first misses', () => {
  const before = hexSites(demand, context, reach);
  const top = before.cells.reduce((a, b) => (b.pd > a.pd ? b : a));
  const r = before.radius.r;
  const within = (c, p) => Math.hypot(c.xy[0] - p.xy[0], c.xy[1] - p.xy[1]) <= r;
  const expected = before.cells.filter((c) => within(c, top)).reduce((a, c) => a + c.pd, 0);

  const one = hexSites(demand, context, reach, [top.ll]);
  assert.ok(Math.abs(one.placed[0].added - expected) < 1e-6);
  assert.ok(Math.abs(one.coverage.covered - expected) < 1e-6);
  assert.ok(Math.abs(one.coverage.total - before.cells.reduce((a, c) => a + c.pd, 0)) < 1e-6);
  // the hex under the hub no longer counts the parcels it now reaches
  const m = (res, id) => res.features.find((f) => f.properties.id === id).properties.m.demand_2km;
  assert.ok(m(one, top.id) < m(before, top.id));

  const twice = hexSites(demand, context, reach, [top.ll, top.ll]);
  assert.equal(twice.placed[1].added, 0);
  assert.ok(Math.abs(twice.coverage.covered - expected) < 1e-6);
});

test('pickHexes: the n best scored hexes, best first, at least the spacing apart, no knock-outs; a placed hub moves the list on', () => {
  const { features, radius } = hexSites(demand, context, reach);
  const { results } = scoreHexes(features, PROFILES.bal);
  const picks = pickHexes(results, features, radius.r, 5);
  assert.equal(picks.length, 5);
  for (let i = 1; i < picks.length; i++) assert.ok(picks[i].result.score <= picks[i - 1].result.score);
  for (const a of picks) for (const b of picks) if (a !== b) assert.ok(Math.hypot(a.xy[0] - b.xy[0], a.xy[1] - b.xy[1]) >= radius.r);
  assert.ok(picks.every((p) => p.result.ko !== 'fail'));
  const best = [...results.values()].filter((r) => r.score !== null && r.ko !== 'fail').sort((a, b) => b.score - a.score)[0];
  assert.equal(picks[0].id, best.id);
  const after = hexSites(demand, context, reach, [picks[0].feature.properties.centre]);
  assert.notEqual(pickHexes(scoreHexes(after.features, PROFILES.bal).results, after.features, radius.r, 5)[0].id, picks[0].id);
});

test('streetNear: the nearest named street within the limit, else null', () => {
  const line = (lat, name) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[7.8, lat], [7.82, lat]] }, properties: { layer: 'streets', name } });
  const ctx = { type: 'FeatureCollection', features: [line(51.68, 'Near'), line(51.69, 'Far'), line(51.6809, null)] };
  assert.equal(streetNear(ctx, [7.81, 51.681]), 'Near'); // ~111 m; the closer unnamed line does not count
  assert.equal(streetNear(ctx, [7.81, 51.685]), null); // ~556 m from both
  assert.equal(streetNear(ctx, [7.81, 51.6845], 600, new Set(['Far'])), 'Near'); // Far is nearer (~556 vs ~500 m) but taken
  assert.equal(streetNear(ctx, [7.81, 51.681], 400, new Set(['Near'])), null); // no other name within the limit
});

test('space: a hex has room when a plot lies within PLOT_RADIUS_M of its centre; in water it never has; no plot layer: unknown', () => {
  const { cells } = hexCells(demand);
  const a = cells[0], far = cells.find((c) => Math.hypot(c.xy[0] - a.xy[0], c.xy[1] - a.xy[1]) > 2000);
  const near = cells.find((c) => { const d = Math.hypot(c.xy[0] - a.xy[0], c.xy[1] - a.xy[1]); return d > 150 && d < PLOT_RADIUS_M - 50; });
  const sq = ([lon, lat], d = 0.0003) => ({ type: 'Polygon', coordinates: [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]] });
  const plot = { type: 'Feature', geometry: sq(a.ll), properties: { layer: 'plot', id: 'osm:way/1', land: 'car_park', area_m2: 1500 } };
  const water = { type: 'Feature', geometry: sq(far.ll), properties: { layer: 'water' } };
  const ko = (ctx) => new Map(hexSites(demand, ctx, reach).features.map((f) => [f.properties.id, f.properties.ko.space]));
  const with_ = ko({ type: 'FeatureCollection', features: [plot, water] });
  assert.equal(with_.get(a.id), true, 'plot under the centre');
  if (near) assert.equal(with_.get(near.id), true, 'plot within the radius');
  assert.equal(with_.get(far.id), false, 'in water');
  assert.ok([...with_.values()].filter((v) => v === false).length > 1, 'hexes far from the only plot have no room');
  assert.equal(ko({ type: 'FeatureCollection', features: [] }).get(a.id), null, 'no plot layer: unknown');
});

test('pickHexes(keep): hexes that fail the test are skipped, the next one takes the place, and the list can end', () => {
  const { features, radius } = hexSites(demand, context, reach);
  const { results } = scoreHexes(features, PROFILES.bal);
  const all = pickHexes(results, features, radius.r, 5);
  const without1 = pickHexes(results, features, radius.r, 5, (f) => f.properties.id !== all[0].id);
  assert.ok(!without1.some((p) => p.id === all[0].id));
  assert.equal(without1.length, 5);
  assert.deepEqual(pickHexes(results, features, radius.r, 5, () => false), []);
});

test('when to stop: hubs go on until no area left would fill the smallest shared hub (4 cargo bikes): 5 hubs', () => {
  // plan.ts fillsSmallestHub: a shared hub (all carriers, IML 2022 figures) keeps >= 4 riders busy (lib/model.js run());
  // 4 bikes fill the 100 m² minimum: model.js area = max(100, 20 × bikes + 15)
  const q = { ...EVIDENCE.bench, c: PARTICIPATION.all, lam: 0 };
  assert.equal(Math.max(100, 20 * 4 + 15), 100);
  assert.ok(Math.max(100, 20 * 5 + 15) > 100);
  const keep = (f) => run(siteScenario(f, q)).fte >= 4;
  const base = hexBase(demand, context, reach), placed = [];
  for (;;) {
    const hs = hexSites(demand, context, reach, placed, base);
    const top = pickHexes(scoreHexes(hs.features, PROFILES.bal).results, hs.features, hs.radius.r, 1, keep)[0];
    if (!top || placed.length > 10) break;
    assert.ok(top.feature.properties.m.demand_2km >= 1600 - 1e-6, 'at least 4 × 120 ÷ 0.30 parcels a day within reach');
    placed.push(top.feature.properties.centre);
  }
  assert.equal(placed.length, 5);
});

test('pressure: a hex near a counted street over 3 million vehicles a year is pressured; a quieter or farther street is not', () => {
  const { cells } = hexCells(demand);
  const a = cells[0], mPerDegLat = 111195;
  assert.equal(Math.round(MAJOR_ROAD_KFZ), 8219); // § 47b Nr. 3 BImSchG: over 3 million a year
  // an east-west road dy metres north of a's centre, about 280 m long, so the nearest point is straight north
  const road = (dy, kfz) => ({ type: 'Feature', properties: { layer: 'traffic', id: 'r', kfz },
    geometry: { type: 'LineString', coordinates: [[a.ll[0] - 0.002, a.ll[1] + dy / mPerDegLat], [a.ll[0] + 0.002, a.ll[1] + dy / mPerDegLat]] } });
  const flag = (...features) => {
    const base = hexBase(demand, { type: 'FeatureCollection', features }, reach);
    return { a: base.pressured[0], any: base.hasPressureData };
  };
  assert.deepEqual(flag(road(0, Math.ceil(MAJOR_ROAD_KFZ))), { a: true, any: true }, 'on a major road');
  assert.equal(flag(road(MAJOR_ROAD_BUFFER_M - 40, 20000)).a, true, 'within the buffer');
  assert.equal(flag(road(MAJOR_ROAD_BUFFER_M + 40, 20000)).a, false, 'beyond the buffer');
  assert.deepEqual(flag(road(0, Math.floor(MAJOR_ROAD_KFZ))), { a: false, any: false }, 'under 3 million a year does not count');
  // the real data: its counted major roads add pressured hexes to those near pedestrian zones
  const count = (ctx) => hexBase(demand, ctx, reach).pressured.filter(Boolean).length;
  const without = count({ ...context, features: context.features.filter((f) => f.properties.layer !== 'traffic') });
  assert.ok(count(context) > without, 'traffic adds pressured hexes');
});

test('plotsNear: plots within the radius, nearest first, 0 on the plot; every pick of the real data has one', () => {
  const sq = ([lon, lat], d = 0.0002) => ({ type: 'Polygon', coordinates: [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]] });
  const f = (ll, id) => ({ type: 'Feature', geometry: sq(ll), properties: { layer: 'plot', id, land: 'car_park', area_m2: 900 } });
  const ctx = { type: 'FeatureCollection', features: [f([7.8, 51.68], 'here'), f([7.8, 51.6815], 'near'), f([7.8, 51.69], 'far')] };
  const got = plotsNear(ctx, [7.8, 51.68]);
  assert.deepEqual(got.map((q) => q.id), ['here', 'near']);
  assert.equal(got[0].dist, 0);
  assert.ok(got[1].dist > 100 && got[1].dist < PLOT_RADIUS_M);
  const { features, radius } = hexSites(demand, context, reach);
  for (const p of pickHexes(scoreHexes(features, PROFILES.bal).results, features, radius.r, 5)) {
    assert.ok(plotsNear(context, p.feature.properties.centre).length > 0, p.id);
  }
});
