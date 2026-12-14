import { describe, it, expect } from 'vitest';
import { normalizeGeojson, rowsToPoints, parseFiles } from '../parsers';
import { formatArea, formatDistance, parseLatLng } from '../geo';
import { layerToCSV, toWKT } from '../exporters';
import { getColorInfo } from '../style';
import { DEFAULT_STYLE } from '../style';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('parsers', () => {
  it('rejects projected coordinates with a helpful message', () => {
    expect(() => normalizeGeojson({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [500000, 2500000] } })).toThrow(/projected/);
  });
  it('sanitises property keys and expands geometry collections', () => {
    const fc = normalizeGeojson({ type: 'Feature', properties: { 'a.b': 1 }, geometry: { type: 'GeometryCollection', geometries: [{ type: 'Point', coordinates: [1, 2] }, { type: 'Point', coordinates: [3, 4] }] } });
    expect(fc.features).toHaveLength(2);
    expect(fc.features[0].properties).toEqual({ a_b: 1 });
    expect(fc.features[0].id).toBeTruthy();
  });
  it('detects lat/lon columns in tabular data and skips bad rows', () => {
    const fc = rowsToPoints([{ Latitude: 22.4, Longitude: 91.7, n: 1 }, { Latitude: 'x', Longitude: 91, n: 2 }], ['Latitude', 'Longitude', 'n']);
    expect(fc.features).toHaveLength(1);
    expect(fc.dropped).toBe(1);
    expect(() => rowsToPoints([{ a: 1 }], ['a'])).toThrow(/coordinate columns/);
  });
  it('loads the bundled sample CSV and GeoJSON through parseFiles', async () => {
    const mk = (name) => {
      const buf = readFileSync(resolve(__dirname, '../../../../sample-data', name));
      return new File([buf], name);
    };
    const { layers, errors } = await parseFiles([mk('shaheed_minar_points.geojson'), mk('shaheed_minar_points_attribute_table.csv'), mk('shaheed_minar_points_shapefile.zip')]);
    expect(errors).toEqual([]);
    expect(layers.map((l) => l.geojson.features.length)).toEqual([463, 482, 463]);
  });
});

describe('formatting', () => {
  it('formats metric and imperial units', () => {
    expect(formatDistance(12.345)).toBe('12.35 m');
    expect(formatDistance(1500)).toBe('1.500 km');
    expect(formatDistance(1609.344, 'imperial')).toBe('1.00 mi');
    expect(formatArea(500)).toBe('500.0 m²');
    expect(formatArea(25000)).toBe('2.50 ha');
    expect(formatArea(2_500_000)).toBe('2.500 km²');
    expect(formatArea(4046.86, 'imperial')).toBe('1.00 ac');
  });
  it('parses coordinate input in either order', () => {
    expect(parseLatLng('22.47, 91.78')).toEqual({ lat: 22.47, lng: 91.78 });
    expect(parseLatLng('91.78 22.47')).toEqual({ lat: 22.47, lng: 91.78 });
    expect(parseLatLng('hello')).toBeNull();
  });
});

describe('exports & styling', () => {
  const layer = {
    id: 'l1', rev: 0, name: 'T', style: { ...DEFAULT_STYLE, column: 'cat' },
    columns: [{ name: 'cat', type: 'string' }, { name: 'note', type: 'string' }],
    features: [
      { id: 'a', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { cat: 'x', note: '=SUM(A1)' } },
      { id: 'b', geometry: { type: 'Point', coordinates: [3, 4] }, properties: { cat: 'y', note: 'a,"b"' } },
      { id: 'c', geometry: { type: 'Point', coordinates: [3, 4] }, properties: { cat: 'x', note: '' } },
    ],
  };
  it('writes CSV with coordinates, quoting and formula-injection protection', () => {
    const csv = layerToCSV(layer).split('\r\n');
    expect(csv[0]).toBe('cat,note,longitude,latitude');
    expect(csv[1]).toBe("x,'=SUM(A1),1,2");
    expect(csv[2]).toBe('y,"a,""b""",3,4');
  });
  it('writes WKT', () => {
    expect(toWKT({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] })).toBe('POLYGON ((0 0, 1 0, 1 1, 0 0))');
  });
  it('classifies categorical columns by frequency', () => {
    const info = getColorInfo(layer);
    expect(info.type).toBe('categorical');
    expect(info.catList[0]).toBe('x');
    expect(info.bucketCounts).toEqual({ x: 2, y: 1 });
  });
});
