import bbox from '@turf/bbox';
import length from '@turf/length';
import area from '@turf/area';
import { lineString, polygon, point } from '@turf/helpers';

export const FAMILY = {
  Point: 'Point',
  MultiPoint: 'Point',
  LineString: 'LineString',
  MultiLineString: 'LineString',
  Polygon: 'Polygon',
  MultiPolygon: 'Polygon',
};

let counter = 0;
export const uid = (prefix = 'f') =>
  `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export function detectGeometryType(features) {
  const set = new Set();
  for (const f of features) if (f.geometry && FAMILY[f.geometry.type]) set.add(FAMILY[f.geometry.type]);
  if (set.size === 0) return 'Point';
  return set.size === 1 ? [...set][0] : 'Mixed';
}

export function valueType(v) {
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  return 'string';
}

/** [{name, type}] from the union of all properties */
export function collectColumns(features, existing = []) {
  const map = new Map(existing.map((c) => [c.name, c.type]));
  for (const f of features) {
    for (const [k, v] of Object.entries(f.properties || {})) {
      if (v === null || v === undefined) {
        if (!map.has(k)) map.set(k, 'string');
        continue;
      }
      const t = valueType(v);
      if (!map.has(k)) map.set(k, t);
      else if (map.get(k) !== t) map.set(k, 'string');
    }
  }
  return [...map].map(([name, type]) => ({ name, type }));
}

export function featuresBounds(features) {
  if (!features.length) return null;
  try {
    const [w, s, e, n] = bbox({ type: 'FeatureCollection', features: features.filter((f) => f.geometry) });
    if (![w, s, e, n].every(Number.isFinite)) return null;
    return [[s, w], [n, e]]; // Leaflet LatLngBoundsExpression
  } catch {
    return null;
  }
}

export function layerBounds(layer) {
  return featuresBounds(layer.features);
}

/* --------------------------- measurement helpers --------------------------- */

export const lineLengthMeters = (latlngs) =>
  latlngs.length < 2 ? 0 : length(lineString(latlngs.map((p) => [p.lng, p.lat])), { units: 'meters' });

export function ringAreaMeters(latlngs) {
  if (latlngs.length < 3) return { area: 0, perimeter: 0 };
  const ring = latlngs.map((p) => [p.lng, p.lat]);
  ring.push(ring[0]);
  const poly = polygon([ring]);
  return { area: area(poly), perimeter: length(lineString(ring), { units: 'meters' }) };
}

export function formatDistance(m, units = 'metric') {
  if (units === 'imperial') {
    const ft = m * 3.28084;
    return ft >= 5280 ? `${(ft / 5280).toFixed(2)} mi` : `${ft.toFixed(ft < 100 ? 1 : 0)} ft`;
  }
  return m >= 1000 ? `${(m / 1000).toFixed(3)} km` : `${m.toFixed(m < 100 ? 2 : 1)} m`;
}

export function formatArea(m2, units = 'metric') {
  if (units === 'imperial') {
    const ac = m2 / 4046.8564224;
    return ac >= 640 ? `${(ac / 640).toFixed(3)} mi²` : ac >= 0.1 ? `${ac.toFixed(2)} ac` : `${(m2 * 10.7639).toFixed(0)} ft²`;
  }
  if (m2 >= 1e6) return `${(m2 / 1e6).toFixed(3)} km²`;
  if (m2 >= 1e4) return `${(m2 / 1e4).toFixed(2)} ha`;
  return `${m2.toFixed(1)} m²`;
}

/** Total length (m) / area (m²) of all features, for the statistics dialog */
export function layerMetrics(features) {
  let len = 0;
  let ar = 0;
  for (const f of features) {
    if (!f.geometry) continue;
    try {
      if (FAMILY[f.geometry.type] === 'LineString') len += length({ type: 'Feature', geometry: f.geometry, properties: {} }, { units: 'meters' });
      if (FAMILY[f.geometry.type] === 'Polygon') ar += area({ type: 'Feature', geometry: f.geometry, properties: {} });
    } catch {
      /* ignore invalid geometry */
    }
  }
  return { length: len, area: ar };
}

export function formatCoord(v, digits = 6) {
  return Number(v).toFixed(digits);
}

export function parseLatLng(text) {
  const m = String(text).trim().match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2]);
  if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return { lat: a, lng: b };
  if (Math.abs(b) <= 90 && Math.abs(a) <= 180) return { lat: b, lng: a };
  return null;
}

export { point };

/** Case-insensitive "any property contains q" filter used by search box, table and map. */
export function filterFeatures(features, q) {
  const needle = String(q || '').trim().toLowerCase();
  if (!needle) return features;
  return features.filter((f) => Object.values(f.properties || {}).some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(needle)));
}
