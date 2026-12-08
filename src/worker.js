require('dotenv').config();
const db = require('./db');
const { startWorker } = require('./analyticsWorker');

(async () => {
  const stop = await startWorker();
  console.log('Analytics worker running');
  const shutdown = async () => {
    await stop();
    await db.end();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
})();