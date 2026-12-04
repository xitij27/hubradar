// node --test "web/tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROFILES, scoreSites } from '../src/lib/scoring.js';
import {
  CLASSES, calibrateRadius, classOf, drivers, h3Parent, hexCells, hexGrid, hexSites, quantileBreaks, resolutionCheck, scoreHexes,
} from '../src/lib/suitability.js';

const data = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url)));
const demand = data('demand.geojson'), context = data('context.geojson'), sites = data('sites.geojson').features;

test('h3Parent: res-9 ids map to res-8 parents of at most 7 children that sit together', () => {
  assert.equal(h3Parent('891f1211547ffff', 8), '881f121155fffff');
  assert.equal(h3Parent('891f1211547ffff', 9), '891f1211547ffff');
  const { cells } = hexCells(demand);
  const groups = new Map();
  for (const c of cells) { const k = h3Parent(c.id, 8); groups.set(k, [...(groups.get(k) ?? []), c]); }
  for (const g of groups.values()) {
    assert.ok(g.length <= 7);
    for (const a of g) for (const b of g) assert.ok(Math.hypot(a.xy[0] - b.xy[0], a.xy[1] - b.xy[1]) < 1000, 'children within a res-8 cell');
  }
});

test('hexCells: one cell per demand hex, area and spacing of an H3 res-9 grid', () => {
  const { cells } = hexCells(demand);
  assert.equal(cells.length, demand.features.length);
  const grid = hexGrid(cells);
  // H3 res 9: ~0.09–0.11 km² and ~300 m between centres at this latitude.
  assert.ok(grid.area > 80000 && grid.area < 120000, `area ${grid.area}`);
  assert.ok(grid.nn > 250 && grid.nn < 350, `spacing ${grid.nn}`);
});

test('calibrateRadius: recovers the 2 km radius the mock sites were summed with', () => {
  const { cells, proj } = hexCells(demand);
  const r = calibrateRadius(cells, sites, proj);
  assert.equal(r.calibrated, true);
  assert.equal(r.r, 2000);
  assert.ok(r.err < 0.01);
  assert.equal(calibrateRadius(cells, sites.slice(0, 2), proj).calibrated, false, 'needs ≥ 3 sites');
});

test('hexSites: stand-in sites with contract metric keys; plot-specific criteria stay null (neutral)', () => {
  const { features } = hexSites(demand, context, sites);
  assert.equal(features.length, demand.features.length);
  for (const f of features) {
    assert.ok(f.properties.m.demand_2km > 0);
    for (const k of ['rent_m2', 'conv_eur', 'units', 'available', 'planning', 'synergy', 'manoeuvre', 'funding', 'barriers', 'feeder_sensitive_m']) {
      assert.equal(f.properties.m[k], null, k);
    }
    const p = f.properties.m.pressure;
    assert.ok(p === null || (p >= 0 && p <= 1));
  }
  // The mock protected area knocks out the hexes whose centre lies inside it. Once pipeline/nature.py's real layer
  // replaces it, whether a demand hex lies in a reserve depends on the data; nature.test.mjs tests the rule itself.
  if (context.features.some((f) => f.properties.layer === 'protected' && f.properties.protect == null)) {
    assert.ok(features.some((f) => f.properties.ko.allowed === false));
  }
});

test('scoreHexes: same result as scoreSites, quintile classes, knocked-out hexes unclassed', () => {
  const { features } = hexSites(demand, context, sites);
  const s = scoreHexes(features, PROFILES.bal);
  const ref = scoreSites(features, PROFILES.bal);
  for (const r of ref) assert.equal(s.results.get(r.id).score, r.score);
  assert.equal(s.breaks.length, CLASSES - 1);
  const counts = Array(CLASSES).fill(0);
  for (const r of s.results.values()) {
    if (r.ko === 'fail') assert.equal(r.cls, -1);
    else counts[r.cls]++;
  }
  const n = counts.reduce((a, b) => a + b, 0);
  for (const c of counts) assert.ok(Math.abs(c / n - 1 / CLASSES) < 0.05, `class share ${c / n}`);
  assert.equal(s.fc.features.length, features.length);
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
  const { features } = hexSites(demand, context, sites);
  const d = drivers(scoreHexes(features, PROFILES.bal).results);
  assert.ok(d.length > 0 && d.length <= 3);
  assert.equal(d[0].key, 'demand_2km');
  assert.ok(d[0].diff > 0);
});

test('resolutionCheck: res 9 sits between census-cell noise and blurring the classes', () => {
  const { features, cells } = hexSites(demand, context, sites);
  const s = scoreHexes(features, PROFILES.bal);
  const rc = resolutionCheck(hexGrid(cells), s.results, s.breaks);
  assert.ok(rc.census_cells > 5 && rc.census_cells < 15, `census cells ${rc.census_cells}`);
  assert.equal(rc.finer_too_fine, true);
  assert.ok(rc.neighbour_step < rc.class_width, 'adjacent hexes differ by less than one colour class');
  assert.equal(rc.coarser_blurs, true);
  assert.equal(resolutionCheck(null, s.results, s.breaks), null);
});
