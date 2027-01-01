'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const {once} = require('node:events');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(),'cd-moderation-'));
process.env.NODE_ENV='test';
process.env.SMTP_USER = 'test@example.com';
process.env.SMTP_PASS = 'test-password';
process.env.MAIL_TO = 'test@example.com';
process.env.TURNSTILE_SITE_KEY = 'test-site';
process.env.TURNSTILE_SECRET_KEY = 'test-secret';
process.env.CORS_ORIGIN = 'https://calmdriver.pl';
const {polishPhone,adReason} = require('./protection');
const mail = [];
require('nodemailer').createTransport = () => ({
  verify:async () => true,
  sendMail:async message => {mail.push(message);}
});
const {app,deliver,verify} = require('./server');
const {db, classify} = require('./store');

test('Polish numbers are normalized and implausible input rejected',()=>{
  for (const phone of ['+48 501 234 567','0048501234567','501-234-567','48501234567']) {
    assert.equal(polishPhone(phone),'+48501234567');
  }
  assert.equal(polishPhone('(85) 700 00 00'),'+48857000000');
  for (const phone of ['100000000','000000000','123456789','555555555','50123','+4915112345678','501234567x',null]) {
    assert.equal(polishPhone(phone),null);
  }
});
test('distinguish ad copy from candidates asking about fees or linking a CV',()=>{
  assert.equal(adReason('Jan','Oferujemy pozycjonowanie Twojej strony!'),'reklama');
  assert.equal(adReason('Jan','I am a driver. Is there no commission?'),'');
  assert.equal(adReason('Jan','Moje CV jest tutaj https://example.org/cv'),'');
  assert.equal(adReason('Jan','I want to work in Białystok. Do you rent cars?'),'');
});
test('Turnstile verification, mail queue, review, reports and historical corrections', async t=>{
  const server = app.listen(0,'127.0.0.1');
  t.after(()=>{
    server.close();
    db.close();
    fs.rmSync(process.env.DATA_DIR,{recursive:true,force:true});
  });
  await once(server,'listening');
  const base = 'http://127.0.0.1:'+server.address().port+'/api/';
  const request = global.fetch;
  const input = {name:'Jan',phone:'501 234 567',page:'/',interest:'own-car'};
  const passed = {success:true, hostname:'calmdriver.pl',action:'recruitment'};
  const send = async payload => request(base+'contact',{method:'POST',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,...payload})});
  const valid = {'cf-turnstile-response':'approved'};
  const config = await (await request(base+'form-config')).json();
  assert.deepEqual(config,{siteKey:'test-site'});
  await verify();
  let called = 0;
  t.mock.method(global,'fetch',async (url,{body}) => {
    called++;
    assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    assert.deepEqual([...body.keys()].sort(),['response','secret']);
    assert.equal(body.get('secret'),'test-secret');
    switch (body.get('response')) {
      case 'down': throw Error('offline');
      case 'wrong-domain': return Response.json({...passed,hostname:'example.org'});
      case 'wrong-action': return Response.json({...passed,action:'other'});
      case 'approved': return Response.json(passed);
      default: return Response.json({success:false});
    }
  });
  assert.equal((await send({website:'robot'})).status,200);
  assert.equal((await send({phone:'100000000'})).status,400);
  assert.equal((await send({})).status,403);
  assert.equal(called,0);
  for (const token of ['expired','wrong-domain','wrong-action']) {
    assert.equal((await send({'cf-turnstile-response':token})).status,403);
  }
  assert.equal((await send({'cf-turnstile-response':'down'})).status,503);
  assert.equal(db.prepare('SELECT count(*) n FROM leads').get().n,0);
  assert.equal((await send({...valid,message:'We run a catalogue for travelers and want to add your business to it.'})).status,200);
  db.exec("UPDATE leads SET created=datetime('now','-15 minutes')");
  await deliver();
  assert.equal(mail.length,0);
  assert.equal((await (await request(base+'health')).json()).mail,'ready');
  const total = () => db.prepare("SELECT coalesce(sum(total),0) n FROM events WHERE event='form_ok'").get().n;
  assert.equal(total(),0);
  const cli = (...args) => require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'recruitment.js'),...args],{encoding:'utf8'});
  assert.match(cli('spam'),/katalog/);
  assert.doesNotMatch(cli('lista'),/Jan/);
  assert.doesNotMatch(cli('raport'),/form_ok|unknown/);
  classify(1,false);
  classify(1,false);
  assert.equal(total(),1);
  await deliver();
  assert.equal(mail.length,1);
  cli('oznacz','1');
  cli('oznacz','1');
  assert.equal(total(),0);
  cli('przywroc','1');
  await deliver();
  assert.equal(mail.length,1);
  assert.equal(total(),1);
  assert.equal((await send({...valid,message:'Chcę jeździć w weekendy.'})).status,200);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(mail.length,2);
  assert.equal(total(),2);
});
