const redis = require('./redis');

const STREAM = 'clicks';
const GROUP = 'analytics';

// Fire-and-forget: never blocks or breaks the redirect
function trackClick(req, code) {
  redis
    .xAdd(
      STREAM,
      '*',
      {
        code,
        ts: String(Date.now()),
        ip: req.ip || '',
        ua: (req.get('user-agent') || '').slice(0, 255),
      },
      { TRIM: { strategy: 'MAXLEN', strategyModifier: '~', threshold: 100000 } } // cap memory
    )
    .catch((err) => console.error('trackClick failed:', err.message));
}

module.exports = { trackClick, STREAM, GROUP };