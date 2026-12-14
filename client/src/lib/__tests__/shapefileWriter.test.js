import { describe, it, expect } from 'vitest';
import { unzipSync } from 'fflate';
import shp from 'shpjs';
import { featuresToShapefileZip, dbfFieldNames } from '../shapefileWriter';

const pt = (x, y, props) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [x, y] }, properties: props });

describe('shapefile writer round-trip (read back with shpjs)', () => {
  it('writes points with mixed attribute types', async () => {
    const feats = [pt(91.7865, 22.471, { Name: 'Shahid Minar', Id: 7, Elev: 12.5, Active: true }), pt(91.79, 22.47, { Name: 'বিজয় ৭১', Id: 8, Elev: null, Active: false })];
    const { zip, files } = featuresToShapefileZip('My Layer', feats, ['Name', 'Id', 'Elev', 'Active']);
    expect(files).toEqual(expect.arrayContaining(['My_Layer.shp', 'My_Layer.shx', 'My_Layer.dbf', 'My_Layer.prj', 'My_Layer.cpg']));
    const out = await shp(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
    expect(out.features).toHaveLength(2);
    expect(out.features[0].geometry.coordinates[0]).toBeCloseTo(91.7865, 6);
    expect(out.features[0].properties).toMatchObject({ Name: 'Shahid Minar', Id: 7, Elev: 12.5 });
    expect(out.features[1].properties.Name).toBe('বিজয় ৭১');
  });

  it('writes polygons with holes and lines, splitting mixed layers per geometry type', async () => {
    const poly = { type: 'Feature', properties: { a: 1 }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]], [[2, 2], [4, 2], [4, 4], [2, 4], [2, 2]]] } };
    const line = { type: 'Feature', properties: { a: 2 }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1], [2, 0]] } };
    const { zip, files } = featuresToShapefileZip('mix', [poly, line], ['a']);
    expect(files.filter((f) => f.endsWith('.shp')).sort()).toEqual(['mix_lines.shp', 'mix_polygons.shp']);
    const out = await shp(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength));
    const list = Array.isArray(out) ? out : [out];
    const polys = list.find((l) => l.features[0].geometry.type.includes('Polygon'));
    expect(polys.features[0].geometry.coordinates).toHaveLength(2); // outer + hole preserved
    const lines = list.find((l) => l.features[0].geometry.type === 'LineString');
    expect(lines.features[0].geometry.coordinates).toHaveLength(3);
  });

  it('keeps a valid zip structure and truncates field names uniquely', () => {
    expect(dbfFieldNames(['A_very_long_column_one', 'A_very_long_column_two']).map((f) => f.name)).toEqual(['A_very_lon', 'A_very_l_1']);
    const { zip } = featuresToShapefileZip('x', [pt(1, 2, { A_very_long_column_one: 'v' })], ['A_very_long_column_one']);
    expect(Object.keys(unzipSync(zip))).toContain('field_name_mapping.txt');
  });

  it('throws for layers without geometry', () => {
    expect(() => featuresToShapefileZip('x', [{ type: 'Feature', geometry: null, properties: {} }], [])).toThrow();
  });
});
