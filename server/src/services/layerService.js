'use strict';

const Layer = require('../models/Layer');
const Feature = require('../models/Feature');
const {
  normalizeFeature,
  geometryFamily,
  bboxOfGeometries,
  mergeBbox,
  valueType,
} = require('../utils/geojson');

const MAX_REPORTED_ERRORS = 5;

function mergeGeometryType(existing, incoming) {
  const set = new Set(incoming);
  if (existing && existing !== 'Mixed') set.add(existing);
  if (existing === 'Mixed') return 'Mixed';
  return set.size === 1 ? [...set][0] : 'Mixed';
}

/**
 * Validate + insert features into a layer and keep the layer's cached metadata
 * (featureCount, bbox, columns, geometryType) up to date.
 * Invalid features are skipped and reported rather than failing the whole batch.
 */
async function addFeatures(layer, rawFeatures) {
  const docs = [];
  const errors = [];
  rawFeatures.forEach((raw, index) => {
    const r = normalizeFeature(raw);
    if (r.error) errors.push({ index, error: r.error });
    else docs.push({ layer: layer._id, geometry: r.geometry, properties: r.properties });
  });

  let inserted = [];
  if (docs.length) {
    inserted = await Feature.insertMany(docs, { ordered: false });

    const families = [...new Set(docs.map((d) => geometryFamily(d.geometry.type)))];
    const hadFeatures = layer.featureCount > 0;
    layer.geometryType = hadFeatures
      ? mergeGeometryType(layer.geometryType, families)
      : families.length === 1
        ? families[0]
        : 'Mixed';
    layer.bbox = mergeBbox(layer.bbox, bboxOfGeometries(docs.map((d) => d.geometry)));
    layer.featureCount += docs.length;

    const known = new Map(layer.columns.map((c) => [c.name, c.type]));
    for (const d of docs) {
      for (const [key, val] of Object.entries(d.properties)) {
        if (val === null) {
          if (!known.has(key)) known.set(key, 'string');
          continue;
        }
        const t = valueType(val);
        if (!known.has(key)) known.set(key, t);
        else if (known.get(key) !== t) known.set(key, 'string');
      }
    }
    layer.columns = [...known].map(([name, type]) => ({ name, type }));
    await layer.save();
  }

  return {
    inserted: docs.length,
    skipped: errors.length,
    errors: errors.slice(0, MAX_REPORTED_ERRORS),
    features: inserted.map((f) => f.toGeoJSON()),
  };
}

async function deleteLayer(layerId) {
  await Feature.deleteMany({ layer: layerId });
  await Layer.deleteOne({ _id: layerId });
}

module.exports = { addFeatures, deleteLayer };
