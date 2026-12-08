const redis = require('./redis');
const db = require('./db');
const { STREAM, GROUP } = require('./analytics');

async function flush(messages) {
  const ids = [], codes = [], times = [], ips = [], uas = [];
  for (const { id, message } of messages) {
    ids.push(id);
    codes.push(message.code);
    times.push(new Date(Number(message.ts)).toISOString());
    ips.push(message.ip);
    uas.push(message.ua);
  }
  // One batched insert; ON CONFLICT makes redelivered events harmless
  await db.query(
    `INSERT INTO clicks (event_id, code, clicked_at, ip, user_agent)
     SELECT * FROM unnest($1::text[], $2::text[], $3::timestamptz[], $4::text[], $5::text[])
     ON CONFLICT (event_id) DO NOTHING`,
    [ids, codes, times, ips, uas]
  );
}

async function startWorker(consumer = process.env.CONSUMER_NAME || 'worker-1') {
  // Blocking reads need their own connection
  const client = redis.duplicate();
  client.on('error', (e) => console.error('Worker redis error:', e.message));
  await client.connect();

  try {
    await client.xGroupCreate(STREAM, GROUP, '0', { MKSTREAM: true });
  } catch (e) {
    if (!e.message.includes('BUSYGROUP')) throw e; // group already exists = fine
  }

  let running = true;

  const loop = (async () => {
    let id = '0'; // first re-process anything we read but never acked, then switch to '>' (new)
    while (running) {
      try {
        const res = await client.xReadGroup(
          GROUP, consumer, { key: STREAM, id }, { COUNT: 100, BLOCK: 1000 }
        );
        const messages = res?.[0]?.messages ?? [];
        if (messages.length === 0) {
          if (id === '0') id = '>';
          continue;
        }
        await flush(messages);
        await client.xAck(STREAM, GROUP, messages.map((m) => m.id));
      } catch (e) {
        console.error('Worker error:', e.message);
        await new Promise((r) => setTimeout(r, 1000)); // back off, then retry
      }
    }
  })();

  return async function stop() {
    running = false;
    await loop;
    await client.quit();
  };
}

module.exports = { startWorker };