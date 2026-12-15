'use strict';
/* Experimental only: not wired to HTTP routes. Uses the draft private schema.
 * The caller must validate and normalize the form and create/sign a ticket.
 * Team membership deduplication is not implemented; team registrations are
 * explicitly refused. Do not use this module for production yet.
 */
const { inTransaction } = require('./postgres-transaction');

function failure(code, message) { return Object.assign(new Error(message), { code }); }

async function saveValidatedRegistration(pool, eventId, registration, now = new Date()) {
  if (!eventId || !registration || !registration.regId || registration.eventId !== eventId) {
    throw new TypeError('An event ID and matching registration ID are required');
  }
  if (registration.team) throw failure('not-implemented', 'Team registration is not implemented in the database adapter');
  if (Number.isNaN(now.getTime())) throw new TypeError('A valid current time is required');
  return inTransaction(pool, async client => {
    // All writers that affect event capacity must obtain this same lock.
    const events = await client.query(
      'SELECT record FROM formflow_private.events WHERE id = $1 FOR UPDATE', [eventId]
    );
    if (!events.rows.length) throw failure('not-found', 'Event not found');
    const ev = events.rows[0].record;
    if (ev.status !== 'published' || !ev.acceptingResponses) throw failure('closed', 'This form is closed');
    if (ev.deadline && new Date(ev.deadline).getTime() < now.getTime()) throw failure('deadline-passed', 'Registration is closed');
    if (ev.endsAt && new Date(ev.endsAt).getTime() < now.getTime()) throw failure('ended', 'This event has ended');
    const email = registration.email || null;
    const phone = registration.phone || null;
    // The unique partial indexes also enforce duplicates at the database level.
    const duplicate = await client.query(
      `SELECT id FROM formflow_private.registrations
       WHERE event_id = $1 AND status <> 'cancelled'
       AND (($2::text IS NOT NULL AND email_normalized = $2)
         OR ($3::text IS NOT NULL AND phone_normalized = $3)) LIMIT 1`,
      [eventId, email, phone]
    );
    if (duplicate.rows.length) throw failure('already-registered', 'Already registered for this event');
    const counts = await client.query(
      `SELECT count(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
              count(*) FILTER (WHERE status = 'waitlisted')::int AS waitlisted
       FROM formflow_private.registrations WHERE event_id = $1`, [eventId]
    );
    const { confirmed, waitlisted } = counts.rows[0];
    let status = 'confirmed';
    if (ev.capacity && confirmed >= ev.capacity) {
      if (!ev.waitlistEnabled || (ev.waitlistCap && waitlisted >= ev.waitlistCap)) {
        throw failure('full', 'The event and waitlist are full');
      }
      status = 'waitlisted';
    }
    const saved = { ...registration, status };
    await client.query(
      `INSERT INTO formflow_private.registrations
       (id, event_id, status, email_normalized, phone_normalized, record)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [saved.regId, eventId, status, email, phone, JSON.stringify(saved)]
    );
    return saved;
  });
}
module.exports = { saveValidatedRegistration };
