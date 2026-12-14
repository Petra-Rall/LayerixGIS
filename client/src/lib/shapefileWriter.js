import { zipSync, strToU8 } from 'fflate';
import { FAMILY } from './geo';

const PRJ_WGS84 =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

const SHAPE_TYPE = { Point: 1, MultiPoint: 8, LineString: 3, Polygon: 5 };
const encoder = new TextEncoder();

/* ------------------------------ geometry ------------------------------ */

const ringArea = (r) => {
  let a = 0;
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return a / 2; // > 0 counter-clockwise
};
// ESRI: outer rings clockwise, holes counter-clockwise
const orient = (ring, clockwise) => ((ringArea(ring) < 0) === clockwise ? ring : [...ring].reverse());

function partsOf(geom, family) {
  switch (geom.type) {
    case 'Point':
      return [[geom.coordinates]];
    case 'MultiPoint':
      return [geom.coordinates];
    case 'LineString':
      return [geom.coordinates];
    case 'MultiLineString':
      return geom.coordinates;
    case 'Polygon':
      return geom.coordinates.map((r, i) => orient(r, i === 0));
    case 'MultiPolygon':
      return geom.coordinates.flatMap((poly) => poly.map((r, i) => orient(r, i === 0)));
    default:
      return family ? [] : [];
  }
}

function bboxOf(parts) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const part of parts) for (const [x, y] of part) {
    if (x < w) w = x;
    if (x > e) e = x;
    if (y < s) s = y;
    if (y > n) n = y;
  }
  return [w, s, e, n];
}

function encodeRecord(geom, shapeType) {
  if (!geom) {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setInt32(0, 0, true);
    return b;
  }
  const parts = partsOf(geom);
  const points = parts.flat();
  if (shapeType === 1) {
    const b = new Uint8Array(20);
    const dv = new DataView(b.buffer);
    dv.setInt32(0, 1, true);
    dv.setFloat64(4, points[0][0], true);
    dv.setFloat64(12, points[0][1], true);
    return b;
  }
  const box = bboxOf(parts);
  if (shapeType === 8) {
    const b = new Uint8Array(4 + 32 + 4 + 16 * points.length);
    const dv = new DataView(b.buffer);
    dv.setInt32(0, 8, true);
    box.forEach((v, i) => dv.setFloat64(4 + i * 8, v, true));
    dv.setInt32(36, points.length, true);
    points.forEach((p, i) => {
      dv.setFloat64(40 + i * 16, p[0], true);
      dv.setFloat64(48 + i * 16, p[1], true);
    });
    return b;
  }
  // PolyLine / Polygon
  const b = new Uint8Array(4 + 32 + 8 + 4 * parts.length + 16 * points.length);
  const dv = new DataView(b.buffer);
  dv.setInt32(0, shapeType, true);
  box.forEach((v, i) => dv.setFloat64(4 + i * 8, v, true));
  dv.setInt32(36, parts.length, true);
  dv.setInt32(40, points.length, true);
  let idx = 0;
  parts.forEach((p, i) => {
    dv.setInt32(44 + i * 4, idx, true);
    idx += p.length;
  });
  let off = 44 + 4 * parts.length;
  for (const p of points) {
    dv.setFloat64(off, p[0], true);
    dv.setFloat64(off + 8, p[1], true);
    off += 16;
  }
  return b;
}

function writeHeader(dv, lengthWords, shapeType, box) {
  dv.setInt32(0, 9994, false);
  dv.setInt32(24, lengthWords, false);
  dv.setInt32(28, 1000, true);
  dv.setInt32(32, shapeType, true);
  box.forEach((v, i) => dv.setFloat64(36 + i * 8, v, true)); // xmin ymin xmax ymax (z/m stay 0)
}

export function buildShpShx(geometries, shapeType) {
  const contents = geometries.map((g) => encodeRecord(g, shapeType));
  const shpLen = 100 + contents.reduce((s, c) => s + 8 + c.length, 0);
  const shp = new Uint8Array(shpLen);
  const shx = new Uint8Array(100 + 8 * contents.length);
  const shpDv = new DataView(shp.buffer);
  const shxDv = new DataView(shx.buffer);

  const allParts = geometries.filter(Boolean).flatMap((g) => partsOf(g));
  const box = allParts.length ? bboxOf(allParts) : [0, 0, 0, 0];
  writeHeader(shpDv, shpLen / 2, shapeType, box);
  writeHeader(shxDv, shx.length / 2, shapeType, box);

  let off = 100;
  contents.forEach((c, i) => {
    shpDv.setInt32(off, i + 1, false);
    shpDv.setInt32(off + 4, c.length / 2, false);
    shp.set(c, off + 8);
    shxDv.setInt32(100 + i * 8, off / 2, false);
    shxDv.setInt32(104 + i * 8, c.length / 2, false);
    off += 8 + c.length;
  });
  return { shp, shx };
}

/* -------------------------------- DBF -------------------------------- */

function truncateBytes(bytes, max) {
  if (bytes.length <= max) return bytes;
  let end = max;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--; // don't split a UTF-8 character
  return bytes.slice(0, end);
}

export function dbfFieldNames(names) {
  const used = new Set();
  const map = [];
  for (const original of names) {
    let base = original.normalize('NFKD').replace(/[^\w]/g, '_').slice(0, 10) || 'FIELD';
    let name = base;
    for (let i = 1; used.has(name.toUpperCase()); i++) {
      const suffix = `_${i}`;
      name = base.slice(0, 10 - suffix.length) + suffix;
    }
    used.add(name.toUpperCase());
    map.push({ original, name });
  }
  return map;
}

export function buildDbf(rows, columnNames) {
  const fields = dbfFieldNames(columnNames).map(({ original, name }) => {
    const values = rows.map((r) => r[original]);
    const present = values.filter((v) => v !== null && v !== undefined && v !== '');
    const allNum = present.length > 0 && present.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e10);
    const allBool = present.length > 0 && present.every((v) => typeof v === 'boolean');
    if (allNum) {
      const ints = present.every(Number.isInteger);
      const width = ints ? Math.min(18, Math.max(1, ...present.map((v) => String(v).length))) : 19;
      return { original, name, type: 'N', length: width, decimals: ints ? 0 : 8 };
    }
    if (allBool) return { original, name, type: 'L', length: 1, decimals: 0 };
    const maxBytes = Math.max(1, ...present.map((v) => encoder.encode(String(v)).length));
    return { original, name, type: 'C', length: Math.min(254, maxBytes), decimals: 0 };
  });

  const headerLen = 32 + 32 * fields.length + 1;
  const recLen = 1 + fields.reduce((s, f) => s + f.length, 0);
  const out = new Uint8Array(headerLen + recLen * rows.length + 1);
  const dv = new DataView(out.buffer);
  const now = new Date();
  out[0] = 0x03;
  out[1] = now.getFullYear() - 1900;
  out[2] = now.getMonth() + 1;
  out[3] = now.getDate();
  dv.setUint32(4, rows.length, true);
  dv.setUint16(8, headerLen, true);
  dv.setUint16(10, recLen, true);

  fields.forEach((f, i) => {
    const o = 32 + i * 32;
    out.set(encoder.encode(f.name), o);
    out[o + 11] = f.type.charCodeAt(0);
    out[o + 16] = f.length;
    out[o + 17] = f.decimals;
  });
  out[32 + 32 * fields.length] = 0x0d;

  rows.forEach((row, r) => {
    let o = headerLen + r * recLen;
    out[o++] = 0x20;
    for (const f of fields) {
      const v = row[f.original];
      const cell = out.subarray(o, o + f.length);
      cell.fill(0x20);
      if (v !== null && v !== undefined && v !== '') {
        if (f.type === 'N') {
          const txt = (f.decimals ? Number(v).toFixed(f.decimals) : String(Math.trunc(Number(v)))).slice(0, f.length);
          cell.set(encoder.encode(txt.padStart(f.length, ' ')));
        } else if (f.type === 'L') {
          cell[0] = v ? 0x54 : 0x46;
        } else {
          const bytes = truncateBytes(encoder.encode(String(v)), f.length);
          cell.set(bytes);
        }
      } else if (f.type === 'L') {
        cell[0] = 0x3f;
      }
      o += f.length;
    }
  });
  out[out.length - 1] = 0x1a;
  return { dbf: out, fields };
}

/* ------------------------------- public ------------------------------- */

const safe = (s) => String(s).replace(/[^\p{L}\p{N}._-]+/gu, '_').replace(/^_+|_+$/g, '') || 'layer';

/**
 * Build a zipped ESRI shapefile (.shp .shx .dbf .prj .cpg) from GeoJSON-like features.
 * Mixed-geometry layers are split into one shapefile per geometry type, as the format requires.
 * @returns {{ zip: Uint8Array, files: string[] }}
 */
export function featuresToShapefileZip(layerName, features, columnNames) {
  const base = safe(layerName);
  const valid = features.filter((f) => f.geometry && FAMILY[f.geometry.type]);
  if (!valid.length) throw new Error('This layer has no geometries to export.');

  const groups = { Point: [], LineString: [], Polygon: [] };
  valid.forEach((f) => groups[FAMILY[f.geometry.type]].push(f));
  const present = Object.entries(groups).filter(([, v]) => v.length);
  const suffix = { Point: '_points', LineString: '_lines', Polygon: '_polygons' };

  const names = columnNames?.length ? columnNames : [...new Set(valid.flatMap((f) => Object.keys(f.properties || {})))];
  const entries = {};
  const notes = [];

  for (const [family, feats] of present) {
    const name = present.length > 1 ? base + suffix[family] : base;
    const multiPoint = family === 'Point' && feats.some((f) => f.geometry.type === 'MultiPoint');
    const shapeType = multiPoint ? SHAPE_TYPE.MultiPoint : SHAPE_TYPE[family];
    const { shp, shx } = buildShpShx(feats.map((f) => f.geometry), shapeType);
    const { dbf, fields } = buildDbf(feats.map((f) => f.properties || {}), names);
    entries[`${name}.shp`] = shp;
    entries[`${name}.shx`] = shx;
    entries[`${name}.dbf`] = dbf;
    entries[`${name}.prj`] = strToU8(PRJ_WGS84);
    entries[`${name}.cpg`] = strToU8('UTF-8');
    fields.filter((f) => f.name !== f.original).forEach((f) => notes.push(`${f.original} -> ${f.name}`));
  }
  if (notes.length) {
    entries['field_name_mapping.txt'] = strToU8(`Shapefile field names are limited to 10 characters.\n\n${[...new Set(notes)].join('\n')}\n`);
  }
  return { zip: zipSync(entries, { level: 6 }), files: Object.keys(entries) };
}
