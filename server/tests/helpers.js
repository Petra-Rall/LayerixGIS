'use strict';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-test-secret-123';

const jwt = require('jsonwebtoken');
const db = require('../src/config/db');

// Unit tests never touch a real database
db.connectDB = async () => {};

const token = (role = 'admin') => jwt.sign({ sub: '507f1f77bcf86cd799439011', role, email: 't@t.dev' }, process.env.JWT_SECRET);

module.exports = { token };
