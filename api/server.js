'use strict';
const express = require('express');
const nodemailer = require('nodemailer');
const rateLimit = require('express-rate-limit');
const {siteKey, challenge, polishPhone, adReason} = require('./protection');
const {db, record, attribution, countBlocked} = require('./store');
const app = express();
app.set('trust proxy', 1);
app.use(express.json({limit:'10kb'}));
app.use('/api', (req,res,next) => {
  const origin = req.get('origin');
  if (origin && process.env.CORS_ORIGIN && origin !== process.env.CORS_ORIGIN) return res.sendStatus(403);
  if (req.method === 'POST' && (!req.is('application/json') || !req.body)) return res.sendStatus(400);
  next();
});
const contacts = rateLimit({windowMs: 15*60000, max: 10, standardHeaders:true, legacyHeaders:false});
const clicks = rateLimit({windowMs: 60000, max: 60});
const {SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_TO} = process.env;
const port = Number(process.env.SMTP_PORT || 587);
const smtp = SMTP_USER && SMTP_PASS && MAIL_TO && nodemailer.createTransport({
  host: SMTP_HOST || 'smtp.gmail.com', port, secure: port === 465,
  requireTLS: port !== 465, auth: {user:SMTP_USER, pass:SMTP_PASS},
  connectionTimeout:10000, greetingTimeout:10000, socketTimeout:20000
});
const labels = new Map([['own-car','Własne auto'],['rental','Wynajem auta'],
  ['student','Oferta studencka'],['info','Pytanie o pracę']]);
let mailReady = false;
let sending = false;
async function verify() {
  if (!smtp) {console.error('SMTP not configured. Leads remain in the private queue.'); return;}
  try { await smtp.verify(); mailReady = true; return true; }
  catch (error) { mailReady = false; console.error('SMTP verification failed', error.code); }
}
async function deliver() {
  if (sending || !smtp) return;
  sending = true;
  try {
    const queue = db.prepare("SELECT * FROM leads WHERE spam_reason='' AND sent IS NULL AND retry <= unixepoch() ORDER BY id LIMIT 10").all();
    for (const lead of queue) {
      try {
        await smtp.sendMail({
          from:{name:'CalmDriver Formularz', address:SMTP_USER}, to:MAIL_TO,
          replyTo:lead.email || undefined, subject:'Zgłoszenie #' + lead.id + ' – ' + labels.get(lead.interest),
          text:[lead.name, lead.phone, lead.email, labels.get(lead.interest), lead.message, '',
            'Źródło: ' + [lead.source, lead.medium, lead.campaign, lead.content].filter(Boolean).join(' / '),
            'Wejście: ' + lead.landing, 'Formularz: ' + lead.page, 'Data (UTC): ' + lead.created].join('\n')
        });
      } catch (error) {
        mailReady = false;
        console.error('SMTP delivery failed', lead.id, error.code);
        db.prepare('UPDATE leads SET attempts=attempts+1,retry=unixepoch()+? WHERE id=?')
          .run(Math.min(3600, 60 * 2**lead.attempts),lead.id);
        continue;
      }
      mailReady = true;
      db.prepare('UPDATE leads SET sent=CURRENT_TIMESTAMP WHERE id=?').run(lead.id);
    }
  } catch { console.error('Problem processing the mail queue'); }
  finally { sending = false; }
}
app.get('/api/health', (req,res) => {
  const delayed = db.prepare("SELECT 1 FROM leads WHERE spam_reason='' AND sent IS NULL AND created < datetime('now','-5 minutes')").get();
  res.set('Cache-Control','no-store').json({status:'ok',version:process.env.DEPLOY_SHA || 'local',mail:delayed ? 'delayed' : mailReady ? 'ready':'pending'});
});
const clean = (v,n) => typeof v === 'string' ? v.trim().slice(0,n) : '';
const interest = body => labels.has(body.interest) ? body.interest : 'info';
app.post('/api/event',clicks,(req,res) => {
  const {event} = req.body;
  if (!['phone','whatsapp','form_error','offer','entry'].includes(event)) return res.sendStatus(400);
  record(event, req.body, interest(req.body));
  res.sendStatus(204);
});
app.get('/api/form-config', (req,res) => {
  res.set('Cache-Control','no-store').json({siteKey});
});
app.post('/api/contact',contacts, (req,res,next) => {
  submit(req,res).catch(next);
});
async function submit(req,res) {
  const body = req.body;
  const name = clean(body.name,80);
  if (body.website != null && (typeof body.website !== 'string' || body.website.trim())) {
    countBlocked('honeypot');
    return res.json({ok:true});
  }
  const phone = polishPhone(body.phone);
  if (!phone) {
    countBlocked('telefon');
    return res.status(400).json({error:'phone'});
  }
  const email = clean(body.email,254);
  if (!name || (email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email))) {
    return res.status(400).json({error:'fields'});
  }
  let valid;
  try {
    valid = await challenge(body['cf-turnstile-response']);
  } catch {
    return res.status(503).json({error:'verification_unavailable'});
  }
  if (!valid) {
    countBlocked('turnstile');
    return res.status(403).json({error:'verification'});
  }
  const message = clean(body.message,1000);
  const reason = adReason(name,message);
  const car = interest(body);
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`INSERT INTO leads (name,phone,email,message,interest,source,medium,campaign,content,landing,page,spam_reason)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(name,phone,email,message,car,...attribution(body),reason);
    if (!reason) record('form_ok',body,car);
    db.exec('COMMIT');
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
  res.json({ok:true});
  if (!reason) setImmediate(deliver);
}
app.use((err,req,res,next) => {
  console.error('Request failed',err.code || err.status || 500);
  res.status(err.status || 500).json({error:'Nie udało się zapisać zgłoszenia.'});
});
if (require.main === module) {
  const server = app.listen(process.env.PORT || 3000);
  process.on('SIGTERM', () => {
    server.close(() => {
      const finish = () => sending ? setTimeout(finish,100) : process.exit(0);
      finish();
    });
  });
  verify().then(deliver);
  setInterval(deliver,30000);
  setInterval(verify,15*60000);
}
module.exports = {app,deliver,verify};
