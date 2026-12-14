'use strict';
/**
 * Full-stack API test against a real (in-memory) MongoDB.
 * Skipped automatically when the MongoDB binary can't be downloaded (offline CI, etc.).
 */
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'integration-secret-123456';
const test = require('node:test');
const assert = require('node:assert/strict');

test('API integration (mongodb-memory-server)', async (t) => {
  let mongod;
  try {
    const { MongoMemoryServer } = require('mongodb-memory-server');
    mongod = await MongoMemoryServer.create();
  } catch (err) {
    t.skip(`MongoDB binary unavailable: ${err.message.split('\n')[0]}`);
    return;
  }

  const { env } = require('../src/config/env');
  env.mongoUri = mongod.getUri();
  const { connectDB, disconnectDB } = require('../src/config/db');
  const request = require('supertest');
  const app = require('../src/app');
  const User = require('../src/models/User');
  await connectDB(env.mongoUri);

  try {
    await User.create({ email: 'admin@test.dev', passwordHash: await User.hashPassword('password123'), role: 'admin' });

    const login = await request(app).post('/api/auth/login').send({ email: 'admin@test.dev', password: 'password123' });
    assert.equal(login.status, 200);
    const auth = { Authorization: `Bearer ${login.body.token}` };

    const created = await request(app).post('/api/layers').set(auth).send({ name: 'Test layer' });
    assert.equal(created.status, 201);
    const id = created.body.layer.id;

    const features = Array.from({ length: 5 }, (_, i) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [91.78 + i * 0.001, 22.47] },
      properties: { n: i, 'weird.key': 'x' },
    }));
    const added = await request(app).post(`/api/layers/${id}/features`).set(auth).send({ features });
    assert.equal(added.status, 201);
    assert.equal(added.body.inserted, 5);
    assert.equal(added.body.layer.featureCount, 5);

    const page1 = await request(app).get(`/api/layers/${id}/features?limit=3`);
    assert.equal(page1.body.features.length, 3);
    assert.ok(page1.body.next);
    const page2 = await request(app).get(`/api/layers/${id}/features?limit=3&after=${page1.body.next}`);
    assert.equal(page2.body.features.length, 2);
    assert.equal(page2.body.next, null);

    const fid = page1.body.features[0].id;
    const upd = await request(app).put(`/api/features/${fid}`).set(auth).send({ properties: { n: 99 } });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.feature.properties.n, 99);

    assert.equal((await request(app).delete(`/api/features/${fid}`).set(auth)).status, 204);
    assert.equal((await request(app).get(`/api/layers/${id}`)).body.layer.featureCount, 4);

    assert.equal((await request(app).delete(`/api/layers/${id}`).set(auth)).status, 204);
    assert.equal((await request(app).get(`/api/layers/${id}`)).status, 404);
  } finally {
    await disconnectDB();
    await mongod.stop();
  }
});
