'use strict';

// Vercel serverless entry point. vercel.json rewrites every /api/* request to this function and
// Express then does its own routing using the original URL.
module.exports = require('../server/src/app');
