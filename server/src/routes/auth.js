'use strict';

const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');
const User = require('../models/User');
const { env } = require('../config/env');
const HttpError = require('../utils/HttpError');
const { asyncHandler, validate, requireAuth } = require('../middleware');

const router = express.Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Too many login attempts. Try again in a few minutes.' } },
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(1).max(200),
});

const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: { message: 'Too many sign-up attempts. Try again later.' } },
});

const registerSchema = z.object({
  name: z.string().trim().max(80).optional().default(''),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
});

const signToken = (user) =>
  jwt.sign({ sub: String(user._id), role: user.role, email: user.email }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

// Compared against when the user does not exist, so response time doesn't reveal valid emails.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

router.post(
  '/login',
  loginLimiter,
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select('+passwordHash');
    const ok = user ? await user.verifyPassword(password) : await bcrypt.compare(password, DUMMY_HASH).then(() => false);
    if (!user || !ok) throw new HttpError(401, 'Invalid email or password');

    res.json({ token: signToken(user), user: user.toJSON() });
  }),
);

router.post(
  '/register',
  registerLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    if (!env.allowRegistration) throw new HttpError(403, 'Account creation is disabled');
    const { name, email, password } = req.body;
    if (await User.findOne({ email })) throw new HttpError(409, 'An account with this email already exists');
    // Self-service accounts are always editors; admins are created with the seed script.
    const user = await User.create({ name, email, passwordHash: await User.hashPassword(password), role: 'editor' });
    res.status(201).json({ token: signToken(user), user: user.toJSON() });
  }),
);

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id);
    if (!user) throw new HttpError(401, 'Account no longer exists');
    res.json({ user: user.toJSON() });
  }),
);

module.exports = router;
