'use strict';

/**
 * Seed script:  npm run seed [-- --reset] [-- --no-sample]
 *  - creates / updates the admin account from ADMIN_EMAIL + ADMIN_PASSWORD
 *  - imports sample-data/shaheed_minar_points.geojson as a layer (skipped if it already exists)
 * Safe to run repeatedly. Works against local MongoDB or Atlas (whatever MONGODB_URI points to).
 */
const fs = require('fs');
const path = require('path');
const { connectDB, disconnectDB } = require('../src/config/db');
const User = require('../src/models/User');
const Layer = require('../src/models/Layer');
const { addFeatures, deleteLayer } = require('../src/services/layerService');

const args = new Set(process.argv.slice(2));
const SAMPLE = path.resolve(__dirname, '../../sample-data/shaheed_minar_points.geojson');
const LAYER_NAME = 'Shaheed Minar Points';

async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) {
    console.warn('! ADMIN_EMAIL / ADMIN_PASSWORD not set - skipping admin user');
    return null;
  }
  if (password.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters');
  const passwordHash = await User.hashPassword(password);
  const user = await User.findOneAndUpdate(
    { email },
    { $set: { passwordHash, role: 'admin', name: process.env.ADMIN_NAME || 'Administrator' } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  console.log(`✓ admin user ready: ${email}`);
  return user;
}

async function seedSampleLayer(user) {
  if (args.has('--no-sample')) return;
  const existing = await Layer.findOne({ name: LAYER_NAME });
  if (existing && !args.has('--reset')) {
    console.log(`• layer "${LAYER_NAME}" already exists (${existing.featureCount} features) - use --reset to re-import`);
    return;
  }
  if (existing) await deleteLayer(existing._id);

  const gj = JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
  const layer = await Layer.create({
    name: LAYER_NAME,
    description: 'GPS points of the Shaheed Minar, University of Chittagong',
    createdBy: user?._id,
    order: 0,
    style: {
      column: 'Category',
      colormap: 'tab10',
      fillColor: '#4f8ef7',
      edgeColor: '#000000',
      opacity: 0.85,
      radius: 6,
      weight: 1,
      labelField: 'Point_Name',
      showLabels: false,
    },
  });

  let inserted = 0;
  for (let i = 0; i < gj.features.length; i += 500) {
    const fresh = await Layer.findById(layer._id);
    const res = await addFeatures(fresh, gj.features.slice(i, i + 500));
    inserted += res.inserted;
  }
  console.log(`✓ imported ${inserted} features into "${LAYER_NAME}"`);
}

(async () => {
  try {
    await connectDB();
    const user = await seedAdmin();
    await seedSampleLayer(user);
    console.log('Done.');
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
})();
