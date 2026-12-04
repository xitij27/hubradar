// node --test "web/tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAND, bandPx, bandWidth, bySize, labelPoint, pages } from '../src/lib/traffic.js';

// Evaluate the zoom-interpolated width expression the way MapLibre does, for one feature's properties.
const evalWidth = (expr, zoom, props) => {
  const [, , , z0, v0, z1, v1] = expr;
  const ev = (e) => (Array.isArray(e) && e[0] === '*' ? ev(e[1]) * ev(e[2]) : Array.isArray(e) && e[0] === 'get' ? props[e[1]]
    : Array.isArray(e) && e[0] === 'coalesce' ? (ev(e[1]) ?? ev(e[2])) : e);
  const t = Math.min(1, Math.max(0, (zoom - z0) / (z1 - z0)));
  return ev(v0) + t * (ev(v1) - ev(v0));
};

test('band width is linear in volume and zoom, constant outside the zoom range', () => {
  assert.equal(bandPx(20000, BAND.z0), 5);
  assert.equal(bandPx(20000, BAND.z1), 20);
  assert.equal(bandPx(20000, 14), 12.5);
  assert.equal(bandPx(20000, 10), 5);
  assert.equal(bandPx(20000, 18), 20);
});

test('map expression and legend agree', () => {
  for (const z of [11, 12, 13.5, 16, 17]) {
    assert.ok(Math.abs(evalWidth(bandWidth(), z, { kfz: 19000 }) - bandPx(19000, z)) < 1e-9, `z ${z}`);
    assert.ok(Math.abs(evalWidth(bandWidth(true), z, { kfz: 19000, through: 0.6 }) - 0.6 * bandPx(19000, z)) < 1e-9);
  }
  assert.equal(evalWidth(bandWidth(true), 14, { kfz: 19000, through: null }), 0);
});

test('label sits halfway along the line', () => {
  const m = labelPoint([[7.8, 51.68], [7.81, 51.68]]);
  assert.ok(Math.abs(m[0] - 7.805) < 1e-9 && m[1] === 51.68);
  const p = labelPoint([[7.8, 51.68], [7.8, 51.69], [7.8, 51.7]]);
  assert.ok(Math.abs(p[1] - 51.69) < 1e-9);
  assert.equal(labelPoint([]), null);
});

test('pages and order', () => {
  assert.deepEqual(pages({ page: 39, page_through: 71, page_2030: 54 }), [39, 71, 54]);
  assert.deepEqual(pages({ page: 71, page_through: 71, page_2030: null }), [71]);
  const f = (kfz) => ({ properties: { kfz } });
  assert.deepEqual(bySize([f(7000), f(28000), f(13000)]).map((x) => x.properties.kfz), [28000, 13000, 7000]);
});
