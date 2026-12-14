'use strict';

const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { ZodError } = require('zod');
const { env } = require('../config/env');
const db = require('../config/db');
const HttpError = require('../utils/HttpError');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Ensure a MongoDB connection exists before touching a model (serverless friendly). */
const withDb = asyncHandler(async (_req, _res, next) => {
  await db.connectDB();
  next();
});

function requireAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new HttpError(401, 'Authentication required'));
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    req.user = { id: payload.sub, role: payload.role, email: payload.email };
    next();
  } catch {
    next(new HttpError(401, 'Session expired or invalid. Please sign in again.'));
  }
}

/** Reads the bearer token when one is sent (so signed-in users are recognised) but lets guests through. */
function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next();
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    req.user = { id: payload.sub, role: payload.role, email: payload.email };
    next();
  } catch {
    next(new HttpError(401, 'Session expired or invalid. Please sign in again.'));
  }
}

/** Guests may create layers (when ALLOW_GUEST_WRITES is on); signed-in users always may. */
function requireCanCreate(req, _res, next) {
  if (req.user || env.allowGuestWrites) return next();
  next(new HttpError(401, 'Authentication required'));
}

/**
 * Write access to an existing layer's content (features, style, columns).
 * - signed-in users: always
 * - guests: only on "open" layers (created without an account) while ALLOW_GUEST_WRITES is on
 */
function assertCanWrite(req, layer) {
  if (req.user) return;
  if (layer && !layer.createdBy && env.allowGuestWrites) return;
  throw new HttpError(401, layer && layer.createdBy ? 'Sign in to change this layer' : 'Authentication required');
}

const requireRole =
  (...roles) =>
  (req, _res, next) =>
    roles.includes(req.user?.role) ? next() : next(new HttpError(403, 'You do not have permission to do that'));

/** Validate and replace req.body/query/params with a zod schema result. */
const validate =
  (schema, source = 'body') =>
  (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) return next(result.error);
    Object.defineProperty(req, source, { value: result.data, writable: true, configurable: true });
    next();
  };

const validObjectId = (req, _res, next) => {
  const id = req.params.id;
  if (!mongoose.isValidObjectId(id)) return next(new HttpError(400, 'Invalid id'));
  next();
};

function notFound(req, _res, next) {
  next(new HttpError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Internal server error';
  let details;

  if (err instanceof ZodError) {
    status = 400;
    message = 'Validation failed';
    details = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  } else if (err.type === 'entity.too.large') {
    status = 413;
    message = 'Request body too large. Upload smaller batches (max ~4 MB per request).';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON body';
  } else if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid identifier';
  } else if (err.code === 11000) {
    status = 409;
    message = 'A record with that value already exists';
  } else if (err.name === 'MongooseServerSelectionError' || err.name === 'MongoNetworkError') {
    status = 503;
    message = 'Database is unreachable. Check MONGODB_URI and Atlas network access.';
  } else if (err.details) {
    details = err.details;
  }

  if (status >= 500) console.error(`[${req.method} ${req.originalUrl}]`, err);
  // Never leak internals of unexpected errors in production; intentional HttpErrors are safe to show.
  const hide = status >= 500 && status !== 503 && env.isProd && !(err instanceof HttpError);
  res.status(status).json({ error: { message: hide ? 'Internal server error' : message, details } });
}

module.exports = { asyncHandler, withDb, optionalAuth, requireCanCreate, assertCanWrite, requireAuth, requireRole, validate, validObjectId, notFound, errorHandler };
