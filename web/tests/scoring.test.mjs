// node --test "web/tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CRITERIA, DIMENSIONS, PROFILES, koStatus, normaliseWeights, scoreSites, robustness } from '../src/lib/scoring.js';

const ok = { space: true, feeder: true, building: true, power: true, reach: true, allowed: true };
const site = (id, m, ko = ok) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [7.8, 51.68] }, properties: { id, ko, m } });
const base = {
  demand_2km: 3000, pressure: 0.5, stem_km: 1, barriers: 1, bike_route_m: 200, feeder_min: 8,
  feeder_sensitive_m: 500, truck_route_m: 200, depot_km: 5, manoeuvre: 1, rent_m2: 5, conv_eur: 60000, units: 8,
  funding: 1, available: 1, neighbours_50m: 20, planning: 1, synergy: 1,
};

test('criterion shares sum to 1 per dimension; profiles sum to 1', () => {
  for (const d of DIMENSIONS) {
    const s = CRITERIA.filter((c) => c.dim === d).reduce((a, c) => a + c.share, 0);
    assert.ok(Math.abs(s - 1) < 1e-9, d);
  }
  for (const w of Object.values(PROFILES)) {
    assert.ok(Math.abs(DIMENSIONS.reduce((a, d) => a + w[d], 0) - 1) < 1e-9);
  }
});

test('knock-out status', () => {
  assert.equal(koStatus({ ko: ok }), 'pass');
  assert.equal(koStatus({ ko: { ...ok, power: null } }), 'verify');
  assert.equal(koStatus({ ko: { ...ok, allowed: false, power: null } }), 'fail');
  assert.equal(koStatus({}), 'verify');
});

test('weights are normalised', () => {
  const w = normaliseWeights({ demand: 2, feeder: 1, cost: 1, city: 0 });
  assert.equal(w.demand, 0.5);
  assert.deepEqual(normaliseWeights({}), { demand: 0.25, feeder: 0.25, cost: 0.25, city: 0.25 });
});

test('better site ranks first; direction of lower-is-better criteria is respected', () => {
  const a = site('a', { ...base, demand_2km: 4000, stem_km: 0.5 });
  const b = site('b', { ...base, demand_2km: 2000, stem_km: 2 });
  const res = scoreSites([b, a]);
  assert.equal(res[0].id, 'a');
  assert.equal(res[0].rank, 1);
  const stem = res[0].contributions.find((x) => x.key === 'stem_km');
  assert.equal(stem.norm, 1);
  assert.ok(res[0].strengths.includes('demand_2km'));
  assert.ok(res[1].weaknesses.includes('demand_2km'));
});

test('failed knock-out is excluded and ranked last; missing values are neutral', () => {
  const a = site('a', { ...base, demand_2km: null });
  const b = site('b', { ...base, demand_2km: 5000 });
  const c = site('c', { ...base, demand_2km: 9000 }, { ...ok, allowed: false });
  const res = scoreSites([a, b, c]);
  const rc = res.find((r) => r.id === 'c');
  assert.equal(rc.score, null);
  assert.equal(rc.rank, null);
  assert.equal(res[res.length - 1].id, 'c');
  const ra = res.find((r) => r.id === 'a');
  const d = ra.contributions.find((x) => x.key === 'demand_2km');
  assert.equal(d.missing, true);
  assert.equal(d.norm, 0.5);
  assert.ok(res.every((r) => r.score === null || (r.score >= 0 && r.score <= 100)));
});

test('robustness marks a site that dominates under every profile', () => {
  const best = site('best', { ...base, demand_2km: 5000, feeder_min: 4, rent_m2: 0, available: 1 });
  const mid = site('mid', { ...base });
  const worst = site('worst', { ...base, demand_2km: 1000, feeder_min: 15, rent_m2: 9, available: 0 });
  const extra = site('extra', { ...base, demand_2km: 1500, feeder_min: 14, rent_m2: 8, available: 0 });
  const rb = robustness([best, mid, worst, extra]);
  assert.equal(rb.best.robust, true);
  assert.equal(rb.worst.robust, false);
  assert.deepEqual(Object.keys(rb.best.ranks).sort(), ['bal', 'car', 'city', 'icem']);
});

test('distance to the carrier depot is not scored (Fraunhofer IML Herne 2022 p. 15)', () => {
  const res = scoreSites([site('near', { ...base, depot_km: 1 }), site('far', { ...base, depot_km: 20 })]);
  assert.equal(res[0].score, res[1].score);
});

test('a site on the signed truck network beats one off it (LKW-Routenplan)', () => {
  const res = scoreSites([site('off', { ...base, truck_route_m: 900 }), site('on', { ...base, truck_route_m: 0 })]);
  assert.equal(res[0].id, 'on');
  assert.equal(res[0].contributions.find((x) => x.key === 'truck_route_m').norm, 1);
});
