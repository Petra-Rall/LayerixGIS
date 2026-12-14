'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeGeometry, normalizeFeature, sanitizeProperties, bboxOfGeometries } = require('../src/utils/geojson');

test('accepts valid WGS84 geometries and closes open polygon rings', () => {
  assert.deepEqual(normalizeGeometry({ type: 'Point', coordinates: [91.78, 22.47] }).coordinates, [91.78, 22.47]);
  const poly = normalizeGeometry({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1]]] });
  assert.deepEqual(poly.coordinates[0][3], [0, 0]);
});

test('rejects projected coordinates, unknown types and degenerate lines', () => {
  assert.throws(() => normalizeGeometry({ type: 'Point', coordinates: [500000, 2500000] }), /WGS84/);
  assert.throws(() => normalizeGeometry({ type: 'Circle', coordinates: [0, 0] }), /unsupported/);
  assert.throws(() => normalizeGeometry({ type: 'LineString', coordinates: [[0, 0]] }));
  assert.throws(() => normalizeGeometry(null), /missing/);
});

test('sanitizeProperties removes mongo-unsafe keys and flattens objects', () => {
  const out = sanitizeProperties({ 'a.b': 1, $x: 2, nested: { k: 1 }, d: new Date(0), n: NaN, u: undefined });
  assert.equal(out.a_b, 1);
  assert.equal(out._x, 2);
  assert.equal(out.nested, '{"k":1}');
  assert.equal(out.d, '1970-01-01T00:00:00.000Z');
  assert.equal(out.n, null);
  assert.equal(out.u, null);
});

test('normalizeFeature reports errors instead of throwing', () => {
  assert.ok(normalizeFeature({ geometry: null }).error);
  assert.ok(normalizeFeature({ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { a: 1 } }).geometry);
});

test('bboxOfGeometries', () => {
  const b = bboxOfGeometries([
    { type: 'Point', coordinates: [1, 2] },
    { type: 'LineString', coordinates: [[-3, 5], [4, -6]] },
  ]);
  assert.deepEqual(b, [-3, -6, 4, 5]);
});
