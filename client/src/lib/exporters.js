import { FAMILY } from './geo';

export function safeFileName(name) {
  return String(name).replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^_+|_+$/g, '') || 'layer';
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function layerToGeoJSON(layer) {
  return {
    type: 'FeatureCollection',
    name: layer.name,
    crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:OGC:1.3:CRS84' } },
    features: layer.features.map((f) => ({ type: 'Feature', geometry: f.geometry, properties: f.properties || {} })),
  };
}

export function exportGeoJSON(layer) {
  const blob = new Blob([JSON.stringify(layerToGeoJSON(layer), null, 2)], { type: 'application/geo+json' });
  downloadBlob(blob, `${safeFileName(layer.name)}.geojson`);
}

const pos = (p) => `${p[0]} ${p[1]}`;
const ring = (r) => `(${r.map(pos).join(', ')})`;
export function toWKT(g) {
  if (!g) return '';
  switch (g.type) {
    case 'Point': return `POINT (${pos(g.coordinates)})`;
    case 'MultiPoint': return `MULTIPOINT (${g.coordinates.map((p) => `(${pos(p)})`).join(', ')})`;
    case 'LineString': return `LINESTRING ${ring(g.coordinates)}`;
    case 'MultiLineString': return `MULTILINESTRING (${g.coordinates.map(ring).join(', ')})`;
    case 'Polygon': return `POLYGON (${g.coordinates.map(ring).join(', ')})`;
    case 'MultiPolygon': return `MULTIPOLYGON (${g.coordinates.map((p) => `(${p.map(ring).join(', ')})`).join(', ')})`;
    default: return '';
  }
}

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  let s = String(v);
  // Neutralise spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s) && typeof v === 'string' && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function layerToCSV(layer) {
  const cols = layer.columns.map((c) => c.name);
  const lower = new Set(cols.map((c) => c.toLowerCase()));
  const isPoints = layer.features.every((f) => f.geometry && FAMILY[f.geometry.type] === 'Point' && f.geometry.type === 'Point');
  const extra = isPoints
    ? [!lower.has('longitude') && 'longitude', !lower.has('latitude') && 'latitude'].filter(Boolean)
    : ['wkt'];
  const header = [...cols, ...extra];
  const lines = [header.map(csvCell).join(',')];
  for (const f of layer.features) {
    const row = cols.map((c) => csvCell(f.properties?.[c]));
    if (isPoints) {
      if (extra.includes('longitude')) row.push(f.geometry.coordinates[0]);
      if (extra.includes('latitude')) row.push(f.geometry.coordinates[1]);
    } else row.push(csvCell(toWKT(f.geometry)));
    lines.push(row.join(','));
  }
  return lines.join('\r\n');
}

export function exportCSV(layer) {
  const blob = new Blob(['﻿', layerToCSV(layer)], { type: 'text/csv;charset=utf-8' });
  downloadBlob(blob, `${safeFileName(layer.name)}.csv`);
}

export async function exportShapefile(layer) {
  const { featuresToShapefileZip } = await import('./shapefileWriter');
  const { zip } = featuresToShapefileZip(layer.name, layer.features, layer.columns.map((c) => c.name));
  downloadBlob(new Blob([zip], { type: 'application/zip' }), `${safeFileName(layer.name)}_shapefile.zip`);
}

export async function exportPNG(map, name = 'map') {
  const { captureMap, canvasToBlob, isTaintError } = await import('./captureMap');
  try {
    const { canvas } = await captureMap(map, 2);
    downloadBlob(await canvasToBlob(canvas), `${safeFileName(name)}.png`);
  } catch (e) {
    if (isTaintError(e)) throw new Error('This basemap does not allow image export (CORS). Switch basemap and try again.');
    throw e;
  }
}
