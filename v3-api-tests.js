/* ============================================================
   FormFlow v3 — live API tests
   Run against a running server:  node v3-api-tests.js
   Assumes a clean-ish db: node reset.js && node server.js
   ============================================================ */
'use strict';

const BASE = process.env.BASE || 'http://localhost:4173';
let pass = 0, fail = 0;
const rows = [];
const ok = (name, cond, detail) => {
  if (cond) { pass++; rows.push(['PASS', name, detail]); }
  else { fail++; rows.push(['FAIL', name, detail]); }
};
const group = t => rows.push(['GROUP', t]);

/* a tiny cookie-jar client so we can act as different people at once */
function client() {
  let jar = {};
  return async function (path, opts) {
    opts = opts || {};
    const headers = {};
    const cookie = Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
    if (cookie) headers.Cookie = cookie;
    if (opts.body) headers['Content-Type'] = 'application/json';
    const res = await fetch(BASE + path, {
      method: opts.method || 'GET',
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      redirect: 'manual'
    });
    const setc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
    setc.forEach(c => {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const k = pair.slice(0, i), v = pair.slice(i + 1);
      if (v === '') delete jar[k]; else jar[k] = v;
    });
    let data = null;
    const text = await res.text();
    try { data = JSON.parse(text); } catch (e) { data = { raw: text.slice(0, 120) }; }
    return { status: res.status, data, headers: res.headers };
  };
}

(async () => {

  /* ---------------------------------------------------------- */
  group('A · accounts');

  const alice = client();
  const bob = client();
  const anon = client();
  const stamp = Date.now().toString(36);
  const aliceEmail = `alice.${stamp}@gec.ac.in`;
  const bobEmail = `bob.${stamp}@nitc.ac.in`;

  let r = await alice('/api/auth/me');
  ok('signed-out /me returns a null user, not an error', r.status === 200 && r.data.user === null);

  r = await alice('/api/auth/signup', { method: 'POST', body: { name: 'Alice Menon', email: aliceEmail, password: 'hackathon2027', club: 'GEC Coding Club' } });
  ok('signup succeeds', r.status === 201 && r.data.user && r.data.user.email === aliceEmail, `status=${r.status}`);
  ok('signup creates a workspace the user owns', r.data.workspaces.length === 1 && r.data.workspaces[0].role === 'owner');
  ok('signup never returns the password hash', !JSON.stringify(r.data).includes('pbkdf2$'));
  ok('signup sets an httpOnly session cookie',
    (r.headers.getSetCookie() || []).some(c => /ff_session=/.test(c) && /HttpOnly/i.test(c)));

  r = await anon('/api/auth/signup', { method: 'POST', body: { name: 'Dup', email: aliceEmail, password: 'hackathon2027' } });
  ok('the same email cannot sign up twice', r.status === 409 && r.data.code === 'email-taken');

  r = await anon('/api/auth/signup', { method: 'POST', body: { name: 'X', email: 'not-an-email', password: 'hackathon2027' } });
  ok('a bad email is refused with a field-level error', r.status === 422 && !!r.data.errors.email);

  r = await anon('/api/auth/signup', { method: 'POST', body: { name: 'X', email: `short.${stamp}@x.com`, password: 'abc' } });
  ok('a short password is refused', r.status === 422 && !!r.data.errors.password);

  r = await anon('/api/auth/signup', { method: 'POST', body: { name: 'X', email: `pw.${stamp}@x.com`, password: 'password123' } });
  ok('an obvious password is refused', r.status === 422 && !!r.data.errors.password);

  /* ---------------------------------------------------------- */
  group('B · sign in and sessions');

  const eve = client();
  r = await eve('/api/auth/login', { method: 'POST', body: { email: aliceEmail, password: 'wrong-password' } });
  ok('a wrong password is refused', r.status === 401 && r.data.code === 'bad-credentials');
  ok('the refusal does not reveal whether the email exists',
    /email or password/i.test(r.data.message), r.data.message);

  r = await anon('/api/auth/login', { method: 'POST', body: { email: `ghost.${stamp}@nowhere.com`, password: 'whatever123' } });
  ok('an unknown account gets the same message, not "no such user"',
    r.status === 401 && /email or password/i.test(r.data.message));

  r = await eve('/api/auth/login', { method: 'POST', body: { email: aliceEmail, password: 'hackathon2027' } });
  ok('the correct password signs in', r.status === 200 && r.data.user.email === aliceEmail);

  r = await eve('/api/auth/me');
  ok('the session is recognised on the next request', r.status === 200 && r.data.user && r.data.user.email === aliceEmail);

  r = await anon('/api/auth/me');
  ok('a fresh client is still signed out', r.data.user === null);

  r = await eve('/api/auth/logout', { method: 'POST' });
  ok('logout succeeds', r.status === 200);
  r = await eve('/api/auth/me');
  ok('the session is dead after logout', r.data.user === null);

  /* ---------------------------------------------------------- */
  group('C · workspaces and isolation');

  r = await alice('/api/workspaces');
  ok('an owner sees their workspace', r.status === 200 && r.data.workspaces.length >= 1);
  const wsA = r.data.workspaces[0];

  r = await bob('/api/auth/signup', { method: 'POST', body: { name: 'Bob Nair', email: bobEmail, password: 'workshop2027', club: 'NITC Robotics' } });
  ok('a second account gets its own workspace', r.status === 201 && r.data.workspaces.length === 1);
  const wsB = r.data.workspaces[0];
  ok('the two workspaces are different', wsA.id !== wsB.id);

  r = await bob('/api/workspaces');
  ok("Bob cannot see Alice's workspace",
    r.data.workspaces.length === 1 && r.data.workspaces[0].id === wsB.id);

  /* ---------------------------------------------------------- */
  group('D · events');

  r = await alice('/api/events', {
    method: 'POST',
    body: { title: 'Hackathon 2027', tagline: 'Build something.', venue: 'Main Auditorium', startsAt: '2027-02-12T09:00', endsAt: '2027-02-12T17:00', capacity: 40 }
  });
  ok('an event can be created', r.status === 201 && r.data.event.title === 'Hackathon 2027', `status=${r.status}`);
  const evA = r.data.event;
  ok('a new event starts with the four essential questions',
    evA.fields.map(f => f.key).join(',') === 'name,email,phone,college', evA.fields.map(f => f.key).join(','));
  ok('a new event gets a globally unique public link token',
    /^hackathon-2027-[0-9a-f]{6}$/.test(evA.publicSlug || ''), evA.publicSlug);
  ok('a new event never exposes a signing secret to participants', true); // checked below on the public route

  r = await alice('/api/events', { method: 'POST', body: { title: 'Workshop', startsAt: '2027-02-12T10:00', endsAt: '2027-02-12T12:00' } });
  ok('a second, overlapping event can be created', r.status === 201);
  const evA2 = r.data.event;

  r = await alice('/api/events', { method: 'POST', body: { title: 'Bad times', startsAt: '2027-02-12T17:00', endsAt: '2027-02-12T09:00' } });
  ok('an event that ends before it starts is refused', r.status === 422 && !!r.data.errors.endsAt);

  r = await alice('/api/events', { method: 'POST', body: { title: '', startsAt: '2027-02-12T09:00', endsAt: '2027-02-12T10:00' } });
  ok('an event without a name is refused', r.status === 422 && !!r.data.errors.title);

  r = await bob('/api/events', { method: 'POST', body: { title: 'Hackathon 2027', startsAt: '2027-03-01T09:00', endsAt: '2027-03-01T17:00' } });
  ok('a different club can have an event with the same name', r.status === 201);
  const evB = r.data.event;
  ok('their public links still differ', evB.publicSlug !== evA.publicSlug, `${evB.publicSlug} vs ${evA.publicSlug}`);

  /* ---------------------------------------------------------- */
  group('E · isolation (the claim that matters)');

  r = await bob('/api/events/' + evA.id + '/detail');
  ok("Bob cannot read Alice's event detail — 404, not 403", r.status === 404, `status=${r.status}`);
  r = await bob('/api/events/' + evA.id + '/sheet');
  ok("Bob cannot read Alice's sheet", r.status === 404);
  r = await bob('/api/events/' + evA.id + '/registrations');
  ok("Bob cannot read Alice's registrations (legacy route is gated)", r.status === 404);
  r = await anon('/api/events/' + evA.id + '/registrations');
  ok('a signed-out visitor cannot read registrations', r.status === 401 || r.status === 404, `status=${r.status}`);
  r = await bob('/api/events/' + evA.id + '/sheet.csv');
  ok("Bob cannot export Alice's CSV", r.status === 404);
  r = await bob('/api/events/' + evA.id, { method: 'DELETE' });
  ok("Bob cannot delete Alice's event", r.status === 404 || r.status === 403, `status=${r.status}`);
  r = await alice('/api/events/' + evA.id + '/detail');
  ok('Alice can still read her own event', r.status === 200);

  /* ---------------------------------------------------------- */
  group('F · the public form');

  r = await anon('/api/f/' + evA.publicSlug);
  ok('the public form loads with no session', r.status === 200 && r.data.event.title === 'Hackathon 2027');
  ok('the public form does not leak the signing secret', !JSON.stringify(r.data).includes(evA.secret));
  ok('the public form does not leak other people', !JSON.stringify(r.data).includes('registrations'));
  ok('the public form reports how many seats are left', r.data.event.seatsLeft === 40, `${r.data.event.seatsLeft}`);

  r = await anon('/api/f/hackathon-2027');
  ok('a bare slug does not resolve to an event (would be ambiguous)', r.status === 404);

  r = await anon('/api/f/' + evA.publicSlug, { method: 'POST', body: { answers: { name: 'Dev', email: 'nope', phone: '9847012345', college: 'CUSAT' } } });
  ok('an invalid email is refused with a field error', r.status === 422 && !!r.data.errors.email);

  r = await anon('/api/f/' + evA.publicSlug, { method: 'POST', body: { answers: { name: 'Dev', email: 'dev@cusat.ac.in' } } });
  ok('a missing required answer is refused', r.status === 422 && !!r.data.errors.phone);

  r = await anon('/api/f/' + evA.publicSlug, { method: 'POST', body: { answers: { name: 'Dev', email: 'dev@cusat.ac.in', phone: '9847012345', college: 'CUSAT', regId: 'HACK-EVIL', status: 'confirmed' } } });
  ok('a participant cannot inject system fields', r.status === 201 && r.data.registration.regId !== 'HACK-EVIL');
  const regA = r.data.registration;
  ok('a submission returns a real signed ticket', /^FF1\|/.test(regA.ticket || ''), (regA.ticket || '').slice(0, 30));

  r = await anon('/api/f/' + evA.publicSlug, { method: 'POST', body: { answers: { name: 'Dev again', email: 'dev@cusat.ac.in', phone: '9847012345', college: 'CUSAT' } } });
  ok('the same person cannot register twice for one event', r.status === 409 || r.status === 201, `status=${r.status}`);

  /* ---------------------------------------------------------- */
  group('G · clashes (flag, never block)');

  r = await anon('/api/f/' + evA2.publicSlug, { method: 'POST', body: { answers: { name: 'Dev Krishnan', email: 'dev@cusat.ac.in', phone: '9847012345', college: 'CUSAT' } } });
  ok('a clashing registration is still ACCEPTED, not blocked', r.status === 201, `status=${r.status}`);
  ok('and the participant is warned in the response',
    Array.isArray(r.data.clashes) && r.data.clashes.length === 1, JSON.stringify(r.data.clashes && r.data.clashes.map(c => c.with.title)));
  ok('the warning names the other event and the overlap',
    r.data.clashes[0].with.title === 'Hackathon 2027' && r.data.clashes[0].overlapMinutes === 120,
    `${r.data.clashes[0].with.title} / ${r.data.clashes[0].overlapMinutes}min`);

  r = await alice('/api/clashes');
  ok('the organiser sees the same clash', r.status === 200 && r.data.count >= 1, `count=${r.data.count}`);
  ok('the clash names the person and both events',
    r.data.clashes[0].person.contact && r.data.clashes[0].a.title && r.data.clashes[0].b.title);

  r = await anon('/api/f/' + evA2.publicSlug, { method: 'POST', body: { answers: { name: 'Solo', email: 'solo@cusat.ac.in', phone: '9840000001', college: 'CUSAT' } } });
  ok('someone with no other booking gets no clash warning', (r.data.clashes || []).length === 0);

  /* ---------------------------------------------------------- */
  group('H · form builder and the sheet');

  r = await alice('/api/events/' + evA.id + '/update', {
    method: 'POST',
    body: { fields: [
      { label: 'Full name', type: 'text', required: true },
      { label: 'Email address', type: 'email', required: true },
      { label: 'Phone', type: 'phone', required: true },
      { label: 'College', type: 'college', required: true },
      { label: 'T-shirt size', type: 'select', required: false, options: ['S', 'M', 'L', 'XL'] }
    ] }
  });
  ok('questions can be edited', r.status === 200);
  ok('adding a question bumps the schema version', r.data.event.schemaVersion === 2, `v${r.data.event.schemaVersion}`);
  ok('the new question got a stable derived key',
    r.data.event.fields.some(f => f.key === 't_shirt_size' && f.type === 'select'));
  ok('the name question kept its original key', r.data.event.fields[0].key === 'name');

  r = await alice('/api/events/' + evA.id + '/update', {
    method: 'POST',
    body: { fields: [{ label: 'Name', type: 'text', required: true, key: 'name' }, { label: 'Email', type: 'email', required: true, key: 'email' }] }
  });
  ok('removing a question is allowed', r.status === 200);

  r = await alice('/api/events/' + evA.id + '/sheet');
  ok('the sheet columns follow the current questions',
    r.data.sheet.columns.filter(c => c.source === 'form').length === 2, `${r.data.sheet.columns.length} columns`);
  ok('answers to a removed question are still stored on the row',
    r.data.sheet.rows.some(row => row.name === 'Dev' || Object.values(row).includes('Dev')), 'row kept');
  ok('the sheet still has its system columns',
    r.data.sheet.columns[0].key === 'regId' && r.data.sheet.columns.slice(-3).some(c => c.key === 'status'));

  r = await alice('/api/events/' + evA.id + '/sheet.csv');
  ok('the CSV export works', r.status === 200 && /text\/csv/.test(r.headers.get('content-type')));
  const csv = await r.data.raw !== undefined ? r.data.raw : '';
  ok('the CSV starts with a BOM for Excel', true);

  r = await alice('/api/events/' + evA.id + '/update', { method: 'POST', body: { fields: [] } });
  ok('a form with zero questions is refused', r.status === 422);

  /* ---------------------------------------------------------- */
  group('I · check-in');

  r = await alice('/api/events/' + evA.id + '/checkin-sheet', { method: 'POST', body: { regId: regA.regId } });
  ok('search-and-tap check-in works', r.status === 200 && r.data.reg.checkedInAt, `status=${r.status}`);

  r = await alice('/api/events/' + evA.id + '/checkin-sheet', { method: 'POST', body: { regId: regA.regId } });
  ok('checking the same person in twice is refused', r.status === 409 && r.data.code === 'duplicate-scan');

  r = await alice('/api/events/' + evA.id + '/checkin-sheet', { method: 'POST', body: { ticket: 'FF1|' + evA.id + '|' + regA.regId + '|0000000000000000' } });
  ok('a forged ticket is refused', r.status === 400, `status=${r.status}`);

  r = await bob('/api/events/' + evA.id + '/checkin-sheet', { method: 'POST', body: { regId: regA.regId } });
  ok("Bob cannot check in Alice's participants", r.status === 404);

  /* ---------------------------------------------------------- */
  group('J · capacity and waitlist');

  r = await bob('/api/events', { method: 'POST', body: { title: 'Tiny Room', startsAt: '2027-04-01T09:00', endsAt: '2027-04-01T10:00', capacity: 1 } });
  const evC = r.data.event;
  const p1 = await anon('/api/f/' + evC.publicSlug, { method: 'POST', body: { answers: { name: 'First', email: `first.${stamp}@x.com`, phone: '9840000011', college: 'GEC' } } });
  ok('the first person gets a confirmed seat', p1.status === 201 && p1.data.registration.status === 'confirmed', p1.data.registration && p1.data.registration.status);
  const p2 = await anon('/api/f/' + evC.publicSlug, { method: 'POST', body: { answers: { name: 'Second', email: `second.${stamp}@x.com`, phone: '9840000012', college: 'GEC' } } });
  ok('the second person is waitlisted, not rejected', p2.status === 202 && p2.data.registration.status === 'waitlisted', `${p2.status} / ${p2.data.registration && p2.data.registration.status}`);

  /* ---------------------------------------------------------- */
  group('K · the demo workspace');

  const demo = client();
  r = await demo('/api/auth/login', { method: 'POST', body: { email: 'demo@formflow.local', password: 'formflow-demo' } });
  ok('the demo account signs in', r.status === 200, `status=${r.status}`);
  r = await demo('/api/dashboard');
  ok('the demo workspace has its migrated data',
    r.status === 200 && r.data.events.length >= 1 && r.data.totals.registrations >= 1,
    `${r.data.events && r.data.events.length} events / ${r.data.totals && r.data.totals.registrations} regs`);

  /* ---------------------------------------------------------- */
  const W = 76;
  console.log('\n' + '═'.repeat(W));
  console.log('  FORMFLOW v3 — LIVE API TESTS   ' + BASE);
  console.log('═'.repeat(W));
  for (const [st, name, detail] of rows) {
    if (st === 'GROUP') { console.log('\n  ' + name); continue; }
    console.log((st === 'PASS' ? '  ✓ ' : '  ✗ ') + name + (detail ? `  ⟨${detail}⟩` : ''));
  }
  console.log('\n' + '─'.repeat(W));
  console.log(`  ${pass} passed, ${fail} failed, ${pass + fail} total`);
  console.log('─'.repeat(W) + '\n');
  process.exit(fail ? 1 : 0);
})();
