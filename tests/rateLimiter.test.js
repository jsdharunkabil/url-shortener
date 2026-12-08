const express = require('express');
const request = require('supertest');
const redis = require('../src/redis');
const rateLimiter = require('../src/rateLimiter');

const app = express();
app.get('/limited', rateLimiter({ capacity: 3, refillPerSec: 0.1 }), (req, res) =>
  res.json({ ok: true })
);

beforeAll(() => redis.connect());
afterAll(() => redis.quit());
beforeEach(async () => {
  const keys = await redis.keys('rl:*');
  if (keys.length) await redis.del(keys);
});

test('allows up to capacity, then returns 429 with Retry-After', async () => {
  for (let i = 0; i < 3; i++) await request(app).get('/limited').expect(200);
  const res = await request(app).get('/limited');
  expect(res.status).toBe(429);
  expect(res.headers['retry-after']).toBeDefined();
});