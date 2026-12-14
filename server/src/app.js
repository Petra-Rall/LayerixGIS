'use strict';

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { env, assertEnv } = require('./config/env');
const { withDb, notFound, errorHandler } = require('./middleware');

assertEnv();

const app = express();

// Vercel / most PaaS sit behind one proxy hop; needed for correct client IPs in rate limiting.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(
  cors({
    origin(origin, cb) {
      // Same-origin requests and non-browser clients send no Origin header.
      if (!origin || env.corsOrigins.includes(origin) || env.corsOrigins.includes('*')) return cb(null, true);
      cb(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  }),
);
// Vercel serverless functions cap request bodies at 4.5 MB; the client uploads in smaller batches.
app.use(express.json({ limit: '4mb' }));

app.use(
  '/api',
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 1500,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { message: 'Too many requests, please slow down.' } },
  }),
);

// Guests can write without an account, so their write requests get a tighter per-IP budget.
const guestWriteLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.method === 'GET' || req.method === 'OPTIONS' || !!req.headers.authorization,
  message: { error: { message: 'Too many changes from this connection. Please wait a few minutes.' } },
});
app.use('/api/layers', guestWriteLimiter);
app.use('/api/features', guestWriteLimiter);

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    time: new Date().toISOString(),
    db: ['disconnected', 'connected', 'connecting', 'disconnecting'][mongoose.connection.readyState] || 'unknown',
  });
});

app.use('/api/auth', withDb, require('./routes/auth'));
app.use('/api/layers', withDb, require('./routes/layers'));
app.use('/api/features', withDb, require('./routes/features'));

app.use('/api', notFound);
app.use(errorHandler);

module.exports = app;
