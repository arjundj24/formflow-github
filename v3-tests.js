/* ============================================================
   FormFlow v3 — tests for accounts, scheduling, clashes, sheets
   Run: node v3-tests.js
   ============================================================ */
'use strict';
const FF = require('./core.js');

let pass = 0, fail = 0;
const rows = [];
function ok(name, cond, detail) {
  if (cond) { pass++; rows.push(['PASS', name, detail]); }
  else { fail++; rows.push(['FAIL', name, detail]); }
}
function group(t) { rows.push(['GROUP', t]); }

/* native hmac for speed in tests; the pure-JS one is exercised separately */
const hmac = (k, m) => require('crypto').createHmac('sha256', k).update(m).digest('hex');

/* ---------------------------------------------------------------- A */
group('A · password hashing');

{
  const t0 = Date.now();
  const h = FF.hashPassword('correct horse battery', { hmac, iterations: 20000 });
  const ms = Date.now() - t0;
  ok('hash has the documented format', /^pbkdf2\$20000\$[0-9a-f]{32}\$[0-9a-f]{64}$/.test(h), h.slice(0, 28) + '…');
  ok('correct password verifies', FF.verifyPassword('correct horse battery', h, { hmac }) === true);
  ok('wrong password is rejected', FF.verifyPassword('correct horse batterY', h, { hmac }) === false);
  ok('empty password is rejected', FF.verifyPassword('', h, { hmac }) === false);
  ok('hash is salted (same password, different hash)',
    FF.hashPassword('same', { hmac, iterations: 20000 }) !== FF.hashPassword('same', { hmac, iterations: 20000 }));
  ok('a 20k-iteration hash costs real time', ms > 20, `${ms}ms`);
}

{
  ok('garbage stored hash is rejected, not thrown',
    FF.verifyPassword('x', 'not-a-hash', { hmac }) === false &&
    FF.verifyPassword('x', 'pbkdf2$0$aa$bb', { hmac }) === false &&
    FF.verifyPassword('x', null, { hmac }) === false &&
    FF.verifyPassword('x', 'pbkdf2$abc$aa$bb', { hmac }) === false);
  const huge = 'pbkdf2$99999999$' + 'a'.repeat(32) + '$' + 'b'.repeat(64);
  ok('absurd iteration count is refused rather than hanging the server',
    FF.verifyPassword('x', huge, { hmac }) === false);
  ok('tampered stored digest fails',
    FF.verifyPassword('x', 'pbkdf2$100$' + 'a'.repeat(32) + '$' + 'f'.repeat(64), { hmac }) === false);
}

{
  // the pure-JS path must agree with node's PBKDF2 semantics
  const pure = FF.hashPassword('demo', { iterations: 500 });
  ok('pure-JS hashing works with no native crypto', /^pbkdf2\$500\$/.test(pure));
  ok('pure-JS verify round-trips', FF.verifyPassword('demo', pure) === true);
  ok('pure-JS verify rejects a wrong password', FF.verifyPassword('demoo', pure) === false);
}

group('B · sessions');

{
  const t1 = FF.newSessionToken(), t2 = FF.newSessionToken();
  ok('tokens are long and unique', t1.length === 128 && t1 !== t2, t1.length + ' chars');
  ok('token hash is stable', FF.hashSessionToken(t1) === FF.hashSessionToken(t1));
  ok('token hash differs per token', FF.hashSessionToken(t1) !== FF.hashSessionToken(t2));
  ok('hash does not contain the token', !FF.hashSessionToken(t1).includes(t1.slice(0, 20)));
  ok('constant-time compare works',
    FF.timingSafeEqualHex('abcd', 'abcd') === true &&
    FF.timingSafeEqualHex('abcd', 'abce') === false &&
    FF.timingSafeEqualHex('abcd', 'abc') === false);
}

group('C · email + password policy');

{
  ok('normal university address accepted', FF.isEmail('ananya.r@nitc.ac.in'));
  ok('plus-addressing accepted', FF.isEmail('ananya+events@gmail.com'));
  ok('dots in the local part accepted', FF.isEmail('a.b.c@gec.ac.in'));
  ok('missing @ rejected', FF.isEmail('ananya.gmail.com') === false);
  ok('missing TLD rejected', FF.isEmail('a@localhost') === false);
  ok('space rejected', FF.isEmail('a b@c.com') === false);
  ok('double dot rejected', FF.isEmail('a..b@c.com') === false);
  ok('leading dot rejected', FF.isEmail('.ab@c.com') === false);
  ok('trailing hyphen in domain rejected', FF.isEmail('a@b-.com') === false);
  ok('non-string is rejected, not thrown', FF.isEmail(null) === false && FF.isEmail(undefined) === false && FF.isEmail(42) === false);
  ok('uppercase address normalises', FF.normaliseAccountEmail('  Ananya.R@NITC.AC.IN ') === 'ananya.r@nitc.ac.in');
  ok('7 chars is too short', FF.passwordProblem('abcdefg') !== null);
  ok('8 chars is accepted', FF.passwordProblem('abcdefgh') === null);
  ok('"password123" is called out', FF.passwordProblem('password123') !== null);
  ok('leading space is called out', FF.passwordProblem(' abcdefgh') !== null);
  ok('201 chars is refused', FF.passwordProblem('a'.repeat(201)) !== null);
}

group('D · event windows');

{
  const e = { startsAt: '2027-02-12T09:00', endsAt: '2027-02-12T17:00' };
  const w = FF.eventWindow(e);
  ok('window parses', w && w.minutes === 480, `${w && w.minutes} min`);
  ok('missing end is not a window', FF.eventWindow({ startsAt: '2027-02-12T09:00' }) === null);
  ok('end before start is not a window',
    FF.eventWindow({ startsAt: '2027-02-12T17:00', endsAt: '2027-02-12T09:00' }) === null);
  ok('zero-length is not a window',
    FF.eventWindow({ startsAt: '2027-02-12T09:00', endsAt: '2027-02-12T09:00' }) === null);
  ok('unparseable dates are not a window',
    FF.eventWindow({ startsAt: 'soon', endsAt: 'later' }) === null);

  const a = FF.eventWindow({ startsAt: '2027-02-12T09:00', endsAt: '2027-02-12T11:00' });
  const b = FF.eventWindow({ startsAt: '2027-02-12T10:00', endsAt: '2027-02-12T12:00' });
  const touching = FF.eventWindow({ startsAt: '2027-02-12T11:00', endsAt: '2027-02-12T13:00' });
  const separate = FF.eventWindow({ startsAt: '2027-02-13T09:00', endsAt: '2027-02-13T11:00' });
  ok('overlapping windows clash', FF.windowsOverlap(a, b) === true);
  ok('back-to-back windows do NOT clash', FF.windowsOverlap(a, touching) === false);
  ok('different days do not clash', FF.windowsOverlap(a, separate) === false);
  ok('overlap is symmetric', FF.windowsOverlap(a, b) === FF.windowsOverlap(b, a));
  ok('a window inside another clashes', FF.windowsOverlap(
    FF.eventWindow({ startsAt: '2027-02-12T09:30', endsAt: '2027-02-12T10:00' }), a) === true);
  ok('null windows are safe', FF.windowsOverlap(null, a) === false && FF.windowsOverlap(a, null) === false);
}

group('E · clash detection');

const EV = (id, title, s, e) => ({ id, title, startsAt: s, endsAt: e });
const events = [
  EV('HACK', 'Hackathon', '2027-02-12T09:00', '2027-02-12T17:00'),
  EV('WEB', 'Web workshop', '2027-02-12T10:00', '2027-02-12T12:00'),
  EV('DES', 'Design sprint', '2027-02-12T14:00', '2027-02-12T16:00'),
  EV('QUIZ', 'Quiz night', '2027-02-13T18:00', '2027-02-13T20:00')
];
const reg = (eventId, name, email, extra) => Object.assign({
  regId: eventId + '-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
  eventId, name, email, phone: null, status: 'confirmed',
  submittedAt: '2026-12-01T09:00:00.000Z', checkedInAt: null
}, extra || {});

{
  const regs = [
    reg('HACK', 'Ananya Rajan', 'ananya@gec.ac.in'),
    reg('WEB', 'Ananya Rajan', 'ananya@gec.ac.in'),
    reg('QUIZ', 'Ananya Rajan', 'ananya@gec.ac.in')
  ];
  const c = FF.findClashes(events, regs);
  ok('one person in two overlapping events is one clash', c.length === 1, `${c.length} clashes`);
  ok('the clash names both events', c[0].a.title === 'Hackathon' && c[0].b.title === 'Web workshop');
  ok('overlap length is reported', c[0].overlapMinutes === 120, `${c[0].overlapMinutes} min`);
  ok('the person is reported once, not per registration', c[0].person.contact === 'ananya@gec.ac.in');
}

{
  const regs = [
    reg('WEB', 'Ananya Rajan', 'ananya@gec.ac.in'),
    reg('DES', 'Ananya Rajan', 'ananya@gec.ac.in')
  ];
  ok('back-to-back events for the same person: no clash', FF.findClashes(events, regs).length === 0);
}

{
  const regs = [
    reg('HACK', 'Ananya Rajan', 'ananya@gec.ac.in'),
    reg('WEB', 'Ananya R', 'a.rajan@nitc.ac.in')
  ];
  ok('same name, different email: NOT a clash', FF.findClashes(events, regs).length === 0);
}

{
  // Same person, entered three different ways: one row carries both
  // contacts, one carries only the email, one carries only the phone.
  // They are the same human, so HACK and WEB clash via the middle row.
  const regs = [
    reg('HACK', 'Ananya Rajan', 'ananya@gec.ac.in', { phone: '+919847012345' }),
    reg('WEB', 'A. Rajan', 'ananya@gec.ac.in', { phone: null }),
    reg('DES', 'Ananya R', null, { phone: '+919847012345' })
  ];
  const c = FF.findClashes(events, regs);
  ok('email-only row links to a phone-only row (transitive identity)', c.length === 2,
    c.map(x => x.a.eventId + '×' + x.b.eventId).join(','));
  ok('the linked person is reported once with an email as contact',
    c.every(x => x.person.contact.includes('@')), c[0].person.contact);
}

{
  const regs = [
    reg('HACK', 'Ananya Rajan', 'ananya@gec.ac.in'),
    reg('WEB', 'Ananya Rajan', 'ananya@gec.ac.in', { status: 'cancelled' })
  ];
  ok('a cancelled seat does not create a clash', FF.findClashes(events, regs).length === 0);
}

{
  const regs = [
    reg('HACK', 'Ananya Rajan', 'ananya@gec.ac.in', { status: 'waitlisted' }),
    reg('WEB', 'Ananya Rajan', 'ananya@gec.ac.in')
  ];
  ok('a waitlisted seat still counts as intent → clash flagged', FF.findClashes(events, regs).length === 1);
}

{
  const regs = [
    reg('HACK', 'Dev', 'dev@x.com'), reg('WEB', 'Dev', 'dev@x.com'), reg('DES', 'Dev', 'dev@x.com')
  ];
  const c = FF.findClashes(events, regs);
  // Hackathon 09-17 wraps both Web (10-12) and Design (14-16), but Web and
  // Design never meet each other. Two pairs is the correct answer — asking
  // for three would invent a clash and scare the organiser for no reason.
  ok('two pairs for a three-event day, not a full triangle', c.length === 2,
    c.map(x => x.a.eventId + '×' + x.b.eventId).join(','));
  ok('the non-overlapping pair is not reported', !c.some(x =>
    (x.a.eventId === 'WEB' && x.b.eventId === 'DES') || (x.a.eventId === 'DES' && x.b.eventId === 'WEB')));
  ok('pairs are ordered earliest-first',
    c.every(x => new Date(x.a.startsAt) <= new Date(x.b.startsAt)));
}

{
  const regs = [reg('HACK', 'NoContact', null, { phone: null }), reg('WEB', 'NoContact', null, { phone: null })];
  ok('a person with no email or phone cannot be clashed', FF.findClashes(events, regs).length === 0);
  ok('no registrations returns an empty list', FF.findClashes(events, []).length === 0);
  ok('no events returns an empty list', FF.findClashes([], regs).length === 0);
  ok('null inputs are safe',
    FF.findClashes(null, null).length === 0 && FF.findClashes(undefined, undefined).length === 0);
}

{
  const broken = [EV('X', 'No dates', null, null), EV('Y', 'Bad dates', 'soon', 'later')];
  const regs = [reg('X', 'A', 'a@b.com'), reg('Y', 'A', 'a@b.com')];
  ok('events without valid windows never produce a clash', FF.findClashes(broken, regs).length === 0);
}

{
  const regs = [
    reg('HACK', 'Ananya Rajan', 'ananya@gec.ac.in'),
    reg('WEB', 'Ananya Rajan', 'ananya@gec.ac.in'),
    reg('QUIZ', 'Someone Else', 'other@gec.ac.in')
  ];
  const c = FF.findClashes(events, regs);
  ok('unrelated people are not swept into the clash list', c.length === 1);
}

group('F · form → sheet columns');

const event = {
  id: 'HACK',
  fields: [
    { key: 'name', label: 'Full name', type: 'text', required: true },
    { key: 'email', label: 'Email address', type: 'email', required: true },
    { key: 'phone', label: 'Phone (WhatsApp)', type: 'phone', required: true },
    { key: 'college', label: 'College', type: 'college', required: true },
    { key: 'track', label: 'Choose your event', type: 'select', required: true, options: ['Hackathon', 'Workshop'] },
    { key: 'tshirt', label: 'T-shirt size', type: 'select', required: false, options: ['S', 'M', 'L'] },
    { key: 'diet', label: 'Food preference', type: 'text', required: false }
  ]
};

{
  const cols = FF.sheetColumns(event);
  ok('sheet has system + form + system columns',
    cols[0].key === 'regId' && cols[cols.length - 1].key === 'certificateId', `${cols.length} columns`);
  ok('sheet has one column per question', cols.filter(c => c.source === 'form').length === 7);
  ok('column labels follow the questions',
    cols.filter(c => c.source === 'form').map(c => c.label).join('|') ===
    'Full name|Email address|Phone (WhatsApp)|College|Choose your event|T-shirt size|Food preference');
  ok('reordering questions reorders columns', (() => {
    const swapped = Object.assign({}, event, { fields: [event.fields[1], event.fields[0]] });
    return FF.sheetColumns(swapped).filter(c => c.source === 'form').map(c => c.key).join(',') === 'email,name';
  })());
  ok('an event with no fields still yields a usable sheet', FF.sheetColumns({}).length === 5);
}

{
  const r = {
    regId: 'HACK-ABC1234', submittedAt: '2026-12-01T09:00:00.000Z', status: 'confirmed',
    checkedInAt: '2026-12-01T10:00:00.000Z', certificateId: 'CERT1|HACK|HACK-ABC1234|abcdef123456',
    answers: { name: 'Ananya Rajan', email: 'ananya@gec.ac.in', phone: '9847012345', college: 'GEC Palakkad', track: 'Hackathon', tshirt: 'M', diet: '' }
  };
  const row = FF.sheetRow(event, r);
  ok('row has every column', FF.sheetColumns(event).every(c => Object.prototype.hasOwnProperty.call(row, c.key)));
  ok('timestamps are human-readable, not raw ISO', /^\d{1,2} [A-Za-z]{3} \d{4}, /.test(row.submittedAt), row.submittedAt);
  ok('row values come from the answers', row.name === 'Ananya Rajan' && row.tshirt === 'M');
  ok('empty answer becomes an empty cell, not undefined', row.diet === '');
  ok('duplicate cancellation is spelled out in the sheet',
    FF.sheetRow(event, Object.assign({}, r, { status: 'cancelled', cancelledReason: 'duplicate' })).status === 'cancelled (duplicate)');
  ok('missing answer does not crash', FF.sheetRow(event, { regId: 'x', submittedAt: 'y', answers: {} }).name === '');
}

group('G · submission validation');

{
  const good = { name: 'Ananya Rajan', email: 'ANANYA@GEC.AC.IN', phone: '98470 12345', college: 'GEC Palakkad', track: 'Hackathon' };
  const v = FF.validateSubmission(event, good);
  ok('a complete submission passes', v.ok === true, JSON.stringify(v.errors));
  ok('email is normalised on the way in', v.clean.email === 'ananya@gec.ac.in');
  ok('phone keeps what was typed', v.clean.phone === '98470 12345');
  ok('normalised phone is available for matching', v.clean.phone__norm === '+919847012345');

  const missing = FF.validateSubmission(event, { name: 'X' });
  ok('required questions are enforced', missing.ok === false && missing.errors.email && missing.errors.phone);

  const badEmail = FF.validateSubmission(event, Object.assign({}, good, { email: 'nope' }));
  ok('a bad email is caught', badEmail.errors.email && /email/i.test(badEmail.errors.email));

  const badPhone = FF.validateSubmission(event, Object.assign({}, good, { phone: '12' }));
  ok('a too-short phone is caught', !!badPhone.errors.phone);

  const badSelect = FF.validateSubmission(event, Object.assign({}, good, { track: 'Something else' }));
  ok('an option outside the list is caught', !!badSelect.errors.track);

  const injected = FF.validateSubmission(event, Object.assign({}, good, { regId: 'HACK-EVIL', status: 'confirmed', secretAnswer: 'x' }));
  ok('a participant cannot inject system columns',
    injected.clean.regId === undefined && injected.clean.status === undefined && injected.clean.secretAnswer === undefined);

  const optional = FF.validateSubmission(event, good);
  ok('an optional question may be left blank', optional.ok === true && optional.clean.tshirt === '');

  ok('a field described only by label still round-trips',
    FF.validateSubmission({ fields: [{ key: 'q1', label: 'Why join?', type: 'textarea' }] }, { q1: 'To  build   things' })
      .clean.q1 === 'To build things');
}

group('H · new question keys');

{
  ok('label becomes a snake_case key', FF.fieldKey('T-shirt size') === 't_shirt_size');
  ok('punctuation is stripped', FF.fieldKey('Why join?!') === 'why_join');
  ok('a clash gets a suffix', FF.fieldKey('name', ['name']) === 'name_2');
  ok('two clashes get two suffixes', FF.fieldKey('name', ['name', 'name_2']) === 'name_3');
  ok('an empty label still yields a key', FF.fieldKey('') === 'question');
  ok('a very long label is truncated to something stable',
    FF.fieldKey('a'.repeat(80)).length === 32);
  ok('default form has the four essentials',
    FF.defaultFields().map(f => f.key).join(',') === 'name,email,phone,college');
}

group('I · contact extraction');

{
  const c = FF.contactOf(event, { name: 'Ananya Rajan', email: 'A@GEC.AC.IN', phone: '98470 12345' });
  ok('email is found and normalised', c.email === 'a@gec.ac.in');
  ok('phone is found and normalised', c.phone === '+919847012345');
  ok('name is found', c.name === 'Ananya Rajan');
  const renamed = { fields: [
    { key: 'q1', label: 'Your email', type: 'email' },
    { key: 'q2', label: 'WhatsApp number', type: 'phone' },
    { key: 'q3', label: 'Full Name', type: 'text' }
  ] };
  const c2 = FF.contactOf(renamed, { q1: 'x@y.com', q2: '9847012345', q3: 'Dev K' });
  ok('a form with invented question keys still yields a contact',
    c2.email === 'x@y.com' && c2.phone === '+919847012345' && c2.name === 'Dev K');
  ok('missing answers are safe', FF.contactOf(event, null).email === null);
}

/* ---------------------------------------------------------------- report */
const W = 76;
console.log('\n' + '═'.repeat(W));
/* ---------- Round 15: the waitlist queue must not hand a seat back ---------- */
{
  const FEAT = require('./features.js');
  const now = new Date().toISOString();
  const ev = { id: 'EVQ', capacity: 1 };
  const regs = [
    { regId: 'A', eventId: 'EVQ', status: 'confirmed', submittedAt: '2026-01-01T00:00:00Z' },
    { regId: 'B', eventId: 'EVQ', status: 'waitlisted', submittedAt: '2026-01-02T00:00:00Z' }
  ];
  const evFull = { id: 'EVQ', capacity: 2 };
  /* parking A (the person at the head) must give the seat to B, not to A */
  regs[0].status = 'waitlisted';
  const got = FEAT.promoteWaitlist(evFull, regs, 'parked by hand', 'A');
  ok('promote skips the row that was just parked', got && got.regId === 'B', got && got.regId);
  ok('the parked person stays parked', regs.find(r => r.regId === 'A').status === 'waitlisted');

  /* bulk park of several people excludes all of them */
  const regs2 = [
    { regId: 'A', eventId: 'EVQ2', status: 'waitlisted', submittedAt: '2026-01-01T00:00:00Z' },
    { regId: 'B', eventId: 'EVQ2', status: 'waitlisted', submittedAt: '2026-01-02T00:00:00Z' },
    { regId: 'C', eventId: 'EVQ2', status: 'waitlisted', submittedAt: '2026-01-03T00:00:00Z' }
  ];
  const got2 = FEAT.promoteWaitlist({ id: 'EVQ2', capacity: 5 }, regs2, 'bulk waitlist', ['A', 'B']);
  ok('bulk park excludes every parked row', got2 && got2.regId === 'C', got2 && got2.regId);

  /* someone who already lost a seat once queues behind someone who never had one */
  const regs3 = [
    { regId: 'A', eventId: 'EVQ3', status: 'waitlisted', submittedAt: '2025-01-01T00:00:00Z', promotedAt: '2025-06-01T00:00:00Z' },
    { regId: 'B', eventId: 'EVQ3', status: 'waitlisted', submittedAt: '2025-02-01T00:00:00Z' }
  ];
  const got3 = FEAT.promoteWaitlist({ id: 'EVQ3', capacity: 5 }, regs3, 'seat freed');
  ok('a previously-promoted row goes to the back of the queue', got3 && got3.regId === 'B', got3 && got3.regId);

  /* no capacity left means nobody moves */
  const regs4 = [
    { regId: 'A', eventId: 'EVQ4', status: 'confirmed', submittedAt: '2025-01-01T00:00:00Z' },
    { regId: 'B', eventId: 'EVQ4', status: 'waitlisted', submittedAt: '2025-02-01T00:00:00Z' }
  ];
  ok('a full event promotes nobody', FEAT.promoteWaitlist({ id: 'EVQ4', capacity: 1 }, regs4, 'x') === null);
}

console.log('  FORMFLOW v3 — ACCOUNTS · SCHEDULING · CLASHES · SHEETS');
console.log('═'.repeat(W));
for (const [st, name, detail] of rows) {
  if (st === 'GROUP') { console.log('\n  ' + name); continue; }
  console.log((st === 'PASS' ? '  ✓ ' : '  ✗ ') + name + (detail ? `  ⟨${detail}⟩` : ''));
}
console.log('\n' + '─'.repeat(W));
console.log(`  ${pass} passed, ${fail} failed, ${pass + fail} total`);
console.log('─'.repeat(W) + '\n');
process.exit(fail ? 1 : 0);
