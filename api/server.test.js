'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const {once} = require('node:events');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(),'calmdriver-'));
process.env.NODE_ENV='test';
delete process.env.TURNSTILE_SITE_KEY;
delete process.env.TURNSTILE_SECRET_KEY;
process.env.SMTP_USER='test@example.com';
process.env.SMTP_PASS='local-test';
process.env.MAIL_TO='recruitment@example.com';
let fail = true;
const delivered=[];
require('nodemailer').createTransport = () => ({
  verify: async () => true,
  async sendMail(mail) {
    if (fail) throw Object.assign(new Error(),{code:'SIMULATED_OUTAGE'});
    delivered.push(mail);
  }
});
const {app,deliver,verify} = require('./server');
const {db} = require('./store');
test('validation, persistent intake, retry, attribution and private reporting',async t=>{
  const server = app.listen(0,'127.0.0.1');
  t.after(()=>{
    server.close();
    db.close();
    fs.rmSync(process.env.DATA_DIR,{recursive:true,force:true});
  });
  await once(server,'listening');
  const base = 'http://127.0.0.1:'+server.address().port+'/api/';
  const send = (payload,route='contact') => fetch(base+route,{
    method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)
  });
  await verify();
  assert.equal((await send({name:' ',phone:'xxx'})).status,400);
  const input={name:'Test', phone:'+48 501 234 567',interest:'rental',source:'facebook',campaign:'bialystok',landing:'/blog/test.html',page:'/'};
  assert.equal((await send({...input,email:'bad'})).status,400);
  assert.equal((await send({...input,event:'form_ok'},'event')).status,400);
  assert.equal((await send({...input,event:'phone'},'event')).status,204);
  assert.equal((await send(input)).status,200);
  await new Promise(resolve=>setImmediate(resolve));
  const lead = () => db.prepare('SELECT * FROM leads').get();
  assert.equal(lead().attempts,1);
  assert.equal(lead().sent,null);
  assert.equal(lead().phone,'+48501234567');
  const events=db.prepare('SELECT * FROM events').all();
  assert.equal(events.length,2);
  assert.ok(!JSON.stringify(events).includes(input.name));
  assert.equal((await (await fetch(base+'health')).json()).mail,'pending');
  fail=false;
  db.exec('UPDATE leads SET retry=0');
  await deliver();
  await deliver();
  assert.equal(delivered.length,1);
  assert.match(delivered[0].text,/facebook.*bialystok/);
  assert.ok(lead().sent);
  assert.equal((await (await fetch(base+'health')).json()).mail,'ready');
  const cli = (...args) => require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'recruitment.js'),...args],{encoding:'utf8'});
  cli('etap','1','kurs');
  cli('koszt',new Date().toISOString().slice(0,10),'facebook','bialystok','128.50');
  assert.match(cli('raport'),/128.5/);
});
