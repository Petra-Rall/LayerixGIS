import { uid, FAMILY } from './geo';

const LAT_RE = /^(lat|latitude|lat_dd|y|y_coord|ycoord|northing)$/i;
const LON_RE = /^(lon|lng|long|longitude|lon_dd|x|x_coord|xcoord|easting)$/i;

/** MongoDB-safe property key (kept identical to the server-side sanitiser). */
export const cleanKey = (k) => String(k).replace(/\./g, '_').replace(/^\$/, '_').trim().slice(0, 128);

function cleanProps(props) {
  const out = {};
  if (!props || typeof props !== 'object') return out;
  for (const [k, v] of Object.entries(props)) {
    const key = cleanKey(k);
    if (!key) continue;
    if (v instanceof Date) out[key] = v.toISOString();
    else if (v !== null && typeof v === 'object') out[key] = JSON.stringify(v);
    else if (typeof v === 'number' && !Number.isFinite(v)) out[key] = null;
    else out[key] = v === undefined ? null : v;
  }
  return out;
}

function eachPosition(geom, fn) {
  const walk = (c) => (typeof c[0] === 'number' ? fn(c) : c.forEach(walk));
  walk(geom.coordinates);
}

/**
 * Accepts FeatureCollection | Feature | Geometry | array of those and returns a clean
 * FeatureCollection whose features all have a stable `id`.
 */
export function normalizeGeojson(input) {
  let raw;
  if (!input) throw new Error('The file is empty.');
  if (input.type === 'FeatureCollection') raw = input.features || [];
  else if (input.type === 'Feature') raw = [input];
  else if (input.type && input.coordinates) raw = [{ type: 'Feature', geometry: input, properties: {} }];
  else if (Array.isArray(input)) raw = input.flatMap((g) => normalizeGeojson(g).features);
  else throw new Error('Not a valid GeoJSON / shapefile structure.');

  const features = [];
  let dropped = 0;
  for (const f of raw) {
    const props = cleanProps(f.properties);
    const geoms = f.geometry?.type === 'GeometryCollection' ? f.geometry.geometries : [f.geometry];
    for (const g of geoms) {
      if (!g || !FAMILY[g.type] || !g.coordinates) {
        dropped++;
        continue;
      }
      features.push({ type: 'Feature', id: uid(), geometry: g, properties: { ...props } });
    }
  }
  if (!features.length) throw new Error('No usable geometries found in the file.');

  let projected = false;
  for (const f of features) {
    eachPosition(f.geometry, ([x, y]) => {
      if (Math.abs(x) > 180 || Math.abs(y) > 90) projected = true;
    });
    if (projected) break;
  }
  if (projected) {
    throw new Error(
      'Coordinates are outside longitude/latitude range, so the data looks projected. Upload the shapefile as a .zip that includes its .prj (it will be reprojected automatically) or convert to WGS84 first.',
    );
  }
  return { type: 'FeatureCollection', features, dropped };
}

/** Rows (array of plain objects) -> point FeatureCollection using lat/lon column detection. */
export function rowsToPoints(rows, fields) {
  const latKey = fields.find((f) => LAT_RE.test(String(f).trim()));
  const lonKey = fields.find((f) => LON_RE.test(String(f).trim()));
  if (!latKey || !lonKey) {
    throw new Error(
      `Could not find coordinate columns. Name them "latitude"/"longitude" (or lat/lon, lng, x/y). Found: ${fields.join(', ')}`,
    );
  }
  const features = [];
  let skipped = 0;
  for (const row of rows) {
    const lat = Number(row[latKey]);
    const lon = Number(row[lonKey]);
    if (row[latKey] === null || row[lonKey] === null || row[latKey] === '' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      skipped++;
      continue;
    }
    features.push({ type: 'Feature', id: uid(), geometry: { type: 'Point', coordinates: [lon, lat] }, properties: cleanProps(row) });
  }
  if (!features.length) throw new Error('No rows with valid coordinates were found.');
  return { type: 'FeatureCollection', features, dropped: skipped };
}

const baseName = (n) => n.replace(/\.[^/.]+$/, '');
const ext = (n) => (n.split('.').pop() || '').toLowerCase();

async function parseCsv(file) {
  const Papa = (await import('papaparse')).default;
  const text = (await file.text()).replace(/^﻿/, '');
  const res = Papa.parse(text, { header: true, dynamicTyping: true, skipEmptyLines: 'greedy' });
  if (!res.meta.fields?.length) throw new Error('CSV has no header row.');
  return rowsToPoints(res.data, res.meta.fields);
}

async function parseXlsx(file) {
  const { readSheet } = await import('read-excel-file/browser');
  const rows = await readSheet(file);
  if (rows.length < 2) throw new Error('The spreadsheet has no data rows.');
  const fields = rows[0].map((h, i) => (h === null || h === undefined || h === '' ? `column_${i + 1}` : String(h)));
  const objs = rows.slice(1).map((r) => Object.fromEntries(fields.map((f, i) => [f, r[i] ?? null])));
  return rowsToPoints(objs, fields);
}

/**
 * Turn user supplied files into layers.
 * Supports: .zip shapefile, loose .shp/.dbf/.prj/.cpg, .geojson/.json, .csv, .xlsx
 * @returns {Promise<{layers: {name: string, geojson: object}[], errors: string[]}>}
 */
export async function parseFiles(files) {
  const layers = [];
  const errors = [];
  const push = (name, fc) => layers.push({ name, geojson: fc });
  const attempt = async (label, fn) => {
    try {
      await fn();
    } catch (e) {
      errors.push(`${label}: ${e.message || e}`);
    }
  };

  const parts = {};
  for (const file of files) {
    const e = ext(file.name);
    if (e === 'geojson' || e === 'json') {
      await attempt(file.name, async () => push(baseName(file.name), normalizeGeojson(JSON.parse(await file.text()))));
    } else if (e === 'zip') {
      await attempt(file.name, async () => {
        const shp = (await import('shpjs')).default;
        const res = await shp(await file.arrayBuffer());
        const list = Array.isArray(res) ? res : [res];
        list.forEach((g, i) => push(list.length > 1 ? g.fileName || `${baseName(file.name)}_${i + 1}` : baseName(file.name), normalizeGeojson(g)));
      });
    } else if (e === 'csv' || e === 'tsv' || e === 'txt') {
      await attempt(file.name, async () => push(baseName(file.name), await parseCsv(file)));
    } else if (e === 'xlsx') {
      await attempt(file.name, async () => push(baseName(file.name), await parseXlsx(file)));
    } else if (e === 'xls') {
      errors.push(`${file.name}: legacy .xls is not supported - save it as .xlsx or .csv`);
    } else if (['shp', 'dbf', 'prj', 'cpg', 'shx'].includes(e)) {
      const b = baseName(file.name);
      (parts[b] ||= {})[e] = file;
    } else {
      errors.push(`${file.name}: unsupported file type`);
    }
  }

  for (const [name, g] of Object.entries(parts)) {
    if (!g.shp) {
      errors.push(`${name}: a .shp file is required (found ${Object.keys(g).join(', ')})`);
      continue;
    }
    await attempt(name, async () => {
      const shp = (await import('shpjs')).default;
      const input = { shp: await g.shp.arrayBuffer() };
      if (g.dbf) input.dbf = await g.dbf.arrayBuffer();
      if (g.prj) input.prj = await g.prj.text();
      if (g.cpg) input.cpg = await g.cpg.text();
      push(name, normalizeGeojson(await shp(input)));
    });
  }
  return { layers, errors };
}
