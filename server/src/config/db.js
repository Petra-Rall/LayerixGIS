'use strict';

const mongoose = require('mongoose');
const { env } = require('./env');
const HttpError = require('../utils/HttpError');

mongoose.set('strictQuery', true);

// Serverless functions are frozen/reused between invocations. Cache the connection on `global`
// so warm invocations re-use it instead of opening a new pool every request.
const cache = global.__layerixgisMongoose || (global.__layerixgisMongoose = { conn: null, promise: null });

async function connectDB(uri = env.mongoUri) {
  if (cache.conn && mongoose.connection.readyState === 1) return cache.conn;
  if (!uri) throw new HttpError(500, 'MONGODB_URI is not configured on the server');

  if (!cache.promise) {
    cache.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 8000,
        maxPoolSize: 10,
      })
      .catch((err) => {
        cache.promise = null;
        throw err;
      });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}

async function disconnectDB() {
  cache.conn = null;
  cache.promise = null;
  await mongoose.disconnect();
}

module.exports = { connectDB, disconnectDB };
