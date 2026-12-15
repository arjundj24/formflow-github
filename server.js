/* ============================================================
   FormFlow API server — real persistence, real endpoints.
   Single-instance Node, no framework, no dependencies.

   Mirrors the shape the Google Sheets backend will have:
   every store call is async and returns plain records.
   ============================================================ */
'use strict';

/* A .env next to this file, before anything reads process.env. Real
   environment variables always win, so a host's dashboard settings are never
   overridden by a leftover file. */
require('./env.js').load(require('path').join(__dirname, '.env'));

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
/* Where the database lives. On a PaaS the app's own folder is rebuilt from the
   repository on every deploy, so the database has to sit on a mounted volume
   instead: FF_DATA_DIR=/data (a volume) keeps it; unset, it is data/db.json
   next to the code, which is right for a laptop and for a plain VPS. */
const DATA_DIR = process.env.FF_DATA_DIR
  ? path.resolve(process.env.FF_DATA_DIR)
  : path.join(ROOT, 'data');
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { /* reported below */ }
if (!fs.existsSync(DATA_DIR)) {
  console.error('Cannot create the data folder ' + DATA_DIR + ' — set FF_DATA_DIR to a writable path.');
  process.exit(1);
}
const DATA = path.join(DATA_DIR, 'db.json');
// Do not silently fall back to ephemeral files when a remote backend is
// requested. The Supabase adapter is under development, not production-ready.
const STORAGE_BACKEND = String(process.env.FF_STORAGE_BACKEND || 'local').trim().toLowerCase();
if (STORAGE_BACKEND !== 'local') {
  console.error('Storage backend "' + STORAGE_BACKEND + '" is not implemented. Refusing to start rather than using local storage.');
  process.exit(1);
}
const PORT = Number(process.env.PORT || 4173);
const HOST = '0.0.0.0';

/* ---------- load core (pure logic, shared with the browser) ---------- */
const FF = require('./core.js');
// Required here, not later, because it attaches the native password
// primitives to FF and the migration below hashes the demo password.
const AUTH = require('./auth.js');

/* ---------- tiny persistent store ---------- */
let db = { users: [], sessions: [], workspaces: [], events: [], regs: [], seq: 1 };

/* ---------- restoring a backup must not orphan the modules ----------
   auth.js and backup.js capture the db object ONCE, at mount/e attach time.
   A restore that swapped the reference (ctx.reloadDb(next)) left every route
   module still pointing at the previous object: the file on disk changed, the
   running process kept answering from the old data — writes were saved to the
   file and then silently vanished from memory. Restores now mutate this one
   object in place, key by key, so every holder sees the same data. */
function replaceDb(next) {
  Object.keys(db).forEach(k => { if (!(k in next)) delete db[k]; });
  Object.assign(db, next);
  return db;
}
function load() {
  try {
    if (fs.existsSync(DATA)) {
      const next = JSON.parse(fs.readFileSync(DATA, 'utf8'));
      if (!next || typeof next !== 'object' || Array.isArray(next) ||
          ['users', 'sessions', 'workspaces', 'events', 'regs'].some(k => k in next && !Array.isArray(next[k]))) {
        throw new Error('invalid database structure');
      }
      replaceDb(next);
    }
  } catch (e) {
    // Starting empty after a corrupt or unreadable database can overwrite the
    // only good copy and looks like a successful but empty deployment.
    console.error('Database could not be read. Refusing to start; preserve the data file and restore a verified backup:', e.message);
    process.exit(1);
  }
}
/* Sample data is for a laptop, not for people's registrations.
   The old build had one implicit event and no accounts, so the first run
   adopted it into a demo login — harmless on a dev machine, wrong on a real
   deployment: visitors would land in a console full of fake participants.
   An empty database (no events at all) starts empty unless FF_SEED_DEMO=1. */
const SEED_DEMO = String(process.env.FF_SEED_DEMO || '').toLowerCase() === '1'
  || ['1', 'true', 'yes'].includes(String(process.env.FF_SEED_DEMO || '').toLowerCase());

const BACKUPS = require('./backup.js').createBackups({ dataFile: DATA });
/* The copy that is not in the same building. Inert until FF_OFFSITE_REMOTE is
   set; it never blocks startup and never touches the request path. */
const OFFSITE = require('./offsite.js').createOffsite({ backups: BACKUPS, dataFile: DATA, getDb: () => db });
BACKUPS.attach(() => db);

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DATA + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
      fs.renameSync(tmp, DATA);          // atomic replace: never a half-written db
      BACKUPS.afterSave();               // rotates a snapshot every N saves
    } catch (e) {
      console.error('db write failed:', e.message);
    }
  }, 40);
}
load();
require('./features.js').ensureSchema(db);
/* One snapshot at boot, so there is always a copy from before this process
   started touching anything. */
BACKUPS.snapshot('auto', 'startup');

/* ---------- reminder scheduler ----------
   Every minute, look for reminders whose time has come and send them through
   the configured mailer. Deliberately conservative: no mailer means nothing is
   sent and nothing is marked sent, so switching SMTP on later still delivers
   them. Failures are recorded on the reminder and are not retried forever. */
const REMINDER_TICK_MS = Number(process.env.FF_REMINDER_TICK_MS || 60000);
let reminderBusy = false;
async function runReminders() {
  if (reminderBusy) return;
  reminderBusy = true;
  try {
    const mailer = require('./mail.js').mailer(process.env);
    if (!mailer.configured) return;
    const FEAT = require('./features.js');
    const at = Date.now();
    for (const ev of db.events) {
      for (const rem of FEAT.dueReminders(ev, at)) {
        const regs = db.regs.filter(r => r.eventId === ev.id && r.status !== 'cancelled' &&
          (rem.audience === 'all' || (rem.audience === 'waitlisted' ? r.status === 'waitlisted' : r.status === 'confirmed')) &&
          /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(r.email || '')));
        // Record successful recipients so transient failures and batches larger
        // than 500 can be retried without resending to everyone on each tick.
        const delivered = new Set(Array.isArray(rem.deliveredRegIds) ? rem.deliveredRegIds : []);
        const pending = regs.filter(r => r.regId && !delivered.has(r.regId));
        let sent = 0, failed = 0;
        for (const r of pending.slice(0, 500)) {
          try {
            await mailer.send({
              to: r.email,
              subject: rem.subject,
              text: rem.message + '\n\n' + ev.title,
              html: '<div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;padding:24px">'
                + '<h2 style="font-size:18px;color:#1a2927;margin:0 0 12px">' + String(ev.title).replace(/[<>&]/g, '') + '</h2>'
                + '<div style="white-space:pre-wrap;font-size:14px;line-height:1.6;color:#26332e">' + String(rem.message).replace(/[<>&]/g, '') + '</div></div>'
            });
            sent++;
            delivered.add(r.regId);
            rem.deliveredRegIds = [...delivered];
            save();
          } catch (e) {
            failed++;
          }
          await new Promise(r => setTimeout(r, 120));
        }
        rem.sent = delivered.size;
        rem.failed = failed;
        const remaining = regs.filter(r => !r.regId || !delivered.has(r.regId)).length;
        // A failed recipient, or a batch beyond the first 500, stays due.
        if (!remaining) rem.sentAt = now();
        console.log('reminder pass:', ev.title, '·', sent, 'sent,', failed, 'failed,', remaining, 'remaining');
      }
    }
    save();
  } catch (e) {
    console.error('reminder tick failed:', e.message);
  } finally {
    reminderBusy = false;
  }
}
setInterval(runReminders, REMINDER_TICK_MS).unref();
/* Also run once shortly after boot, so a reminder that came due while the
   server was off is not lost. */
setTimeout(runReminders, 5000).unref();

/* ---------- per-event mutex: capacity check + write must be atomic ----------
   In-memory only. Correct for a single process, which is the whole point of
   the design — one organiser's event, one lock. */
const locks = new Map();
function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  const next = prev.then(fn, fn);
  locks.set(key, next.then(() => {}, () => {}));
  return next;
}

/* ---------- helpers ---------- */
const now = () => new Date().toISOString();
const eventsOf = id => db.events.find(e => e.id === id);
const regsOf = id => db.regs.filter(r => r.eventId === id);

function countsOf(regs) {
  const c = { total: 0, confirmed: 0, waitlisted: 0, cancelled: 0, checkedIn: 0, certified: 0, duplicates: 0 };
  for (const r of regs) {
    c.total++;
    if (r.status === 'cancelled') c.cancelled++;
    else if (r.status === 'waitlisted') c.waitlisted++;
    else c.confirmed++;
    // A cancelled registration cannot count as "inside" or "certified" —
    // otherwise the dashboard can show more people inside than confirmed.
    if (r.checkedInAt && r.status !== 'cancelled') c.checkedIn++;
    if (r.certificateId && r.status !== 'cancelled') c.certified++;
    if (r.status === 'cancelled' && r.cancelledReason === 'duplicate') c.duplicates++;
  }
  c.active = c.confirmed + c.waitlisted;
  return c;
}

/* ---------- company/public shape of an event ----------
   The event secret must NEVER reach a participant's browser.
   It is only sent to the organiser console. */
function publicEvent(e) {
  return {
    id: e.id, title: e.title, tagline: e.tagline, venue: e.venue,
    eventDate: e.eventDate, deadline: e.deadline, capacity: e.capacity,
    waitlistEnabled: e.waitlistEnabled, waitlistCap: e.waitlistCap,
    /* The console reads these to decide whether to show a Money tab, a fee
       column or a team block. They were added on the write path and never
       surfaced here, so every fee/team screen looked empty while the data was
       correct in the database. */
    feeAmount: Number(e.feeAmount) || 0, feeNote: e.feeNote || '',
    teamMode: e.teamMode || { enabled: false, minSize: 1, maxSize: 6 },
    status: e.status, schemaVersion: e.schemaVersion,
    fields: e.fields, createdAt: e.createdAt, formHash: e.formHash
  };
}
function organiserEvent(e) {
  return Object.assign(publicEvent(e), {
    secret: e.secret, opens: e.opens, closes: e.closes,
    reminderCount: (e.reminders || []).length,
    acceptingResponses: e.acceptingResponses !== false
  });
}

/* ---------- seed a demo event so the preview is never empty ----------
   Off on a real deployment: FF_SEED_DEMO=1 brings it back. A brand-new club
   should see an empty console with a "create your first event" button, not
   somebody else's sample hackathon with fake registrations in it. */
function seed() {
  if (db.events.length || !SEED_DEMO) return;
  const ev = {
    id: 'TF27',
    title: 'TechFest 2027',
    tagline: 'A day of building, learning and competing. Register below to reserve your place.',
    venue: 'Main Auditorium, Govt. Engineering College',
    eventDate: '2027-02-12T09:00',
    deadline: new Date(Date.now() + 86400000 * 21).toISOString(),
    capacity: 120,
    waitlistEnabled: true,
    waitlistCap: 40,
    status: 'published',
    acceptingResponses: true,
    schemaVersion: 1,
    secret: crypto.randomBytes(32).toString('hex'),
    createdAt: now(),
    fields: [
      { key: 'name',    label: 'Full name',         type: 'text',   required: true, maxLength: 120, placeholder: 'As on your college ID' },
      { key: 'email',   label: 'Email address',      type: 'email',  required: true, placeholder: 'you@example.com' },
      { key: 'phone',   label: 'Phone number',   type: 'phone',  required: true, placeholder: '+91 98765 43210' },
      { key: 'college', label: 'College',            type: 'text',   required: true, maxLength: 120, placeholder: 'e.g. GEC Palakkad' },
      { key: 'track',   label: 'Choose your event',  type: 'select', required: true, options: ['Hackathon', 'Web workshop', 'Design sprint'] }
    ]
  };
  ev.formHash = FF.hmacSha256Hex(ev.secret, JSON.stringify(ev.fields)).slice(0, 12);
  db.events.push(ev);

  const people = [
    ['Ananya Rajan', 'ananya.r@example.com', '9847012345', 'Hackathon', 'GEC Palakkad'],
    ['Rahul Pillai', 'rahul.p@example.com', '9846123456', 'Web workshop', 'NIT Calicut'],
    ['Meera Suresh', 'meera.s@example.com', '9895234567', 'Design sprint', 'GEC Thrissur'],
    ['Dev Krishnan', 'dev.k@example.com', '9847345678', 'Hackathon', 'CUSAT'],
    ['അനന്യ രാജൻ', 'malayalam@example.com', '9744567890', 'Web workshop', 'GEC Palakkad'],
    ['Nikhil "Nick" Menon', 'nikhil.m@example.com', '9845678901', 'Hackathon', 'NIT Calicut'],
    ['Fatima Beevi', 'fatima.b@example.com', '9896789012', 'Design sprint', 'GEC Thrissur'],
    ['Arjun Nair', 'arjun.n@example.com', '9847890123', 'Web workshop', 'CUSAT']
  ];
  const made = [];
  for (const [name, email, phone, track, college] of people) {
    const r = makeReg(ev, { name, email, phone, college, track }, 'confirmed');
    db.regs.push(r);
    made.push(r);
  }
  for (const r of made.slice(0, 5)) r.checkedInAt = now();
  save();
}

function makeReg(ev, answers, status) {
  const reg = {
    regId: 'TF27-' + FF.randomId(7),
    eventId: ev.id,
    schemaVersion: ev.schemaVersion,
    submittedAt: now(),
    answers: Object.assign({}, answers),
    name: FF.normName(answers.name),
    email: FF.normEmail(answers.email),
    phone: FF.normPhone(answers.phone),
    status,
    checkedInAt: null,
    certificateId: null
  };
  reg.ticket = FF.signTicket(ev.secret, ev.id, reg.regId);
  return reg;
}

/* ---------- v3: submit into an event described by its own field list ----------
   Accounts and workspaces live in auth.js, but the actual registration write
   stays here so capacity + the per-event mutex remain in one place. */
function submitToEvent(ev, cleanAnswers, contact, counts, team) {
  const e = ev;
  let status = 'confirmed';
  /* Recount INSIDE the lock. The caller's `counts` was taken before the lock
     was acquired, so under a burst every concurrent request saw the same
     "12 confirmed, 48 seats left" and all of them were admitted — 112 people
     in a 60-seat room. This is the fix: the seat decision is made against the
     rows that exist at the moment of the write. */
  const live = countsOf(regsOf(e.id));
  if (e.capacity && live.confirmed >= e.capacity) {
    /* Waitlist when the organiser allows it; otherwise the caller must be told
       the room is full, not silently squeezed in. `full` is checked below. */
    status = e.waitlistEnabled === false || (e.waitlistCap && live.waitlisted >= e.waitlistCap) ? 'full' : 'waitlisted';
  }
  const reg = {
    regId: e.id + '-' + FF.randomId(7),
    eventId: e.id,
    schemaVersion: e.schemaVersion,
    submittedAt: now(),
    answers: Object.assign({}, cleanAnswers),
    name: contact.name || (cleanAnswers.name || ''),
    email: contact.email || null,
    phone: contact.phone || null,
    status,
    checkedInAt: null,
    certificateId: null,
    paid: ev.feeAmount > 0 ? { status: 'unpaid', amount: Number(ev.feeAmount) || 0, at: null, by: null } : null,
    team: team || null
  };
  if (status === 'full') return null;          /* caller answers 409 */
  reg.ticket = FF.signTicket(e.secret, e.id, reg.regId);
  db.regs.push(reg);
  save();
  return reg;
}

/* ---------- registration logic (mirrors LocalStore.submit) ---------- */
function submit(eventId, answers) {
  return withLock(eventId, async () => {
    const e = eventsOf(eventId);
    if (!e) throw httpError(404, 'event-not-found', 'Event not found');
    if (e.status !== 'published') throw httpError(403, 'not-published', 'Registrations are not open');

    const ds = FF.deadlineState(e);
    if (!ds.open) throw httpError(403, 'deadline-passed', 'Registration closed' + (e.deadline ? ' on ' + e.deadline.slice(0, 10) : ''));

    const errs = FF.validateAnswers(e, answers);
    if (Object.keys(errs).length) {
      const err = httpError(422, 'validation', 'Please check the form');
      err.errors = errs;
      throw err;
    }

    const regs = regsOf(eventId);
    const dup = FF.duplicateOf(regs, answers);
    if (dup) {
      const err = httpError(409, 'duplicate', 'Already registered');
      err.on = dup.on;
      err.existing = { regId: dup.reg.regId, submittedAt: dup.reg.submittedAt, status: dup.reg.status };
      throw err;
    }

    const c = countsOf(regs);
    let status = 'confirmed';
    if (e.capacity && c.confirmed >= e.capacity) {
      if (!e.waitlistEnabled) throw httpError(409, 'capacity', 'This event is full');
      if (e.waitlistCap && c.waitlisted >= e.waitlistCap) throw httpError(409, 'waitlist-full', 'Waitlist is full');
      status = 'waitlisted';
    }

    const reg = makeReg(e, answers, status);
    db.regs.push(reg);
    save();
    return reg;
  });
}

function cancel(eventId, regId) {
  return withLock(eventId, async () => {
    const r = db.regs.find(x => x.eventId === eventId && x.regId === regId);
    if (!r) throw httpError(404, 'not-found', 'Registration not found');
    if (r.status === 'cancelled') return { reg: r, promoted: null };
    // They are physically inside. Cancelling the record cannot un-admit them,
    // and it would make "inside" exceed "confirmed". Refuse and explain.
    if (r.checkedInAt) {
      throw httpError(409, 'already-checked-in',
        'Cannot cancel: this person already checked in. Use the check-in log if this is a dispute.');
    }
    r.status = 'cancelled';
    let promoted = null;
    const e = eventsOf(eventId);
    if (e && e.capacity) {
      const wl = db.regs
        .filter(x => x.eventId === eventId && x.status === 'waitlisted')
        .sort((a, b) => (a.submittedAt < b.submittedAt ? -1 : 1));
      if (wl.length) { wl[0].status = 'confirmed'; promoted = wl[0]; }
    }
    save();
    return { reg: r, promoted };
  });
}

function checkIn(eventId, rawTicket) {
  return withLock('scan:' + eventId, async () => {
    const e = eventsOf(eventId);
    if (!e) throw httpError(404, 'event-not-found', 'Unknown event');
    const v = FF.verifyTicket(e.secret, eventId, rawTicket);
    if (!v.ok) throw httpError(400, v.reason, 'Invalid ticket');

    const r = db.regs.find(x => x.eventId === eventId && x.regId === v.regId);
    if (!r) throw httpError(404, 'unknown-registration', 'Ticket not found in this list');
    if (r.status === 'cancelled') throw httpError(409, 'cancelled', 'Registration was cancelled');
    if (r.checkedInAt) {
      const err = httpError(409, 'duplicate-scan', 'Already checked in');
      err.at = r.checkedInAt;
      throw err;
    }
    if (r.status === 'waitlisted') throw httpError(409, 'waitlisted', 'On the waitlist');

    r.checkedInAt = now();
    save();
    return { ok: true, reg: publicReg(r) };
  });
}

function publicReg(r) {
  return {
    regId: r.regId, eventId: r.eventId, name: r.name, email: r.email, phone: r.phone,
    // Imported rows keep college/track top-level (no form schema to answer),
    // so pass them through or the console shows empty College/Track columns.
    college: r.college || null, track: r.track || null,
    cancelledReason: r.cancelledReason || null,
    answers: r.answers, status: r.status, checkedInAt: r.checkedInAt,
    certificateId: r.certificateId, submittedAt: r.submittedAt,
    schemaVersion: r.schemaVersion, ticket: r.ticket
  };
}

function httpError(status, code, message) {
  const e = new Error(message);
  e.status = status;
  e.code = code;
  return e;
}

/* ---------- request plumbing ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
};

/* Build stamp: every asset URL carries it, and /api/health reports it, so a
   browser running an older app.js can be spotted in one request. */
const BUILD = (() => {
  try {
    const h = require('crypto').createHash('sha1');
    for (const f of ['public/index.html', 'public/app.js', 'public/form.html']) {
      try { h.update(fs.readFileSync(path.join(__dirname, f))); } catch (e) {}
    }
    return h.digest('hex').slice(0, 10);
  } catch (e) { return 'dev'; }
})();

function send(res, status, body, type) {
  const headers = {
    'Content-Type': type || 'application/json; charset=utf-8',
    /* Static and API alike: this app ships fixes often, and a cached app.js
       is indistinguishable from a broken one to the person using it. */
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    'Pragma': 'no-cache',
    'Expires': '0',
    'X-FormFlow-Build': BUILD,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  };
  res.writeHead(status, headers);
  res.end(body);
}
const json = (res, status, obj) => send(res, status, JSON.stringify(obj));

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let tooBig = false;
    req.on('data', chunk => {
      raw += chunk;
      if (raw.length > (global.__FF_MAX_BODY || 2_000_000) && !tooBig) {   // configurable, default 2MB
        tooBig = true;
        reject(httpError(413, 'payload-too-large', 'Request body too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (tooBig) return;
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); }
      catch (e) { reject(httpError(400, 'bad-json', 'Malformed JSON')); }
    });
    req.on('error', reject);
  });
}

/* index.html is the one document that must never be stale, so its asset URLs
   are stamped with the current build at serve time. */
function stampHtml(buf) {
  return Buffer.from(String(buf).split('?v=BUILD').join('?v=' + BUILD));
}

const CLIENT_LOG = [];

function serveStatic(req, res, urlPath) {
  urlPath = String(urlPath).split('?')[0];
  let rel = urlPath === '/' ? '/index.html' : urlPath;
  const file = path.join(PUB, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(PUB)) return send(res, 403, 'Forbidden', 'text/plain');
  fs.readFile(file, (err, buf) => {
    if (err) {
      // SPA-ish fallback: unknown paths get the console
      fs.readFile(path.join(PUB, 'index.html'), (e2, b2) =>
        e2 ? send(res, 404, 'Not found', 'text/plain') : send(res, 200, stampHtml(b2), MIME['.html']));
      return;
    }
    if (path.extname(file) === '.html') buf = stampHtml(buf);
    const etag = '"' + buf.length.toString(16) + '-' + (require('crypto').createHash('sha1').update(buf).digest('hex').slice(0, 12)) + '"';
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { 'ETag': etag, 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', 'X-FormFlow-Build': BUILD });
      return res.end();
    }
    res.setHeader('ETag', etag);
    send(res, 200, buf, MIME[path.extname(file)] || 'application/octet-stream');
  });
}

/* ---------- migration: adopt pre-v3 data into a demo account ----------
   The old build had one implicit event (TF27) and no users. Rather than
   throwing that away on upgrade — which would look like data loss — we give
   it an owner, a workspace and real start/end times so the clash detector
   has something honest to work with. Idempotent: runs once, then the marker
   stops it. */
function migrate() {
  if (db.migratedV3) return;
  db.users = db.users || [];
  db.sessions = db.sessions || [];
  db.workspaces = db.workspaces || [];

  const ownerless = db.events.filter(e => !e.ownerId);
  if (ownerless.length && !SEED_DEMO) {
    /* Nothing to adopt: leave them unowned rather than inventing an account
       whose password would be printed in the logs of a public site. */
    ownerless.forEach(e => { e.acceptingResponses = e.acceptingResponses !== false; });
  } else if (ownerless.length) {
    const crypto2 = require('crypto');
    const demoUser = {
      id: 'USR-DEMO0001',
      email: 'demo@formflow.local',
      name: 'Demo Organiser',
      // password: formflow-demo — printed at boot so it is not a secret
      passwordHash: FF.hashPasswordNative('formflow-demo'),
      provider: 'password',
      avatar: 'DO',
      createdAt: now(),
      activeWorkspaceId: 'WSP-DEMO0001'
    };
    if (!db.users.some(u => u.id === demoUser.id)) db.users.push(demoUser);

    const ws = {
      id: 'WSP-DEMO0001',
      name: 'GEC College Club',
      slug: 'gec-college-club',
      college: 'GEC Palakkad',
      ownerId: demoUser.id,
      members: [],
      createdAt: now()
    };
    if (!db.workspaces.some(w => w.id === ws.id)) db.workspaces.push(ws);

    ownerless.forEach(e => {
      e.ownerId = demoUser.id;
      e.workspaceId = ws.id;
      e.slug = e.slug || String(e.id).toLowerCase();
      // give the demo event a real window so clashes are computed, not guessed
      if (!e.startsAt) e.startsAt = e.eventDate || new Date(Date.now() + 86400000 * 60).toISOString().slice(0, 16);
      if (!e.endsAt) e.endsAt = new Date(new Date(e.startsAt).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 16);
      e.acceptingResponses = e.acceptingResponses !== false;
      if (!e.slug) e.slug = String(e.id).toLowerCase();
    });
  }
  db.migratedV3 = true;
  save();
}
migrate();

/* ---------- v3 route table (auth.js) ---------- */
const v3routes = AUTH.mount({
  db, save, json, readBody, now, countsOf, submitToEvent, withLock,
  /* snapshots + restore, so a delete is undoable */
  backups: BACKUPS, dataFile: DATA, reloadDb: replaceDb, offsite: OFFSITE,
  httpError,
  /* real outgoing mail, if FF_SMTP_URL is configured; otherwise an object
     that says so instead of silently doing nothing */
  mail: require('./mail.js').mailer(process.env),
  /* Google sign-in settings, read once at boot like everything else */
  env: process.env
});

AUTH.guardEvent = AUTH.mount.guardEvent;
AUTH.sheetFor = AUTH.mount.sheetFor;

/* ---------- routes ---------- */
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));
  const p = u.pathname;

  /* ---------- CORS ----------
     The app is normally served from the same origin, and then none of this
     matters. But when it is embedded (an iframe with sandbox="allow-scripts",
     a preview panel, a field-check-in tablet on another device) the origin is
     literally "null", and every fetch is refused before it reaches us. Without
     these headers the page renders and then does nothing at all — the buttons
     look dead. Echoing the caller's origin keeps same-origin users unaffected
     while letting a null-origin embed work. */
  {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
      /* Every header the client may put a token on. A custom header triggers a
         preflight, so omitting one here silently blocks the request rather
         than rejecting it with a readable error. */
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Session-Token, X-Requested-With');
      res.setHeader('Access-Control-Expose-Headers', 'X-FormFlow-Build');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (req.method === 'OPTIONS') {
      // A sandboxed frame sends a preflight before every JSON POST.
      res.writeHead(204);
      return res.end();
    }
  }

  try {
    /* --- legacy event routes need the same ownership check as v3 ---
       These are the v2 endpoints (register, registrations, checkin, import,
       certificates, export). They used to be wide open, which meant anyone
       who could reach the port was an organiser. Now an event route demands a
       session and workspace access; anything that is genuinely public
       (/api/public/…, /api/verify/…, /api/f/…) is exempt. */
    const legacyEvent = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)(\/|$)/);
    const isPublicPath = p.startsWith('/api/public/') || p.startsWith('/api/verify/') || p.startsWith('/api/f/')
      || p === '/api/health' || p === '/healthz' || p.startsWith('/api/auth/') || p.startsWith('/api/workspaces')
      || p === '/api/dashboard' || p === '/api/clashes' || p === '/api/events'
      /* Genuinely public, and each one proves itself: the calendar has no
         participant data, find-registration needs email+phone, and a ticket is
         an HMAC the participant already holds. */
      || p === '/api/find-registration'
      || /^\/api\/events\/[A-Za-z0-9_-]+\/calendar\.ics$/.test(p);
    if (p.startsWith('/api/') && legacyEvent && !isPublicPath) {
      const gate = AUTH.guardEvent(req, legacyEvent[1]);
      if (gate.error) return json(res, gate.error, {
        code: gate.error === 401 ? 'no-session' : 'not-found',
        message: gate.error === 401 ? 'Sign in first.' : 'Event not found.'
      });
    }

    /* --- wake + work tick ---
       A free host pauses the app after a few quiet minutes, and a paused app
       cannot check whether a reminder is due. An external cron (GitHub Actions,
       cron-job.org, Render's own cron) calls this every ten minutes: it answers
       instantly, so the instance stays awake, and it runs the reminder pass, so
       reminders go out on a schedule even on a plan with no background jobs.

       Guarded by a shared token because it can send mail. With FF_TICK_TOKEN
       unset it only reports — it never sends, so an unconfigured deployment
       cannot be used to mail people. */
    if (p === '/api/internal/tick' && req.method === 'GET') {
      const want = String(process.env.FF_TICK_TOKEN || '');
      const got = String(req.headers['x-tick-token'] || '');
      if (!want) return json(res, 503, { ok: false, code: 'tick-not-configured',
        message: 'Set FF_TICK_TOKEN to enable the scheduled tick.' });
      const a = Buffer.from(want), b = Buffer.from(got);
      if (a.length !== b.length || !require('crypto').timingSafeEqual(a, b))
        return json(res, 401, { ok: false, code: 'bad-tick-token', message: 'Wrong or missing X-Tick-Token.' });
      const started = Date.now();
      await runReminders();
      /* A cheap integrity check alongside: a host that has restarted has an
         empty (or rolled-back) database, and this says so in one request. */
      return json(res, 200, {
        ok: true, woke: true, ms: Date.now() - started,
        events: db.events.length, regs: db.regs.length, users: db.users.length,
        upSince: new Date(Date.now() - Math.round(process.uptime() * 1000)).toISOString(),
        t: now()
      });
    }

    /* --- health probe ---
       Every hosting platform polls one of these. It answers before the API
       router and without any session, both so a health check never trips the
       login throttle and so the deployment shows green while the app is up. */
    if (req.method === 'GET' && (p === '/healthz' || p === '/api/healthz'))
      return json(res, 200, { ok: true, build: BUILD, events: db.events.length, regs: db.regs.length, t: now() });

    /* --- public API --- */
    if (p.startsWith('/api/')) {
      /* v3 routes (accounts, workspaces, events, clashes, public forms)
         are tried first. They own their own paths under /api/auth,
         /api/workspaces, /api/dashboard, /api/clashes and /api/f/<id>. */
      for (const [method, pattern, handler] of v3routes) {
        if (req.method !== method) continue;
        const hit = p.match(pattern);
        if (hit) return await handler(req, res, hit);
      }

      /* Client-side diagnostics sink. The sign-in trail posts itself here, so a
         failure in the preview pane can be read from the server instead of
         asking a person to copy a screenshot. In-memory, capped, and readable
         with GET /api/client-log. */
      if (req.method === 'POST' && p === '/api/client-log') {
        const b = await readBody(req);
        CLIENT_LOG.push({ t: now(), step: String(b.step || '').slice(0, 80), detail: String(b.detail || '').slice(0, 800), ua: String(b.ua || '').slice(0, 160) });
        if (CLIENT_LOG.length > 200) CLIENT_LOG.splice(0, CLIENT_LOG.length - 200);
        return json(res, 200, { ok: true });
      }
      if (req.method === 'GET' && p === '/api/client-log') {
        const clear = /[?&]clear=1/.test(req.url || '');
        const out = CLIENT_LOG.slice();
        if (clear) CLIENT_LOG.length = 0;
        return json(res, 200, { count: out.length, entries: out });
      }

      if (req.method === 'GET' && p === '/api/health')
        return json(res, 200, { ok: true, build: BUILD, events: db.events.length, regs: db.regs.length, t: now() });

      let m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)$/);
      if (req.method === 'GET' && m) {
        const e = eventsOf(m[1]);
        if (!e) return json(res, 404, { code: 'event-not-found', message: 'Event not found' });
        return json(res, 200, organiserEvent(e));
      }

      // participant-facing: no secret, no other people's data
      m = p.match(/^\/api\/public\/events\/([A-Za-z0-9_-]+)$/);
      if (req.method === 'GET' && m) {
        const e = eventsOf(m[1]);
        if (!e) return json(res, 404, { code: 'event-not-found', message: 'Event not found' });
        const c = countsOf(regsOf(e.id));
        return json(res, 200, Object.assign(publicEvent(e), {
          seatsLeft: e.capacity ? Math.max(0, e.capacity - c.confirmed) : null,
          counts: { confirmed: c.confirmed, waitlisted: c.waitlisted }
        }));
      }

      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/register$/);
      if (req.method === 'POST' && m) {
        const body = await readBody(req);
        const reg = await submit(m[1], body.answers || {});
        return json(res, 201, { ok: true, registration: publicReg(reg) });
      }

      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/registrations$/);
      if (req.method === 'GET' && m) {
        const regs = regsOf(m[1]).map(publicReg);
        const c = countsOf(regsOf(m[1]));
        return json(res, 200, { registrations: regs, counts: c });
      }

      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/registrations\/([A-Za-z0-9-]+)\/cancel$/);
      if (req.method === 'POST' && m) {
        const out = await cancel(m[1], m[2]);
        return json(res, 200, {
          ok: true,
          cancelled: publicReg(out.reg),
          promoted: out.promoted ? publicReg(out.promoted) : null
        });
      }

      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/checkin$/);
      if (req.method === 'POST' && m) {
        const body = await readBody(req);
        const out = await checkIn(m[1], body.ticket);
        return json(res, 200, out);
      }

      /* ---------- IMPORT (coordinator-only model) ----------
         The coordinator's data now comes from an OUTSIDE form, so it
         arrives as a spreadsheet rather than a POST /register. */
      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/import\/preview$/);
      if (req.method === 'POST' && m) {
        const body = await readBody(req);
        if (!body.csv) return json(res, 400, { code: 'no-csv', message: 'No CSV supplied' });
        const parsed = FF.parseCSV(body.csv);
        if (!parsed.rows.length) return json(res, 422, { code: 'empty-csv', message: 'No data rows found' });

        const mapping = body.mapping && Object.keys(body.mapping).length
          ? body.mapping : FF.guessMapping(parsed.headers);

        const mapped = parsed.rows.map((raw, i) => FF.mapRow(raw, mapping, i));
        const groups = FF.findDuplicateGroups(mapped);
        const missingName = mapped.filter(r => !r.name).length;
        const missingContact = mapped.filter(r => !r.email && !r.phone).length;

        // What the trim would actually do, so the coordinator sees the
        // number BEFORE pressing import rather than in a toast afterwards.
        const ev = eventsOf(m[1]);
        const capacity = ev && ev.capacity ? ev.capacity : null;
        // A duplicate does not take a seat, so the plan must count only the
        // rows that will still be live after de-duplication — otherwise the
        // warning promises more waitlisting than actually happens.
        const named = mapped.filter(r => r.name).length;
        const duplicateSeats = groups.reduce((n, g) => n + g.regs.length - 1, 0);
        const liveRows = Math.max(0, named - duplicateSeats);
        const capacityPlan = {
          capacity,
          duplicateSeats,
          liveRows,
          willConfirm: capacity ? Math.min(capacity, liveRows) : liveRows,
          willWaitlist: capacity ? Math.max(0, liveRows - capacity) : 0
        };

        return json(res, 200, {
          headers: parsed.headers,
          mapping,
          total: mapped.length,
          duplicates: groups,
          capacityPlan,
          issues: { missingName, missingContact },
          sample: mapped.slice(0, 5).map(r => ({
            name: r.name, email: r.email, phone: r.phone,
            college: r.college, track: r.track, submittedAt: r.submittedAt
          }))
        });
      }

      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/import$/);
      if (req.method === 'POST' && m) {
        const e = eventsOf(m[1]);
        if (!e) return json(res, 404, { code: 'event-not-found', message: 'Event not found' });
        const body = await readBody(req);
        if (!body.csv) return json(res, 400, { code: 'no-csv', message: 'No CSV supplied' });
        const parsed = FF.parseCSV(body.csv);
        if (!parsed.rows.length) return json(res, 422, { code: 'empty-csv', message: 'No data rows found' });

        const mapping = body.mapping && Object.keys(body.mapping).length
          ? body.mapping : FF.guessMapping(parsed.headers);

        const mapped = parsed.rows.map((raw, i) => FF.mapRow(raw, mapping, i));

        // assign ids + tickets so imported people can still be scanned
        mapped.forEach(r => {
          r.eventId = e.id;
          r.regId = e.id + '-' + FF.randomId(7);
          r.ticket = FF.signTicket(e.secret, e.id, r.regId);
        });

        const mode = body.mode === 'replace' ? 'replace' : 'append';
        if (mode === 'replace') {
          db.regs = db.regs.filter(x => x.eventId !== e.id);
        } else {
          /* Append mode: skip anyone already on this event's list.
             FF.duplicateOf is the wrong tool here — it deliberately ignores
             cancelled rows so a person can re-register after cancelling. The
             row we cancelled *because it was a duplicate* is exactly the row
             that must keep blocking them, otherwise every append re-adds the
             same person and the sheet grows a duplicate per import. */
          const existing = regsOf(e.id);
          const seenEmails = new Set(existing.map(x => x.email).filter(Boolean));
          const seenPhones = new Set(existing.map(x => x.phone).filter(Boolean));
          var kept = [];
          mapped.forEach(cand => {
            const em = FF.normEmail(cand.email);
            const ph = FF.normPhone(cand.phone);
            if (em && seenEmails.has(em)) return;
            if (ph && seenPhones.has(ph)) return;
            if (em) seenEmails.add(em);
            if (ph) seenPhones.add(ph);
            kept.push(cand);
          });
          mapped.length = 0;
          Array.prototype.push.apply(mapped, kept);
        }

        mapped.forEach(r => db.regs.push(r));

        // Google Forms cannot block a second submission, so the same person
        // can appear twice. We MARK the later one rather than delete it: the
        // organiser can still see what came in. Earliest submission keeps the seat.
        const groups = FF.findDuplicateGroups(regsOf(e.id));
        groups.forEach(g => {
          const rows = g.regs
            .map(x => db.regs.find(r => r.regId === x.regId))
            .filter(Boolean)
            .sort((a, b) => new Date(a.submittedAt) - new Date(b.submittedAt));
          rows.slice(1).forEach(r => {
            r.status = 'cancelled';
            r.cancelledReason = 'duplicate';
          });
        });

        if (body.rebalance !== false && e.capacity) {
          FF.assignCapacity(regsOf(e.id), e.capacity, e.waitlistCap);
        }
        save();
        const c = countsOf(regsOf(e.id));
        /* Imports are the one bulk change with no per-row trace, so the log
           entry is written here: "470 rows appeared overnight" needs an answer. */
        try {
          const FEAT = require('./features.js');
          FEAT.logActivity(db, {
            workspaceId: e.workspaceId, eventId: e.id,
            actor: 'organiser',
            action: 'import.csv',
            detail: mapped.length + ' row(s) imported into ' + e.title
          });
        } catch (err) { /* the log must never fail an import */ }
        const c2 = countsOf(regsOf(e.id));
        return json(res, 200, {
          ok: true, mode,
          imported: mapped.length,
          skipped: Math.max(0, mapped.length - c2.active),
          duplicatesMarked: c2.duplicates,
          counts: c2
        });
      }

      // re-run capacity assignment (over-collect → trim to N)
      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/rebalance$/);
      if (req.method === 'POST' && m) {
        const e = eventsOf(m[1]);
        if (!e) return json(res, 404, { code: 'event-not-found', message: 'Event not found' });
        const body = await readBody(req);
        const cap = body.capacity !== undefined ? (body.capacity ? Number(body.capacity) : null) : e.capacity;
        const wl = body.waitlistCap !== undefined ? (body.waitlistCap ? Number(body.waitlistCap) : null) : e.waitlistCap;
        e.capacity = cap; e.waitlistCap = wl;
        FF.assignCapacity(regsOf(e.id), cap, wl);
        save();
        return json(res, 200, { ok: true, counts: countsOf(regsOf(e.id)) });
      }

      // a realistic Google Forms export, for the demo
      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/sample-export\.csv$/);
      if (req.method === 'GET' && m) {
        const rows = [
          ['Timestamp', 'Full Name', 'Email Address', 'Phone Number', 'College Name', 'Choose your event'],
          ['2026-12-01 09:14:02', 'Ananya Rajan', 'ananya.r@example.com', '9847012345', 'GEC Palakkad', 'Hackathon'],
          ['2026-12-01 09:15:41', 'Rahul Pillai', 'rahul.p@example.com', '9846123456', 'NIT Calicut', 'Web workshop'],
          ['2026-12-01 09:17:10', 'Meera Suresh', 'meera.s@example.com', '9895234567', 'GEC Thrissur', 'Design sprint'],
          ['2026-12-01 09:19:55', 'Dev Krishnan', 'dev.k@example.com', '9847345678', 'CUSAT', 'Hackathon'],
          ['2026-12-01 09:22:31', 'അനന്യ രാജൻ', 'malayalam@example.com', '9744567890', 'GEC Palakkad', 'Web workshop'],
          ['2026-12-01 09:24:08', 'Nikhil "Nick" Menon', 'nikhil.m@example.com', '9845678901', 'NIT Calicut', 'Hackathon'],
          ['2026-12-01 09:26:44', 'Fatima Beevi', 'fatima.b@example.com', '9896789012', 'GEC Thrissur', 'Design sprint'],
          ['2026-12-01 09:31:19', 'Arjun Nair', 'arjun.n@example.com', '9847890123', 'CUSAT', 'Web workshop'],
          ['2026-12-01 09:33:50', 'Sneha Kurup', 'sneha.k@example.com', '9748901234', 'GEC Palakkad', 'Hackathon'],
          ['2026-12-01 09:35:02', 'Vivek Menon', 'vivek.m@example.com', '9899012345', 'TKM College', 'Web workshop'],
          ['2026-12-01 09:41:27', 'Ananya Rajan', 'ananya.r@example.com', '9847012345', 'GEC Palakkad', 'Hackathon'],
          ['2026-12-01 09:44:13', 'R Rajesh', 'rajesh.r@example.com', '+91 98470 55555', 'GEC Idukki', 'Design sprint'],
          ['2026-12-01 09:47:38', 'Rajesh R', 'rajesh.raj@example.com', '098470 55555', 'GEC Idukki', 'Design sprint'],
          ['2026-12-01 09:52:09', 'Lakshmi P', 'lakshmi@example.com', '9866123456', 'GEC Kannur', 'Hackathon']
        ];
        const csv = '\ufeff' + FF.toCSV(rows);
        res.writeHead(200, {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="google-forms-export.csv"',
          'Cache-Control': 'no-store'
        });
        return res.end(csv);
      }

      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/certificates\/issue$/);
      if (req.method === 'POST' && m) {
        const regs = regsOf(m[1]);
        const issued = [];
        for (const r of regs) {
          if (r.checkedInAt && r.status === 'confirmed') {
            if (!r.certificateId) r.certificateId = 'CERT-' + r.eventId + '-' + FF.randomId(6);
            issued.push(publicReg(r));
          }
        }
        save();
        return json(res, 200, { ok: true, issued });
      }

      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/publish$/);
      if (req.method === 'POST' && m) {
        const e = eventsOf(m[1]);
        if (!e) return json(res, 404, { code: 'event-not-found', message: 'Event not found' });
        const body = await readBody(req);
        if (body.title != null) e.title = String(body.title).slice(0, 200);
        if (body.tagline != null) e.tagline = String(body.tagline).slice(0, 400);
        if (body.venue != null) e.venue = String(body.venue).slice(0, 200);
        if (body.eventDate != null) e.eventDate = String(body.eventDate);
        if (body.deadline !== undefined) e.deadline = body.deadline || null;
        if (body.capacity !== undefined) e.capacity = body.capacity ? Number(body.capacity) : null;
        if (body.waitlistEnabled !== undefined) e.waitlistEnabled = !!body.waitlistEnabled;
        if (body.status != null) e.status = body.status;
        e.schemaVersion = (e.schemaVersion || 1) + 1;
        e.formHash = FF.hmacSha256Hex(e.secret, JSON.stringify(e.fields)).slice(0, 12);
        save();
        return json(res, 200, { ok: true, event: organiserEvent(e) });
      }

      // export
      /* /export.csv is the v2 name for the same document /sheet.csv serves.
         Two exporters meant two column sets that could drift apart, which is
         exactly the class of bug this project is trying to avoid. One shape. */
      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/export\.csv$/);
      if (req.method === 'GET' && m) {
        const e = eventsOf(m[1]);
        if (!e) return send(res, 404, 'not found', 'text/plain');
        // Same projection the dashboard table and /sheet.csv use, so the
        // three can never disagree about what a column is.
        const sheet = AUTH.sheetFor(e, regsOf(e.id));
        const esc2 = v => {
          const t = v == null ? '' : String(v);
          const safe = /^[=+\-@\t\r]/.test(t) ? "'" + t : t;
          return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
        };
        const csv = '\ufeff'
          + sheet.columns.map(c => esc2(c.label)).join(',') + '\r\n'
          + sheet.rows.map(r => sheet.columns.map(c => esc2(r[c.key])).join(',')).join('\r\n')
          + '\r\n';   // BOM so Excel shows Malayalam
        const headers = {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${e.id}-participants.csv"`,
          'Cache-Control': 'no-store'
        };
        res.writeHead(200, headers);
        return res.end(csv);
      }

      /* Excel export. Same projection as the CSV so the two can never
         disagree about what a column is; the difference is only the format.
         Phone-like columns are forced to text so Excel cannot eat a leading
         zero or turn a long number into scientific notation. */
      m = p.match(/^\/api\/events\/([A-Za-z0-9_-]+)\/export\.xlsx$/);
      if (req.method === 'GET' && m) {
        const e = eventsOf(m[1]);
        if (!e) return send(res, 404, 'not found', 'text/plain');
        const guard = AUTH.mount.guardEvent(req, e.id);
        if (guard.error) return send(res, guard.error === 401 ? 401 : 404, 'not found', 'text/plain');
        const sheet = AUTH.sheetFor(e, regsOf(e.id));
        const columns = sheet.columns.map(c => ({
          key: c.key,
          label: c.label,
          /* a phone/reg-id column is text even when it looks numeric */
          type: (c.type === 'phone' || c.type === 'file' || /phone|regid|registration/i.test(c.key)) ? 'text' : null
        }));
        const XLSX = require('./xlsx.js');
        const buf = XLSX.build({
          sheetName: String(e.title || 'Participants').slice(0, 31),
          columns: columns,
          rows: sheet.rows
        });
        const safeName = String(e.title || e.id).replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 60);
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${safeName}-participants.xlsx"`,
          'Content-Length': buf.length,
          'Cache-Control': 'no-store'
        });
        return res.end(buf);
      }

      /* verification page data.
         The certificate id is CERT1|<event>|<reg>|<sig> — it contains pipes,
         so the old [A-Za-z0-9-]+ route could never match a real one. Accept
         the full id, and also any id a URL-encoded link produced. */
      m = p.match(/^\/api\/verify\/(.+)$/);
      if (req.method === 'GET' && m) {
        const certQuery = decodeURIComponent(m[1]);
        // A bare regId or the full signed id both resolve, so an organiser can
        // check a certificate from a printed sheet as well as from the PDF.
        const byCert = db.regs.find(x => x.certificateId === certQuery);
        const byReg = !byCert && db.regs.find(x => x.regId === certQuery && x.certificateId);
        const found = byCert || byReg;
        if (found) {
          const ev = eventsOf(found.eventId);
          const sigOk = !!FF.verifyCertificate(ev ? ev.secret : '', found.eventId, found.certificateId).ok;
          return json(res, 200, {
            ok: sigOk,
            name: found.name,
            event: ev ? ev.title : '',
            eventDate: ev ? (ev.startsAt || ev.eventDate || '') : '',
            certificateId: found.certificateId,
            issuedAt: found.checkedInAt,
            signatureValid: sigOk
          });
        }
        return json(res, 404, { ok: false, message: 'No certificate with that ID' });
      }

      // legacy: kept for any bookmarked caller of the old shape
      m = p.match(/^\/api\/verify\/([A-Za-z0-9-]+)$/);
      if (req.method === 'GET' && m) {
        const r = db.regs.find(x => x.certificateId === m[1]);
        if (!r) return json(res, 404, { ok: false, message: 'No certificate with that ID' });
        const e = eventsOf(r.eventId);
        return json(res, 200, {
          ok: true, name: r.name, event: e ? e.title : '',
          eventDate: e ? e.eventDate : '', certificateId: r.certificateId,
          issuedAt: r.checkedInAt
        });
      }

      return json(res, 404, { code: 'no-route', message: 'Unknown API route' });
    }

    /* --- v3 page routes --- */
    // landing / sign-in / app shell all live in index.html; the router in the
    // browser decides what to render from the session, not from the URL alone.
    if (p === '/' || p === '/app' || p === '/signin' || p === '/signup') {
      return serveStatic(req, res, '/index.html');
    }
    if (p === '/legacy') return serveStatic(req, res, '/index.v2.html');
    // the participant form is its own page: no console chrome, no session
    if (/^\/(?:f|r)\/[A-Za-z0-9_-]+$/.test(p)) {
      return serveStatic(req, res, '/form.html');
    }
    /* Two more participant pages, both loadable without an account:
       /my-tickets re-finds a ticket from email + phone, and /join/<token>
       accepts a workspace invite (it asks for a sign-in if there is none). */
    if (p === '/my-tickets') return serveStatic(req, res, '/my-tickets.html');
    if (/^\/join\/[a-f0-9]{32}$/.test(p)) return serveStatic(req, res, '/index.html');

    /* --- certificate verification page ---
       Mounted here rather than in the /api router, because it lives outside
       /api: a scanner opens https://host/verify/CERT1|... and expects a page,
       not a JSON body. Kept as a fallback after the v3 route table so a future
       route can take the path over. */
    {
      const vm = p.match(/^\/verify\/([A-Za-z0-9|_-]{6,200})$/);
      if (req.method === 'GET' && vm) {
        for (const [method, pattern, handler] of v3routes) {
          if (method !== 'GET') continue;
          const hit = p.match(pattern);
          if (hit) return await handler(req, res, hit);
        }
      }
    }

    /* --- static --- */
    return serveStatic(req, res, p);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('ERR', req.method, p, err);
    return json(res, status, {
      code: err.code || 'server-error',
      message: err.message || 'Something went wrong',
      ...(err.errors ? { errors: err.errors } : {}),
      ...(err.on ? { on: err.on } : {}),
      ...(err.at ? { at: err.at } : {}),
      ...(err.existing ? { existing: err.existing } : {})
    });
  }
});

seed();
server.listen(PORT, HOST, () => {
  console.log(`FormFlow running on http://${HOST}:${PORT}`);
  console.log(`  organiser console  /`);
  if (db.events[0]) console.log(`  participant page   /f/${db.events[0].publicSlug || db.events[0].slug || db.events[0].id}`);
  console.log(`  ${db.events.length} event(s), ${db.regs.length} registration(s), ${db.users.length} user(s)`);
  console.log(`  public address     ${process.env.PUBLIC_URL || '(PUBLIC_URL not set — Google sign-in will refuse to start)'}`);
  if (db.users.some(u => u.id === 'USR-DEMO0001')) {
    console.log('  demo login        demo@formflow.local / formflow-demo');
  }
  /* Off-site backup: say plainly whether it is working. A backup that quietly
     stopped is the failure mode this whole feature exists to prevent. */
  const off = OFFSITE.status();
  if (off.configured) {
    console.log(`  off-site backup   ${off.remote} · last ok ${off.lastOkAt || 'never'}`);
    OFFSITE.start();
  } else {
    console.log(`  off-site backup   off — ${off.problem}`);
  }
});
