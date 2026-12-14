'use strict';

const mongoose = require('mongoose');

const columnSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    type: { type: String, enum: ['string', 'number', 'boolean'], default: 'string' },
  },
  { _id: false },
);

const layerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    geometryType: { type: String, enum: ['Point', 'LineString', 'Polygon', 'Mixed'], default: 'Point' },
    columns: { type: [columnSchema], default: [] },
    // Free-form (validated by zod in the route) so the UI can evolve without migrations.
    style: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    visible: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    featureCount: { type: Number, default: 0 },
    bbox: { type: [Number], default: undefined }, // [west, south, east, north]
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, minimize: false },
);

layerSchema.index({ order: 1, createdAt: 1 });

layerSchema.set('toJSON', {
  transform: (_doc, ret) => {
    ret.id = String(ret._id);
    // "open" layers were created without an account and can be edited by anyone
    ret.open = !ret.createdBy;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

module.exports = mongoose.models.Layer || mongoose.model('Layer', layerSchema);
