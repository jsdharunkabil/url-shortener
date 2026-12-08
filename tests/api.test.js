const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const redis = require('../src/redis');
const migrate = require('../src/migrate');
const { startWorker } = require('../src/analyticsWorker');

beforeAll(async () => {
  await migrate();
  await redis.connect();
});
afterAll(async () => {
  await redis.quit();
  await db.end();
});

describe('POST /api/shorten', () => {
  test('creates a short link', async () => {
    const res = await request(app).post('/api/shorten').send({ url: 'https://example.com' });
    expect(res.status).toBe(201);
    expect(res.body.code).toBeDefined();
    expect(res.body.longUrl).toBe('https://example.com');
  });

  test('rejects invalid URLs', async () => {
    const res = await request(app).post('/api/shorten').send({ url: 'javascript:alert(1)' });
    expect(res.status).toBe(400);
  });
});

describe('GET /:code', () => {
  test('redirects with 302', async () => {
    const { body } = await request(app).post('/api/shorten').send({ url: 'https://example.com/a' });
    const res = await request(app).get(`/${body.code}`);
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('https://example.com/a');
  });

  test('returns 404 for unknown code', async () => {
    const res = await request(app).get('/doesNotExist');
    expect(res.status).toBe(404);
  });

  test('returns 410 for expired link', async () => {
    await db.query('DELETE FROM urls WHERE code = $1', ['expired1']);
    await db.query(
      `INSERT INTO urls (id, code, long_url, expires_at)
       VALUES (nextval('url_id_seq'), 'expired1', 'https://example.com', now() - interval '1 day')`
    );
    await redis.del('url:expired1');
    const res = await request(app).get('/expired1');
    expect(res.status).toBe(410);
  });
});

describe('analytics', () => {
  test('redirect -> stream -> worker -> stats (end to end)', async () => {
    const stop = await startWorker('test-worker');
    const { body } = await request(app).post('/api/shorten').send({ url: 'https://example.org' });
    await request(app).get(`/${body.code}`).expect(302);

    let total = 0;
    for (let i = 0; i < 20 && total < 1; i++) {
      await new Promise((r) => setTimeout(r, 250));
      const stats = await request(app).get(`/api/stats/${body.code}`);
      total = stats.body.totalClicks;
    }
    await stop();
    expect(total).toBe(1);
  });

  test('stats for unknown code returns 404', async () => {
    const res = await request(app).get('/api/stats/nope');
    expect(res.status).toBe(404);
  });
});