'use strict';

const express = require('express');
const mongoose = require('mongoose');
const { z } = require('zod');
const Layer = require('../models/Layer');
const Feature = require('../models/Feature');
const HttpError = require('../utils/HttpError');
const { addFeatures, deleteLayer } = require('../services/layerService');
const { asyncHandler, validate, validObjectId, requireAuth, requireRole, optionalAuth, requireCanCreate, assertCanWrite } = require('../middleware');

const router = express.Router();

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected a #RRGGBB colour');

const styleSchema = z
  .object({
    column: z.string().max(128),
    colormap: z.string().max(32),
    fillColor: hex,
    edgeColor: hex,
    opacity: z.number().min(0).max(1),
    radius: z.number().min(1).max(40),
    weight: z.number().min(0).max(12),
    labelField: z.string().max(128).nullable(),
    showLabels: z.boolean(),
    categoryActive: z.record(z.boolean()),
  })
  .partial()
  .strict();

const columnSchema = z.object({
  name: z.string().trim().min(1).max(128).regex(/^[^.$]/, 'Column names cannot start with "$" or contain "."'),
  type: z.enum(['string', 'number', 'boolean']).default('string'),
});

const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).optional(),
  geometryType: z.enum(['Point', 'LineString', 'Polygon', 'Mixed']).optional(),
  columns: z.array(columnSchema).max(200).optional(),
  style: styleSchema.optional(),
});

const patchSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(1000),
    visible: z.boolean(),
    order: z.number().int(),
    style: styleSchema,
    addColumns: z.array(columnSchema).max(50),
  })
  .partial()
  .strict();

const featuresBodySchema = z.object({
  features: z.array(z.any()).min(1).max(2000),
});

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(5000).default(2000),
  after: z.string().optional(),
});

/* ------------------------------ layers ------------------------------ */

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const layers = await Layer.find().sort({ order: 1, createdAt: 1 });
    res.json({ layers: layers.map((l) => l.toJSON()) });
  }),
);

router.post(
  '/',
  optionalAuth,
  requireCanCreate,
  validate(createSchema),
  asyncHandler(async (req, res) => {
    const last = await Layer.findOne().sort({ order: -1 }).select('order');
    const layer = await Layer.create({ ...req.body, order: (last?.order ?? -1) + 1, ...(req.user ? { createdBy: req.user.id } : {}) });
    res.status(201).json({ layer: layer.toJSON() });
  }),
);

router.get(
  '/:id',
  validObjectId,
  asyncHandler(async (req, res) => {
    const layer = await Layer.findById(req.params.id);
    if (!layer) throw new HttpError(404, 'Layer not found');
    res.json({ layer: layer.toJSON() });
  }),
);

router.patch(
  '/:id',
  optionalAuth,
  validObjectId,
  validate(patchSchema),
  asyncHandler(async (req, res) => {
    const layer = await Layer.findById(req.params.id);
    if (!layer) throw new HttpError(404, 'Layer not found');
    assertCanWrite(req, layer);
    const { style, addColumns, ...rest } = req.body;

    Object.assign(layer, rest);
    if (style) {
      layer.style = { ...(layer.style || {}), ...style };
      layer.markModified('style');
    }
    if (addColumns) {
      const names = new Set(layer.columns.map((c) => c.name));
      for (const c of addColumns) if (!names.has(c.name)) layer.columns.push(c);
    }
    await layer.save();
    res.json({ layer: layer.toJSON() });
  }),
);

router.delete(
  '/:id',
  requireAuth,
  requireRole('admin'),
  validObjectId,
  asyncHandler(async (req, res) => {
    const layer = await Layer.findById(req.params.id);
    if (!layer) throw new HttpError(404, 'Layer not found');
    await deleteLayer(layer._id);
    res.status(204).end();
  }),
);

/* ----------------------------- features ----------------------------- */

// Cursor pagination keeps every response well under Vercel's 4.5 MB payload limit.
router.get(
  '/:id/features',
  validObjectId,
  validate(listQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { limit, after } = req.query;
    if (after && !mongoose.isValidObjectId(after)) throw new HttpError(400, 'Invalid cursor');
    const filter = { layer: req.params.id };
    if (after) filter._id = { $gt: after };

    const docs = await Feature.find(filter).sort({ _id: 1 }).limit(limit + 1);
    const hasMore = docs.length > limit;
    const page = hasMore ? docs.slice(0, limit) : docs;
    res.json({
      type: 'FeatureCollection',
      features: page.map((d) => d.toGeoJSON()),
      next: hasMore ? String(page[page.length - 1]._id) : null,
    });
  }),
);

router.post(
  '/:id/features',
  optionalAuth,
  validObjectId,
  validate(featuresBodySchema),
  asyncHandler(async (req, res) => {
    const layer = await Layer.findById(req.params.id);
    if (!layer) throw new HttpError(404, 'Layer not found');
    assertCanWrite(req, layer);
    const result = await addFeatures(layer, req.body.features);
    if (!result.inserted) throw new HttpError(400, 'No valid features in request', result.errors);
    res.status(201).json({ ...result, layer: layer.toJSON() });
  }),
);

module.exports = router;
