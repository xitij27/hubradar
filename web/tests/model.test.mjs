// node --test "web/tests/*.test.mjs"
// Expected values were produced by the calculator on the team brief page; model.js must reproduce them.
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
  assert.equal(r2(r.per), 1.17);
  assert.equal(r.capex, 302000);
  assert.deepEqual(whatItTakes(icem), { pb: null, c: null, lam: 56 });
});

test('Hamm 2018 numbers, all carriers', () => {
  const q = { ...icem, c: 1 };
  assert.equal(r2(run(q).per), 0.69);
  assert.deepEqual(whatItTakes(q), { pb: 147, c: null, lam: 43 });
});

test('Benchmark numbers', () => {
  assert.equal(r2(run(bench).per), 0.55);
  assert.deepEqual(whatItTakes(bench), { pb: 290, c: null, lam: 40 });
  const all = { ...bench, c: 1 };
  assert.equal(r2(run(all).per), 0.26);
  assert.deepEqual(whatItTakes(all), { pb: 160, c: null, lam: 24 });
  const slow = { ...all, lam: 0.2 };
  assert.equal(r2(run(slow).per), 0.05);
  assert.equal(whatItTakes(slow).pb, 127);
});

test('Break-even curves match the brief page chart', () => {
  assert.equal(breakEvenCurve({ ...icem, c: 1, lam: 0 }).be, 148);
  assert.equal(breakEvenCurve({ ...icem, c: 1, lam: 0.2 }).be, 116);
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
