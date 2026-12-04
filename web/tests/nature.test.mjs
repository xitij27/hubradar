// node --test "web/tests/*.test.mjs"
// Nature layer: which areas knock a hub out (nature reserve, Natura 2000, city forest; not a landscape protection
// area), the features the map draws, and the order of the hover tip. Toy context only, so it holds for any data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { excludes, natureFeatures, rankHits } from '../src/lib/nature.js';
import { hexCells, hexSites } from '../src/lib/suitability.js';

const data = (f) => JSON.parse(readFileSync(new URL(`../public/data/${f}`, import.meta.url)));
const square = ([lon, lat], d = 0.0004) => ({ type: 'Polygon', coordinates: [[[lon - d, lat - d], [lon + d, lat - d], [lon + d, lat + d], [lon - d, lat + d], [lon - d, lat - d]]] });
const feature = (geometry, properties) => ({ type: 'Feature', geometry, properties });

test('excludes: nature reserve, Natura 2000, city forest and the classless mock shape; not a landscape protection area', () => {
  assert.equal(excludes({ layer: 'protected', protect: 'nsg' }), true);
  assert.equal(excludes({ layer: 'protected', protect: 'natura2000' }), true);
  assert.equal(excludes({ layer: 'protected', protect: 'lsg' }), false);
  assert.equal(excludes({ layer: 'protected', name: 'Protected area (mock shape)' }), true);
  assert.equal(excludes({ layer: 'forest', id: 'stadtwald:1' }), true);
  assert.equal(excludes({ layer: 'water' }), false);
  assert.equal(excludes(null), false);
});

test('natureFeatures: classified reserves and forest areas only', () => {
  const c = { type: 'FeatureCollection', features: [
    feature(square([7.8, 51.68]), { layer: 'protected', protect: 'nsg', id: 'osm:way/1' }),
    feature(square([7.8, 51.68]), { layer: 'protected', name: 'mock' }),
    feature(square([7.8, 51.68]), { layer: 'forest', id: 'stadtwald:1' }),
    feature({ type: 'Point', coordinates: [7.8, 51.68] }, { layer: 'forest', id: 'stadtwald:2' }),
    feature(square([7.8, 51.68]), { layer: 'pedestrian_zone' }),
  ] };
  const n = natureFeatures(c);
  assert.deepEqual(n.reserves.map((f) => f.properties.id), ['osm:way/1']);
  assert.deepEqual(n.forests.map((f) => f.properties.id), ['stadtwald:1']);
  assert.deepEqual(natureFeatures(null), { reserves: [], forests: [] });
});

test('rankHits: city forest first, then the strictest protection; one entry per area; mock shapes left out', () => {
  const hits = rankHits([
    { layer: 'protected', protect: 'lsg', id: 'osm:relation/3' },
    { layer: 'protected', protect: 'nsg', id: 'osm:relation/1' },
    { layer: 'forest', id: 'stadtwald:7' },
    { layer: 'protected', protect: 'nsg', id: 'osm:relation/1' },
    { layer: 'protected', name: 'mock' },
    { layer: 'protected', protect: 'natura2000', id: 'osm:relation/2' },
  ]);
  assert.deepEqual(hits.map((p) => p.id), ['stadtwald:7', 'osm:relation/1', 'osm:relation/2', 'osm:relation/3']);
  assert.deepEqual(rankHits(undefined), []);
});

test('hexSites: a hex centre in a reserve, Natura 2000 site, city forest or mock shape fails `allowed`; in a landscape protection area it does not', () => {
  const demand = data('demand.geojson'), sites = data('sites.geojson').features;
  const { cells } = hexCells(demand);
  const [a, b, c, d, e, free] = [cells[0], cells[10], cells[20], cells[30], cells[40], cells[50]];
  const context = { type: 'FeatureCollection', features: [
    feature(square(a.ll), { layer: 'protected', protect: 'nsg', id: 'n' }),
    feature(square(b.ll), { layer: 'protected', protect: 'natura2000', id: 'f' }),
    feature(square(c.ll), { layer: 'protected', protect: 'lsg', id: 'l' }),
    feature(square(d.ll), { layer: 'forest', id: 'w', wald_nr: 'W 1', schutz: null, leitziel: null, area_m2: 100 }),
    feature({ type: 'MultiPolygon', coordinates: [square(e.ll).coordinates] }, { layer: 'protected', name: 'mock shape' }),
  ] };
  const ko = new Map(hexSites(demand, context, sites).features.map((f) => [f.properties.h3, f.properties.ko.allowed]));
  assert.equal(ko.get(a.id), false, 'nature reserve');
  assert.equal(ko.get(b.id), false, 'Natura 2000');
  assert.equal(ko.get(c.id), null, 'landscape protection area: check, no knock-out');
  assert.equal(ko.get(d.id), false, 'city forest');
  assert.equal(ko.get(e.id), false, 'mock shape without a class');
  assert.equal(ko.get(free.id), null);
});
