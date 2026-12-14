'use strict';

/**
 * Long-running server entry (local development, Docker, Render, Railway, VPS...).
 * On Vercel the Express app is served through api/index.js instead.
 */
const path = require('path');
const fs = require('fs');
const express = require('express');
const app = require('./app');
const { env } = require('./config/env');
const { connectDB } = require('./config/db');

const dist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(path.join(dist, 'index.html'))) {
  // Serve the built SPA when present (npm run build && npm start)
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

connectDB()
  .then(() => {
    app.listen(env.port, () => console.log(`WebGIS API listening on http://localhost:${env.port}`));
  })
  .catch((err) => {
    console.error('Failed to connect to MongoDB:', err.message);
    process.exit(1);
  });
