require('dotenv').config();
const app = require('./app');
const redis = require('./redis');
const db = require('./db');
const migrate = require('./migrate');
const { startWorker } = require('./analyticsWorker');

const PORT = process.env.PORT || 3000;

async function start() {
  if (process.env.RUN_MIGRATIONS === 'true') await migrate();
  await redis.connect();

  // On free hosting you can't run a separate worker, so optionally run it in-process
  const stopWorker = process.env.WORKER_INLINE === 'true' ? await startWorker() : null;

  const server = app.listen(PORT, () => console.log(`Listening on :${PORT}`));

  const shutdown = () => {
    server.close(async () => {
      if (stopWorker) await stopWorker();
      await redis.quit();
      await db.end();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start().catch((err) => {
  console.error('Failed to start:', err);
  process.exit(1);
});