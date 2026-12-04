// node --test "web/tests/*.test.mjs"
// Expected values: the team brief page calculator's formulas with the app defaults. Since 4 Dec 2026 the app uses
// 280 delivery days and the CO2 method of Fraunhofer IML Herne 2022 (pp. 29-30); the brief page used 300 days.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, EVIDENCE, run, whatItTakes, siteScenario, breakEvenCurve, monteCarlo } from '../src/lib/model.js';

const icem = { ...DEFAULTS };
const bench = { ...DEFAULTS, ...EVIDENCE.bench };
const r2 = (x) => Math.round(x * 100) / 100;

test('Hamm 2018 numbers, DPD alone', () => {
  const r = run(icem);
  assert.equal(r2(r.P), 158.08);
  assert.equal(r.bikes, 2);
  assert.equal(r2(r.per), 1.27);
  assert.equal(r.capex, 302000);
  assert.deepEqual(whatItTakes(icem), { pb: null, c: null, lam: 57 });
});

test('Hamm 2018 numbers, all carriers', () => {
  const q = { ...icem, c: 1 };
  assert.equal(r2(run(q).per), 0.76);
  assert.deepEqual(whatItTakes(q), { pb: 151, c: null, lam: 44 });
});

test('IML 2022 numbers (bench preset)', () => {
  assert.equal(r2(run(bench).per), 0.61);
  assert.deepEqual(whatItTakes(bench), { pb: 297, c: null, lam: 41 });
  const all = { ...bench, c: 1 };
  assert.equal(r2(run(all).per), 0.30);
  assert.deepEqual(whatItTakes(all), { pb: 164, c: null, lam: 26 });
  const slow = { ...all, lam: 0.2 };
  assert.equal(r2(run(slow).per), 0.07);
  assert.equal(whatItTakes(slow).pb, 130);
});

test('the EUR formula still matches the brief page at its 300 delivery days', () => {
  assert.equal(r2(run({ ...icem, days: 300 }).per), 1.17);
  assert.equal(r2(run({ ...icem, c: 1, days: 300 }).per), 0.69);
});

test('CO2 reproduces Fraunhofer IML Herne 2022 (pp. 29-30): 9 bikes x 120 parcels x 280 days', () => {
  const r = run({ ...DEFAULTS, D: 1080, g: 1, s: 1, c: 1, pb: 120 });
  assert.equal(r.fte, 9);
  assert.equal(r.P * DEFAULTS.days, 302400);
  assert.equal(Math.round(r.co2t * 1e4) / 10, 695.5); // kg: 1,209.6 saved - 514.08 charging
});

test('Break-even curves', () => {
  assert.equal(breakEvenCurve({ ...icem, c: 1, lam: 0 }).be, 152);
  assert.equal(breakEvenCurve({ ...icem, c: 1, lam: 0.2 }).be, 118);
  assert.equal(breakEvenCurve({ ...icem, c: 0.19, lam: 0 }).be, null);
});

test('Horizon totals are annual values times H', () => {
  const r = run(icem);
  assert.equal(r.netH, r.net * 7);
  assert.equal(r.co2tH, r.co2t * 7);
});

test('siteScenario uses the site demand and no extra growth', () => {
  const f = { properties: { m: { demand_2km: 5200 } } };
  const q = siteScenario(f, { c: 0.19 });
  assert.equal(q.D, 5200);
  assert.equal(q.g, 1);
  assert.equal(r2(run(q).P), r2(5200 * 0.16 * 0.19));
  assert.equal(siteScenario({ properties: { m: { demand_2km: null } } }).D, 0);
});

test('monteCarlo is deterministic for a seed and within 0..1', () => {
  const a = monteCarlo({ ...bench, c: 1 }, 500, 7);
  const b = monteCarlo({ ...bench, c: 1 }, 500, 7);
  assert.equal(a, b);
  assert.ok(a >= 0 && a <= 1);
});
