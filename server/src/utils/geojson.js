'use strict';

/**
 * Small, dependency-free GeoJSON helpers used by the API.
 * Coordinates must be WGS84 lon/lat (the client re-projects shapefiles using their .prj).
 */

const FAMILY = {
  Point: 'Point',
  MultiPoint: 'Point',
  LineString: 'LineString',
  MultiLineString: 'LineString',
  Polygon: 'Polygon',
  MultiPolygon: 'Polygon',
};

const isPos = (p) =>
  Array.isArray(p) &&
  p.length >= 2 &&
  p.length <= 4 &&
  p.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
  Math.abs(p[0]) <= 180 &&
  Math.abs(p[1]) <= 90;

const isLine = (l) => Array.isArray(l) && l.length >= 2 && l.every(isPos);

function closeRing(ring) {
  const a = ring[0];
  const b = ring[ring.length - 1];
  return a[0] === b[0] && a[1] === b[1] ? ring : [...ring, [...a]];
}
const isRing = (r) => Array.isArray(r) && r.length >= 3 && r.every(isPos);
const isPolygon = (p) => Array.isArray(p) && p.length >= 1 && p.every(isRing);

/** Returns a normalised geometry or throws a string describing why it is invalid. */
function normalizeGeometry(geom) {
  if (!geom || typeof geom !== 'object') throw 'geometry is missing';
  const { type, coordinates } = geom;
  if (!FAMILY[type]) throw `unsupported geometry type "${type}"`;
  const bad = (what) => {
    throw `invalid ${type} coordinates (${what}); expected WGS84 longitude/latitude`;
  };

  switch (type) {
    case 'Point':
      if (!isPos(coordinates)) bad('position');
      return { type, coordinates };
    case 'MultiPoint':
      if (!Array.isArray(coordinates) || !coordinates.length || !coordinates.every(isPos)) bad('positions');
      return { type, coordinates };
    case 'LineString':
      if (!isLine(coordinates)) bad('needs at least 2 positions');
      return { type, coordinates };
    case 'MultiLineString':
      if (!Array.isArray(coordinates) || !coordinates.length || !coordinates.every(isLine)) bad('lines');
      return { type, coordinates };
    case 'Polygon':
      if (!isPolygon(coordinates)) bad('rings need at least 3 positions');
      return { type, coordinates: coordinates.map(closeRing) };
    case 'MultiPolygon':
      if (!Array.isArray(coordinates) || !coordinates.length || !coordinates.every(isPolygon)) bad('polygons');
      return { type, coordinates: coordinates.map((poly) => poly.map(closeRing)) };
    default:
      throw `unsupported geometry type "${type}"`;
  }
}

/** Mongo forbids "." and a leading "$" in keys; also flatten non-primitive values. */
function sanitizeProperties(props) {
  const out = {};
  if (!props || typeof props !== 'object' || Array.isArray(props)) return out;
  for (const [rawKey, rawVal] of Object.entries(props)) {
    let key = String(rawKey).replace(/\./g, '_').replace(/^\$/, '_').trim();
    if (!key) continue;
    key = key.slice(0, 128);
    let val = rawVal;
    if (val instanceof Date) val = val.toISOString();
    else if (val !== null && typeof val === 'object') val = JSON.stringify(val);
    else if (typeof val === 'number' && !Number.isFinite(val)) val = null;
    else if (typeof val === 'string' && val.length > 5000) val = val.slice(0, 5000);
    out[key] = val === undefined ? null : val;
  }
  return out;
}

function normalizeFeature(f) {
  if (!f || typeof f !== 'object') return { error: 'feature must be an object' };
  try {
    return { geometry: normalizeGeometry(f.geometry), properties: sanitizeProperties(f.properties) };
  } catch (e) {
    if (typeof e === 'string') return { error: e };
    throw e;
  }
}

function geometryFamily(type) {
  return FAMILY[type];
}

function forEachPosition(geom, fn) {
  const walk = (c) => {
    if (typeof c[0] === 'number') fn(c);
    else c.forEach(walk);
  };
  walk(geom.coordinates);
}

/** [west, south, east, north] or null */
function bboxOfGeometries(geometries) {
  let w = Infinity,
    s = Infinity,
    e = -Infinity,
    n = -Infinity;
  for (const g of geometries) {
    forEachPosition(g, ([x, y]) => {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    });
  }
  return Number.isFinite(w) ? [w, s, e, n] : null;
}

function mergeBbox(a, b) {
  if (!a || a.length !== 4) return b || null;
  if (!b || b.length !== 4) return a;
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

function valueType(v) {
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  return 'string';
}

module.exports = {
  normalizeGeometry,
  normalizeFeature,
  sanitizeProperties,
  geometryFamily,
  bboxOfGeometries,
  mergeBbox,
  valueType,
};
