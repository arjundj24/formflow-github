'use strict';
// Simulated PostgreSQL tests. This does not prove database concurrency or access security.
const assert = require('assert');
const { saveValidatedRegistration } = require('./storage/postgres-registration-draft');
function poolWith({event, duplicate = false, confirmed = 0, waitlisted = 0}) {
  const calls = [];
  const client = {
    async query(sql, params) {
      const q = sql.replace(/\s+/g, ' ').trim(); calls.push({q,params});
      if (q.startsWith('SELECT record')) return {rows:event ? [{record:event}] : []};
      if (q.startsWith('SELECT id')) return {rows:duplicate ? [{id:'already'}] : []};
      if (q.startsWith('SELECT count')) return {rows:[{confirmed,waitlisted}]};
      return {rows:[]};
    },
    release(err) { calls.push({q:err ? 'RELEASE_BAD' : 'RELEASE'}); }
  };
  return {pool:{connect:async()=>client},calls};
}
const base = {status:'published',acceptingResponses:true,capacity:1,waitlistEnabled:true,waitlistCap:1};
const reg = {regId:'TEST-1',eventId:'EV-1',name:'Test',email:'test@example.invalid',phone:null,ticket:'test-ticket'};
(async () => {
  let f = poolWith({event:base});
  let out = await saveValidatedRegistration(f.pool,'EV-1',reg);
  assert.strictEqual(out.status,'confirmed');
  assert(f.calls.some(c=>c.q.includes('FOR UPDATE')));
  assert.deepStrictEqual(f.calls.map(c=>c.q.split(' ')[0]),['BEGIN','SELECT','SELECT','SELECT','INSERT','COMMIT','RELEASE']);
  console.log('PASS: event locked before counts and confirmed insert');
  f = poolWith({event:base,confirmed:1}); out = await saveValidatedRegistration(f.pool,'EV-1',reg);
  assert.strictEqual(out.status,'waitlisted');
  console.log('PASS: full event uses waitlist');
  f = poolWith({event:base,confirmed:1,waitlisted:1});
  await assert.rejects(saveValidatedRegistration(f.pool,'EV-1',reg),e=>e.code==='full');
  assert(!f.calls.some(c=>c.q.startsWith('INSERT'))); assert(f.calls.some(c=>c.q==='ROLLBACK'));
  console.log('PASS: full waitlist rejects and rolls back');
  f = poolWith({event:base,duplicate:true});
  await assert.rejects(saveValidatedRegistration(f.pool,'EV-1',reg),e=>e.code==='already-registered');
  assert(!f.calls.some(c=>c.q.startsWith('INSERT')));
  console.log('PASS: duplicate rejects before insert');
  f = poolWith({event:base});
  await assert.rejects(saveValidatedRegistration(f.pool,'EV-1',{...reg,team:{name:'X'}}),e=>e.code==='not-implemented');
  assert.strictEqual(f.calls.length,0);
  console.log('PASS: unsupported team registration fails closed');
})().catch(e=>{console.error(e);process.exitCode=1;});
