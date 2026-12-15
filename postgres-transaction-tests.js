'use strict';
const assert = require('assert');
const { inTransaction } = require('./storage/postgres-transaction');
function fake(failOn) {
  const calls = [];
  const pool = { connect: async () => ({
    query: async sql => { calls.push(sql); if (sql === failOn) throw new Error('simulated ' + sql + ' failure'); return {rows:[]}; },
    release: err => calls.push(err ? 'RELEASE_BAD' : 'RELEASE')
  }) };
  return {pool,calls};
}
(async () => {
  let f = fake();
  const result = await inTransaction(f.pool, async c => { await c.query('INSERT'); return 'ok'; });
  assert.strictEqual(result,'ok'); assert.deepStrictEqual(f.calls,['BEGIN','INSERT','COMMIT','RELEASE']);
  console.log('PASS: successful work commits once before release');
  f = fake('INSERT'); await assert.rejects(inTransaction(f.pool, async c => c.query('INSERT')));
  assert.deepStrictEqual(f.calls,['BEGIN','INSERT','ROLLBACK','RELEASE']);
  console.log('PASS: failed work rolls back');
  f = fake('COMMIT'); let failure;
  try { await inTransaction(f.pool, async c => c.query('INSERT')); } catch(e) { failure=e; }
  assert(failure && failure.transactionOutcomeUnknown);
  assert.deepStrictEqual(f.calls,['BEGIN','INSERT','COMMIT','RELEASE_BAD']);
  console.log('PASS: uncertain commit is not retried and the connection is discarded');
  f = fake('BEGIN'); await assert.rejects(inTransaction(f.pool, async()=>{}));
  assert.deepStrictEqual(f.calls,['BEGIN','RELEASE_BAD']);
  console.log('PASS: failed BEGIN discards the connection');
})().catch(e=>{console.error(e);process.exitCode=1;});
