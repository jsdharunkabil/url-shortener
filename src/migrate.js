const fs = require('fs');
const path = require('path');
const db = require('./db');

// schema.sql is fully idempotent (IF NOT EXISTS), so it's safe to run on every boot
module.exports = async function migrate() {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  await db.query(sql);
};