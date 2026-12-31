'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
process.umask(0o077);
const dir = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(dir, 'recruitment.sqlite'));
db.exec(`
  PRAGMA busy_timeout = 5000;
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY, created TEXT DEFAULT CURRENT_TIMESTAMP,
    name TEXT, phone TEXT, email TEXT, message TEXT, interest TEXT,
    source TEXT, medium TEXT, campaign TEXT, content TEXT, landing TEXT, page TEXT,
    stage INTEGER DEFAULT 0, sent TEXT, attempts INTEGER DEFAULT 0, retry INTEGER DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS events (
    day TEXT, event TEXT, source TEXT, medium TEXT, campaign TEXT, content TEXT,
    landing TEXT, page TEXT, interest TEXT, total INTEGER DEFAULT 1,
    PRIMARY KEY (day,event,source,medium,campaign,content,landing,page,interest)
  );
  CREATE TABLE IF NOT EXISTS costs (
    day TEXT, source TEXT, campaign TEXT, amount REAL, PRIMARY KEY(day, source, campaign)
  );
`);
const key = (v, max=48) => typeof v === 'string' && /^[a-z0-9._-]+$/i.test(v) &&
  v.length <= max && !/\d{7}/.test(v) ? v.toLowerCase() : '';
const route = v => typeof v === 'string' && /^\/(?:[a-z0-9-]+\/|blog\/[a-z0-9-]+\.html)?$/.test(v)
  && v.length < 150 && !/\d{7}/.test(v) ? v : '';
function attribution(body) {
  return [key(body.source) || 'unknown', key(body.medium), key(body.campaign),
    key(body.content), route(body.landing), route(body.page)];
}
function record(event, body, interest='info') {
  db.prepare(`INSERT INTO events VALUES(date('now'),?,?,?,?,?,?,?,?,1)
    ON CONFLICT DO UPDATE SET total=total+1`).run(event, ...attribution(body), interest);
}
module.exports = {db, record, attribution, key};
