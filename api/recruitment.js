'use strict';
// Private CLI only. No HTTP routes expose contact details.
const {polishPhone} = require('./protection');
const {db, key, classify} = require('./store');
const [command, a, b, c, d] = process.argv.slice(2);
const stages = ['kontakt','rozmowa','spotkanie','kurs'];
const day = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) &&
  new Date(v).toISOString().slice(0,10) === v;
if (command === 'spam') {
  console.table(db.prepare("SELECT id, created, spam_reason, page FROM leads WHERE spam_reason<>'' ORDER BY id DESC LIMIT 100").all());
  console.table(db.prepare("SELECT reason, sum(total) AS liczba FROM blocked WHERE day>=date('now','-29 days') GROUP BY reason").all());
} else if (['oznacz','przywroc'].includes(command) && /^\d+$/.test(a)) {
  classify(a,command === 'oznacz');
} else if (command === 'lista') {
  const rows = db.prepare("SELECT id, created, phone, name, source, campaign, interest, page, stage, sent FROM leads WHERE spam_reason='' ORDER BY id DESC LIMIT 100").all();
  console.table(rows.map(r => ({...r,stage:stages[r.stage]})));
} else if (command === 'kontakt' && /^\d+$/.test(a)) {
  console.log(db.prepare('SELECT * FROM leads WHERE id=?').get(a));
} else if (command === 'etap' && /^\d+$/.test(a) && stages.includes(b)) {
  if (!db.prepare("UPDATE leads SET stage=? WHERE id=? AND spam_reason=''").run(stages.indexOf(b),a).changes) throw Error('Brak kontaktu');
} else if (command === 'dodaj' && key(a) && key(b)) {
  // Phone supplied on stdin to keep it out of the command history.
  const phone = polishPhone(require('node:fs').readFileSync(0,'utf8'));
  if (!phone) throw Error('Sprawdź polski numer telefonu');
  console.log(db.prepare("INSERT INTO leads (phone,source,campaign,sent,page) VALUES(?,?,?,'offline','offline')").run(phone,key(a),key(b)).lastInsertRowid);
} else if (command === 'koszt' && day(a) && key(b) && key(c) && /^\d+(\.\d{1,2})?$/.test(d)) {
  db.prepare('INSERT OR REPLACE INTO costs VALUES(?,?,?,?)').run(a,key(b),key(c),Number(d));
} else if (command === 'raport' && (!a || day(a)) && (!b || day(b))) {
  const range = [a || db.prepare("SELECT date('now','-29 days') AS start").get().start, b || new Date().toISOString().slice(0,10)];
  console.log('UTC',...range);
  console.table(db.prepare(`SELECT source, campaign, event, SUM(total) AS liczba FROM events
    WHERE total>0 AND day BETWEEN ? AND ? GROUP BY source, campaign, event`).all(...range));
  console.table(db.prepare(`SELECT landing, page, interest, event, SUM(total) AS liczba FROM events
    WHERE total>0 AND day BETWEEN ? AND ? GROUP BY landing,page,interest,event ORDER BY liczba DESC LIMIT 40`).all(...range));
  // One driver per phone, attributed to the earliest lead in the period.
  console.table(db.prepare(`WITH people AS (
    SELECT min(id) AS first_id, max(stage) AS step FROM leads
    WHERE spam_reason='' AND date(created) BETWEEN ? AND ?
    GROUP BY CASE WHEN length(phone)=9 THEN '+48'||phone WHEN length(phone)=11 AND phone LIKE '48%' THEN '+'||phone ELSE phone END
  ), funnel AS (
    SELECT source,campaign,count(*) AS osoby,sum(step>=1) AS rozmowy,
      sum(step>=2) AS spotkania,sum(step>=3) AS starty
    FROM people JOIN leads ON leads.id=first_id GROUP BY source,campaign
  ), spend AS (
    SELECT source,campaign,sum(amount) AS koszt FROM costs
    WHERE day BETWEEN ? AND ? GROUP BY source,campaign
  )
  SELECT source,campaign,coalesce(osoby,0) osoby,coalesce(rozmowy,0) rozmowy,coalesce(spotkania,0) spotkania,
    coalesce(starty,0) starty,koszt,round(koszt/nullif(starty,0),2) AS koszt_startu
    FROM funnel FULL OUTER JOIN spend USING(source,campaign)`).all(...range,...range));
} else {
  console.error('lista | spam | oznacz ID | przywroc ID | kontakt ID | etap ID kontakt/rozmowa/spotkanie/kurs | dodaj ŹRÓDŁO KAMPANIA < telefon | koszt DATA ŹRÓDŁO KAMPANIA PLN | raport [OD DO]');
  process.exitCode = 1;
}
