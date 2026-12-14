'use strict';

const mongoose = require('mongoose');

const featureSchema = new mongoose.Schema(
  {
    layer: { type: mongoose.Schema.Types.ObjectId, ref: 'Layer', required: true },
    geometry: { type: mongoose.Schema.Types.Mixed, required: true },
    properties: { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
  },
  { timestamps: true, minimize: false },
);

// Cursor pagination: ?after=<_id> sorted by _id within a layer
featureSchema.index({ layer: 1, _id: 1 });

featureSchema.methods.toGeoJSON = function toGeoJSON() {
  return {
    type: 'Feature',
    id: String(this._id),
    geometry: this.geometry,
    properties: this.properties || {},
  };
};

module.exports = mongoose.models.Feature || mongoose.model('Feature', featureSchema);
