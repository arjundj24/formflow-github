'use strict';

/* Transaction primitive for the future PostgreSQL adapter. The pool is injected
 * so no credentials live here. This module is not yet connected to app routes.
 * Do not retry a failed COMMIT: the database may already have committed it.
 */
async function inTransaction(pool, work) {
  if (!pool || typeof pool.connect !== 'function' || typeof work !== 'function') {
    throw new TypeError('A PostgreSQL pool and transaction callback are required');
  }
  const client = await pool.connect();
  let begun = false, committing = false, committed = false;
  let releaseError;
  try {
    await client.query('BEGIN');
    begun = true;
    const value = await work(client);
    committing = true;
    await client.query('COMMIT');
    committed = true;
    return value;
  } catch (cause) {
    const err = cause instanceof Error ? cause : new Error(String(cause));
    if (!begun) releaseError = err;
    // If COMMIT failed, its outcome may be unknown. Discard the connection;
    // attempting rollback cannot reliably tell us whether it committed.
    if (committing && !committed) {
      releaseError = err;
      err.transactionOutcomeUnknown = true;
    } else if (begun && !committed) {
      try { await client.query('ROLLBACK'); }
      catch (rollbackError) { releaseError = rollbackError; err.rollbackFailed = true; }
    }
    throw err;
  } finally {
    client.release(releaseError);
  }
}
module.exports = { inTransaction };
