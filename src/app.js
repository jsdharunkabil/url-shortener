const express = require('express');
const helmet = require('helmet');
const db = require('./db');
const redis = require('./redis');
const { encode } = require('./base62');
const rateLimiter = require('./rateLimiter');
const { trackClick } = require('./analytics');

const app = express();

// Behind a proxy (Render, etc.) req.ip would be the proxy's IP, which would
// rate-limit ALL users together. TRUST_PROXY=1 fixes that in production.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

app.use(helmet());
app.use(express.json());

const CACHE_TTL = Number(process.env.CACHE_TTL_SECONDS || 86400);
const CACHE_ENABLED = process.env.CACHE_ENABLED !== 'false'; // used in Phase 5 benchmarks

function isValidUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

// Never cache a link longer than it's valid
function cacheTtl(expiresAt) {
  if (!expiresAt) return CACHE_TTL;
  const secs = Math.floor((new Date(expiresAt) - Date.now()) / 1000);
  return Math.max(1, Math.min(CACHE_TTL, secs));
}

async function cacheSet(code, url, expiresAt) {
  if (CACHE_ENABLED) await redis.set(`url:${code}`, url, { EX: cacheTtl(expiresAt) });
}

app.get('/health', (req, res) => res.json({ status: 'ok' }));

// ---- Create short URL ----
app.post(
  '/api/shorten',
  rateLimiter({
    capacity: Number(process.env.RATE_LIMIT_CAPACITY || 10),
    refillPerSec: Number(process.env.RATE_LIMIT_REFILL_PER_SEC || 1),
  }),
  async (req, res, next) => {
    try {
      const { url, expiresInDays } = req.body;
      if (!url || !isValidUrl(url)) {
        return res.status(400).json({ error: 'A valid http/https url is required' });
      }

      const { rows } = await db.query("SELECT nextval('url_id_seq') AS id");
      const id = rows[0].id;
      const code = encode(id);
      const expiresAt = expiresInDays
        ? new Date(Date.now() + Number(expiresInDays) * 86400000)
        : null;

      await db.query(
        'INSERT INTO urls (id, code, long_url, expires_at) VALUES ($1, $2, $3, $4)',
        [id, code, url, expiresAt]
      );
      await cacheSet(code, url, expiresAt);

      res.status(201).json({
        code,
        shortUrl: `${process.env.BASE_URL}/${code}`,
        longUrl: url,
        expiresAt,
      });
    } catch (err) {
      next(err);
    }
  }
);

// ---- Stats ----
app.get('/api/stats/:code', async (req, res, next) => {
  try {
    const { code } = req.params;
    const link = await db.query(
      'SELECT code, long_url, created_at FROM urls WHERE code = $1',
      [code]
    );
    if (!link.rows.length) return res.status(404).json({ error: 'Not found' });

    const total = await db.query(
      'SELECT COUNT(*)::int AS total FROM clicks WHERE code = $1',
      [code]
    );
    const daily = await db.query(
      `SELECT to_char(date_trunc('day', clicked_at), 'YYYY-MM-DD') AS day, COUNT(*)::int AS clicks
       FROM clicks
       WHERE code = $1 AND clicked_at > now() - interval '7 days'
       GROUP BY 1 ORDER BY 1`,
      [code]
    );

    res.json({
      code,
      longUrl: link.rows[0].long_url,
      createdAt: link.rows[0].created_at,
      totalClicks: total.rows[0].total,
      last7Days: daily.rows,
    });
  } catch (err) {
    next(err);
  }
});

// ---- Redirect (cache-aside) ----
app.get('/:code', async (req, res, next) => {
  try {
    const { code } = req.params;

    if (CACHE_ENABLED) {
      const cached = await redis.get(`url:${code}`);
      if (cached) {
        trackClick(req, code);
        return res.redirect(302, cached);
      }
    }

    const { rows } = await db.query(
      'SELECT long_url, expires_at FROM urls WHERE code = $1',
      [code]
    );
    if (!rows.length) return res.status(404).json({ error: 'Not found' });

    const { long_url, expires_at } = rows[0];
    if (expires_at && new Date(expires_at) < new Date()) {
      return res.status(410).json({ error: 'Link expired' });
    }

    await cacheSet(code, long_url, expires_at);
    trackClick(req, code);
    res.redirect(302, long_url);
  } catch (err) {
    next(err);
  }
});

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON body' });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

module.exports = app;