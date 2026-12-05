// node --test "web/tests/*.test.mjs"
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shareBreaks } from '../src/lib/shares.js';

const shareBelow = (v, b) => v.filter((x) => x < b).reduce((s, x) => s + x, 0) / v.reduce((s, x) => s + x, 0);

test('each class holds about a fifth of the total, not a fifth of the hexes', () => {
  // 80 farmstead hexes of 5 people and 20 town hexes of 400-780: equal-count classes would give the farms 4 of 5 colours
  const v = [...Array(80).fill(5), ...Array.from({ length: 20 }, (_, i) => 400 + 20 * i)];
  const b = shareBreaks(v);
  assert.equal(b.length, 4);
  assert.ok(b[0] > 5, 'the farms hold 400 of 12,200 people, less than a fifth: all in the lightest class');
  for (let k = 0; k < 4; k++) assert.ok(Math.abs(shareBelow(v, b[k]) - (k + 1) / 5) < 0.05, `break ${k}`);
});

test('breaks rise strictly, start at 1 or more, and skip non-positive values', () => {
  const b = shareBreaks([0, -3, NaN, 0.2, 0.3, 0.4, 1000, 1000, 1000]);
  assert.deepEqual(b, [1000, 1001, 1002, 1003]);
  assert.deepEqual(shareBreaks([0.1, 0.1, 0.1, 0.1, 0.1]), [1, 2, 3, 4]);
});

test('too few values gives null', () => {
  assert.equal(shareBreaks([1, 2, 3, 4]), null);
  assert.equal(shareBreaks([]), null);
});
