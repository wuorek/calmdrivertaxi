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
  CREATE TABLE IF NOT EXISTS blocked (
    day TEXT, reason TEXT, total INTEGER DEFAULT 1, PRIMARY KEY(day, reason)
  );
  CREATE TABLE IF NOT EXISTS costs (
    day TEXT, source TEXT, campaign TEXT, amount REAL, PRIMARY KEY(day, source, campaign)
  );
`);
if (!db.prepare("PRAGMA table_info(leads)").all().some(col => col.name === 'spam_reason')) {
  db.exec("ALTER TABLE leads ADD COLUMN spam_reason TEXT NOT NULL DEFAULT ''");
}
function countBlocked(reason) {
  db.prepare(`INSERT INTO blocked(day,reason) VALUES(date('now'),?)
    ON CONFLICT DO UPDATE SET total=total+1`).run(reason);
}

// Keep the reporting count in sync with manual review, including historical leads.
function classify(id, spam) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT * FROM leads WHERE id=?').get(id);
    if (!row || row.sent === 'offline') throw Error('Brak zgłoszenia z formularza');
    if (Boolean(row.spam_reason) !== spam) {
      db.prepare('UPDATE leads SET spam_reason=? WHERE id=?').run(spam ? 'ręcznie' : '',id);
      const dimensions = [row.created.slice(0,10), 'form_ok', ...attribution(row), row.interest];
      if (spam) {
        db.prepare(`UPDATE events SET total=total-1 WHERE day=? AND event=? AND source=? AND medium=?
          AND campaign=? AND content=? AND landing=? AND page=? AND interest=? AND total>0`).run(...dimensions);
      } else {
        db.prepare(`INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?,1)
          ON CONFLICT DO UPDATE SET total=total+1`).run(...dimensions);
      }
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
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
module.exports = {db, record, attribution, key, classify, countBlocked};
