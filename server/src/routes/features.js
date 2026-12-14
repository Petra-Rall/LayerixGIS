'use strict';

const express = require('express');
const { z } = require('zod');
const Feature = require('../models/Feature');
const Layer = require('../models/Layer');
const HttpError = require('../utils/HttpError');
const {
  normalizeGeometry,
  sanitizeProperties,
  bboxOfGeometries,
  mergeBbox,
  valueType,
} = require('../utils/geojson');
const { asyncHandler, validate, validObjectId, optionalAuth, assertCanWrite } = require('../middleware');

const router = express.Router();

const updateSchema = z
  .object({
    geometry: z.any(),
    properties: z.record(z.any()),
  })
  .partial()
  .refine((b) => b.geometry !== undefined || b.properties !== undefined, 'Provide geometry and/or properties');

router.put(
  '/:id',
  optionalAuth,
  validObjectId,
  validate(updateSchema),
  asyncHandler(async (req, res) => {
    const feature = await Feature.findById(req.params.id);
    if (!feature) throw new HttpError(404, 'Feature not found');
    const layer = await Layer.findById(feature.layer);
    assertCanWrite(req, layer);

    if (req.body.geometry !== undefined) {
      try {
        feature.geometry = normalizeGeometry(req.body.geometry);
      } catch (e) {
        if (typeof e === 'string') throw new HttpError(400, e);
        throw e;
      }
      feature.markModified('geometry');
      if (layer) layer.bbox = mergeBbox(layer.bbox, bboxOfGeometries([feature.geometry]));
    }
    if (req.body.properties !== undefined) {
      feature.properties = sanitizeProperties(req.body.properties);
      feature.markModified('properties');
      if (layer) {
        const known = new Map(layer.columns.map((c) => [c.name, c.type]));
        for (const [k, v] of Object.entries(feature.properties)) {
          if (!known.has(k)) known.set(k, v === null ? 'string' : valueType(v));
        }
        layer.columns = [...known].map(([name, type]) => ({ name, type }));
      }
    }
    await feature.save();
    if (layer) await layer.save();
    res.json({ feature: feature.toGeoJSON() });
  }),
);

router.delete(
  '/:id',
  optionalAuth,
  validObjectId,
  asyncHandler(async (req, res) => {
    const found = await Feature.findById(req.params.id);
    if (!found) throw new HttpError(404, 'Feature not found');
    assertCanWrite(req, await Layer.findById(found.layer));
    const feature = await Feature.findByIdAndDelete(req.params.id);
    if (!feature) throw new HttpError(404, 'Feature not found');
    await Layer.updateOne({ _id: feature.layer, featureCount: { $gt: 0 } }, { $inc: { featureCount: -1 } });
    res.status(204).end();
  }),
);

module.exports = router;
