'use strict';

const isProd = process.env.NODE_ENV === 'production';

const env = {
  isProd,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // Comma separated list of extra origins allowed by CORS (the Vercel deployment is same-origin,
  // so this is only needed when the API is consumed from a different domain).
  // Anyone can create layers and upload files without signing in (they become "open" layers that
  // anyone can add to / edit). Layers created by a signed-in account stay protected. Set
  // ALLOW_GUEST_WRITES=false to require a sign-in for every write.
  // Set ALLOW_REGISTRATION=false to turn off self-service account creation.
  allowRegistration: process.env.ALLOW_REGISTRATION !== 'false',
  allowGuestWrites: process.env.ALLOW_GUEST_WRITES !== 'false',
  corsOrigins: (process.env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:4173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
};

function assertEnv() {
  const problems = [];
  if (!env.jwtSecret || env.jwtSecret.length < 16) {
    if (isProd) problems.push('JWT_SECRET must be set to a random string of at least 16 characters');
    else env.jwtSecret = env.jwtSecret || 'dev-only-insecure-secret-change-me';
  }
  if (problems.length) throw new Error(`Invalid environment: ${problems.join('; ')}`);
}

module.exports = { env, assertEnv };
