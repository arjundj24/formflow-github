/* ============================================================
   FormFlow v3 — accounts, sessions, workspaces, events, clashes
   Mounted into the HTTP router in server.js.

   Threat model, stated once and enforced below:
   - A session token is 128 hex chars, sent as an httpOnly cookie.
     The database stores only its HMAC, so a stolen db.json cannot
     be replayed as a live session.
   - Every workspace route re-derives the user from the session and
     checks ownership. A stranger guessing an event id gets 404,
     never 403 — we do not confirm that an event exists.
   - Passwords are PBKDF2-SHA256 with a native implementation here
     (fast), per-user salt, 210k iterations.
   - Log in is rate-limited per email AND per IP, in memory, so a
     password guess loop cannot run at network speed.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const FF = require('./core.js');
const FEAT = require('./features.js');

const PBKDF2_ITERATIONS = 210000;   // OWASP 2023 guidance for SHA-256
const SESSION_TTL_MS = 30 * 24 * 3600 * 1000;
const nativeHmac = (k, m) => crypto.createHmac('sha256', String(k)).update(String(m)).digest('hex');

FF.hashPasswordNative = (pw) => FF.hashPassword(pw, { hmac: nativeHmac, iterations: PBKDF2_ITERATIONS });
FF.verifyPasswordNative = (pw, stored) => FF.verifyPassword(pw, stored, { hmac: nativeHmac });

/* ---------- limits, in one place ----------
   Every cap here is a number someone chose, not a law of physics, so every cap
   is configurable. `FF_LIMITS=off` turns all of them off (the app still
   validates data and still enforces capacity, because those are correctness,
   not policing). Values are per-process and per-key; set them in the
   environment and they take effect on restart. */
const LIMITS_OFF = String(process.env.FF_LIMITS || '').toLowerCase() === 'off';
const LIMIT = {
  /* throttle: submissions per event per IP */
  submitPerEvent: Number(process.env.FF_SUBMIT_PER_10MIN || 30),
  /* throttle: signups and logins per IP / per email */
  signupPerHour: Number(process.env.FF_SIGNUPS_PER_HOUR || 10),
  loginPerEmailPer15Min: Number(process.env.FF_LOGIN_PER_EMAIL || 8),
  loginPerIpPer15Min: Number(process.env.FF_LOGIN_PER_IP || 40),
  /* request body ceiling, bytes. A form submission with long answers can be
     big; 200 KB used to be the hard stop. 2 MB is generous and still bounded. */
  bodyBytes: Number(process.env.FF_MAX_BODY_BYTES || 2_000_000),
  /* how many events the sidebar remembers */
  recentEvents: Number(process.env.FF_RECENT_EVENTS || 4),
  /* how many history entries are kept per registration */
  editsPerReg: Number(process.env.FF_EDITS_PER_REG || 50)
};
global.__FF_MAX_BODY = LIMIT.bodyBytes;   /* server.js's body reader reads this */
if (LIMITS_OFF) {
  LIMIT.submitPerEvent = Infinity;
  LIMIT.signupPerHour = Infinity;
  LIMIT.loginPerEmailPer15Min = Infinity;
  LIMIT.loginPerIpPer15Min = Infinity;
}

/* ---------- tiny rate limiter (per key, sliding window) ---------- */
const buckets = new Map();
function rateLimit(key, max, windowMs) {
  if (!Number.isFinite(max)) return { ok: true, remaining: Infinity, retryIn: 0 };
  const t = Date.now();
  let b = buckets.get(key);
  if (!b || t > b.reset) { b = { count: 0, reset: t + windowMs }; buckets.set(key, b); }
  b.count++;
  return { ok: b.count <= max, remaining: Math.max(0, max - b.count), retryIn: Math.ceil((b.reset - t) / 1000) };
}
setInterval(() => {
  const t = Date.now();
  for (const [k, b] of buckets) if (t > b.reset) buckets.delete(k);
}, 60000).unref();

/* ---------- tokens ---------- */
const newId = (prefix, len) => prefix + '-' + crypto.randomBytes(8).toString('hex').slice(0, len || 8).toUpperCase();
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'event';

function initials(name) {
  return String(name || '?').trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase() || '?';
}

function mount(ctx) {
  const { db, save, json, readBody, now } = ctx;
  /* Google sign-in. Configured from the environment, never from the client. */
  const GOOGLE = require('./google.js').googleAuth(ctx.env || process.env);
  /* Exposed so server.js can reuse the exact same ownership rule on the
     legacy v2 routes instead of inventing a second, weaker one. */
  mount.guardEvent = (req, eventId) => {
    const user = currentUser(req);
    if (!user) return { error: 401 };
    const ev = db.events.find(e => e.id === eventId);
    if (!ev) return { error: 404 };
    const ws = db.workspaces.find(w => w.id === ev.workspaceId);
    if (!ws) return { error: 404 };
    const ok = ws.ownerId === user.id || (ws.members || []).some(m => m.userId === user.id);
    return ok ? { user, ev, ws } : { error: 404 };
  };

  db.users = db.users || [];
  db.sessions = db.sessions || [];
  FEAT.ensureSchema(db);

  /* ================= helpers ================= */
  const usersOf = () => db.users;
  const userById = (id) => db.users.find(u => u.id === id);
  const userByEmail = (email) => db.users.find(u => u.email === FF.normaliseAccountEmail(email));
  const eventsOfUser = (uid) => db.events.filter(e => e.ownerId === uid);
  const regsOfEvent = (id) => db.regs.filter(r => r.eventId === id);

  /* One call site for the audit log, so every route writes the same shape. */
  const activity = (user, action, detail, extra) => FEAT.logActivity(db, Object.assign({
    actor: user ? user.email : 'public',
    action, detail
  }, extra || {}));

  /* Seat freed anywhere → the longest-waiting person gets it back. */
  const promote = (ev, reason, excludeRegId) => FEAT.promoteWaitlist(ev, db.regs, reason, excludeRegId);

  /* Money: only a whole, non-negative number, in rupees unless a currency is
     given. Kept as a number so totals never become strings. */
  const cleanFee = (v) => {
    const n = Number(v);
    if (!isFinite(n) || n < 0) return 0;
    return Math.min(10000000, Math.round(n * 100) / 100);
  };
  const paidTotal = (ev, regs) => regs
    .filter(r => r.eventId === ev.id && r.paid && r.paid.status === 'paid')
    .reduce((s, r) => s + (Number(r.paid.amount) || 0), 0);

  function cookie(res, name, value, maxAgeSec) {
    const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
    if (maxAgeSec !== undefined) parts.push(`Max-Age=${maxAgeSec}`);
    /* Behind a PaaS the browser talks https while Node sees http, so the cookie
       must be told to be Secure explicitly. COOKIE_SECURE=1 forces it; otherwise
       an https PUBLIC_URL implies it. A cookie marked Secure is dropped on
       plain http, so this never breaks local development. */
    const pubUrl = String(process.env.PUBLIC_URL || '');
    const secure = process.env.COOKIE_SECURE === '1'
      || (process.env.COOKIE_SECURE !== '0' && /^https:\/\//i.test(pubUrl));
    if (secure) parts.push('Secure');
    const prev = res.getHeader('Set-Cookie');
    const list = prev ? (Array.isArray(prev) ? prev : [prev]) : [];
    list.push(parts.join('; '));
    res.setHeader('Set-Cookie', list);
  }

  function readCookie(req, name) {
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')) {
      const [k, ...v] = part.trim().split('=');
      if (k === name) return v.join('=');
    }
    return null;
  }

  function issueSession(req, res, user) {
    const token = FF.newSessionToken();
    db.sessions.push({
      id: newId('SES'),
      userId: user.id,
      tokenHash: FF.hashSessionToken(token),
      createdAt: now(),
      lastSeenAt: now(),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
      ua: String(req.headers['user-agent'] || '').slice(0, 180)
    });
    // prune dead sessions so db.json does not grow forever
    db.sessions = db.sessions.filter(s => new Date(s.expiresAt) > new Date());
    save();
    cookie(res, 'ff_session', token, Math.floor(SESSION_TTL_MS / 1000));
    return token;
  }

  /* Two ways to carry a session, on purpose.

     The cookie is the normal path and is httpOnly, so page scripts cannot
     read it. But when the console is embedded (a preview panel, an iframe
     with sandbox="allow-scripts", a check-in tablet) the browser treats that
     cookie as third-party and silently drops it: sign-in "works" and the very
     next request is unauthenticated. So the login response also returns the
     token, and a caller may present it as a Bearer header. Same token, same
     server-side hash, same expiry — just a transport that an embedding page
     can actually use. */
  /* Where did the session token arrive from?
     A preview proxy can strip an Authorization header, and a third-party cookie
     is silently dropped by the browser — so the same token is accepted on four
     transports. This is honest about which one was used, because that is what
     tells us why a request was refused. */
  const TOKEN_RE = /^[A-Za-z0-9]{16,256}$/;
  function tokenFrom(req) {
    const h = String(req.headers.authorization || '');
    const m = h.match(/^Bearer\s+([A-Za-z0-9]+)$/);
    if (m && TOKEN_RE.test(m[1])) return { token: m[1], via: 'bearer' };

    let u = null;
    try { u = new URL(req.url || '/', 'http://x'); } catch (e) {}
    if (u) {
      /* Query string: survives every proxy, and is short-lived because the
         client only uses it when the header route is unavailable. */
      const q = u.searchParams.get('t');
      if (q && TOKEN_RE.test(q)) return { token: q, via: 'query' };
    }

    const c = readCookie(req, 'ff_session');
    if (c && TOKEN_RE.test(c)) return { token: c, via: 'cookie' };

    const x = String(req.headers['x-session-token'] || '');
    if (TOKEN_RE.test(x)) return { token: x, via: 'header-x-session-token' };

    return { token: null, via: 'none' };
  }
  const bearerToken = (req) => tokenFrom(req).token;

  function currentUserDetailed(req) {
    const { token, via } = tokenFrom(req);
    if (!token) return { user: null, via: 'none', reason: 'no token on the request' };
    const hash = FF.hashSessionToken(token);
    const s = db.sessions.find(x => FF.timingSafeEqualHex(x.tokenHash, hash));
    if (!s) return { user: null, via, reason: 'token does not match any session (len=' + token.length + ')' };
    if (new Date(s.expiresAt) <= new Date()) return { user: null, via, reason: 'session expired' };
    const u = userById(s.userId);
    return u ? { user: u, via, reason: null } : { user: null, via, reason: 'session points at a missing user' };
  }

  function currentUser(req) {
    return currentUserDetailed(req).user;
  }

  /* The public key is either the unique event id or the unique publicSlug.
     A bare slug is deliberately NOT accepted: it is only unique inside a
     workspace, so accepting it served the wrong club's form. */
  function findPublicEvent(key) {
    const k = String(key || '');
    if (!k) return null;
    return db.events.find(e => e.id === k) || db.events.find(e => e.publicSlug === k) || null;
  }

  function publicUser(u) {
    if (!u) return null;
    return {
      id: u.id, email: u.email, name: u.name, avatar: u.avatar,
      club: u.club, createdAt: u.createdAt,
      provider: u.provider || 'password'
    };
  }

  function moveToWorkspace(user, workspaceId) {
    user.activeWorkspaceId = workspaceId;
    save();
  }

  function workspacesOf(user) {
    const owned = db.workspaces.filter(w => w.ownerId === user.id);
    const joined = db.workspaces.filter(w => (w.members || []).some(m => m.userId === user.id));
    const all = owned.concat(joined.filter(w => !owned.some(o => o.id === w.id)));
    return all.map(w => ({
      id: w.id, name: w.name, slug: w.slug, college: w.college,
      role: w.ownerId === user.id ? 'owner' : 'member',
      createdAt: w.createdAt
    }));
  }

  /* Off-site copies belong to the club, not to a member: only the owner of the
     workspace you are currently in can move them.
     Scope matters here. "Owns any workspace" is too loose — every signup gets a
     personal workspace, so a volunteer who joined someone else's club is still
     an "owner" of their own empty one and could have pushed that club's
     database to a remote. The active workspace is the right scope. */
  function ownsActiveWorkspace(user) {
    const ws = activeWorkspace(user);
    return !!ws && db.workspaces.some(w => w.id === ws.id && w.ownerId === user.id);
  }

  function activeWorkspace(user) {
    const list = workspacesOf(user);
    if (!list.length) return null;
    return list.find(w => w.id === user.activeWorkspaceId) || list[0];
  }

  /* An event is only visible if it belongs to a workspace you are in. */
  function eventAccess(req, eventId) {
    const user = currentUser(req);
    if (!user) return { error: 401 };
    const ev = db.events.find(e => e.id === eventId);
    if (!ev) return { error: 404 };
    const ws = db.workspaces.find(w => w.id === ev.workspaceId);
    if (!ws) return { error: 404 };
    const isOwner = ws.ownerId === user.id;
    const isMember = (ws.members || []).some(m => m.userId === user.id);
    if (!isOwner && !isMember) return { error: 404 }; // do not confirm existence
    return { user, ev, ws };
  }

  function createEventFor(user, ws, body) {
    const title = String(body.title || '').trim();
    const startsAt = String(body.startsAt || '').trim();
    const endsAt = String(body.endsAt || '').trim();
    const errs = {};
    if (!title) errs.title = 'Give the event a name.';
    if (title.length > 90) errs.title = 'Keep the name under 90 characters.';
    const w = FF.eventWindow({ startsAt, endsAt });
    if (!startsAt) errs.startsAt = 'When does it start?';
    else if (!FF.parseWhen(startsAt)) errs.startsAt = 'That start time does not parse.';
    if (!endsAt) errs.endsAt = 'When does it end?';
    else if (!FF.parseWhen(endsAt)) errs.endsAt = 'That end time does not parse.';
    if (!errs.startsAt && !errs.endsAt && !w) errs.endsAt = 'The end must be after the start.';
    if (Object.keys(errs).length) return { errors: errs };

    let slug = slugify(title);
    const base = slug;
    let n = 2;
    while (db.events.some(e => e.workspaceId === ws.id && e.slug === slug)) slug = base + '-' + n++;

    /* Several clubs will each have a "hackathon". The public link therefore
       carries a short random token, not the bare slug: /f/hackathon-2027-ab12cd.
       A bare slug leaked across workspaces earlier and served the wrong club's
       form — this is the fix, and the token is checked to be globally unique. */
    let publicSlug;
    do {
      publicSlug = base + '-' + crypto.randomBytes(3).toString('hex');
    } while (db.events.some(e => e.publicSlug === publicSlug));

    const fields = Array.isArray(body.fields) && body.fields.length
      ? normaliseFields(body.fields)
      : FF.defaultFields();

    const ev = {
      id: slug.toUpperCase().slice(0, 10).replace(/[^A-Z0-9]/g, '') + crypto.randomBytes(2).toString('hex').toUpperCase(),
      slug,
      publicSlug,
      workspaceId: ws.id,
      ownerId: user.id,
      title,
      tagline: String(body.tagline || '').slice(0, 200),
      venue: String(body.venue || '').slice(0, 160),
      startsAt, endsAt,
      deadline: String(body.deadline || '').slice(0, 40) || null,
      capacity: body.capacity === null || body.capacity === undefined || body.capacity === ''
        ? null : Math.max(1, Math.min(5000, Number(body.capacity) || 0)) || null,
      waitlistEnabled: body.waitlistEnabled !== false,
      waitlistCap: body.waitlistCap ? Math.max(0, Math.min(2000, Number(body.waitlistCap))) : null,
      feeAmount: cleanFee(body.feeAmount),
      feeNote: String(body.feeNote || '').slice(0, 200),
      teamMode: {
        enabled: !!body.teamMode && body.teamMode.enabled === true,
        minSize: Math.max(1, Math.min(20, Number(body.teamMode && body.teamMode.minSize) || 1)),
        maxSize: Math.max(1, Math.min(20, Number(body.teamMode && body.teamMode.maxSize) || 6)),
        collectMembers: !!(body.teamMode && body.teamMode.collectMembers)
      },
      reminders: [],
      emailTemplates: [],
      status: body.status === 'draft' ? 'draft' : 'published',
      acceptingResponses: body.acceptingResponses !== false,
      schemaVersion: 1,
      secret: crypto.randomBytes(32).toString('hex'),
      createdAt: now(),
      fields
    };
    ev.formHash = FF.hmacSha256Hex(ev.secret, JSON.stringify(ev.fields)).slice(0, 12);
    db.events.push(ev);
    activity(user, 'event.created', title, { eventId: ev.id, workspaceId: ev.workspaceId });
    save();
    return { event: ev };
  }

  /* Column keys are the join between a form and the answers already stored.
     If a client edits only the labels, we must NOT mint new keys — otherwise
     renaming "Full name" to "Name" orphans every answer collected so far.
     So: explicit key wins, then a matching existing label, then a derived key. */
  function normaliseFields(raw, existingFields) {
    const keys = [];
    const out = [];
    const labelIndex = {};
    (existingFields || []).forEach(f => {
      labelIndex[String(f.label || '').trim().toLowerCase()] = f.key;
    });
    raw.slice(0, 40).forEach((f, i) => {
      if (!f || typeof f !== 'object') return;
      const label = String(f.label || '').trim().slice(0, 120);
      if (!label) return;
      const type = FF.FIELD_TYPES.includes(f.type) ? f.type : 'text';
      const carried = labelIndex[label.toLowerCase()];
      let key;
      if (f.key && /^[a-z][a-z0-9_]{0,40}$/.test(f.key) && !keys.includes(f.key)) key = f.key;
      else if (carried && !keys.includes(carried)) key = carried;
      else key = FF.fieldKey(label, keys);
      if (keys.includes(key)) key = FF.fieldKey(label, keys);
      keys.push(key);
      /* Conditional show/hide: stored as {key, equals:[...]} and enforced in
         validateSubmission so a hidden question is never required. */
      let showIf = null;
      if (f.showIf && typeof f.showIf === 'object' && f.showIf.key) {
        const eq = Array.isArray(f.showIf.equals) ? f.showIf.equals : [f.showIf.equals];
        showIf = {
          key: String(f.showIf.key).slice(0, 40),
          equals: eq.map(x => String(x).slice(0, 60)).filter(Boolean).slice(0, 8)
        };
        if (!showIf.equals.length) showIf = null;
      }
      const field = {
        key, label, type,
        required: !!f.required,
        min: f.min !== undefined && f.min !== '' && f.min !== null ? Number(f.min) : null,
        max: f.max !== undefined && f.max !== '' && f.max !== null ? Number(f.max) : null,
        showIf,
        maxLength: f.maxLength ? Math.max(1, Math.min(2000, Number(f.maxLength))) : undefined,
        placeholder: f.placeholder ? String(f.placeholder).slice(0, 80) : undefined
      };
      /* Choice groups keep their option list the same way a dropdown does.
         Without this the type saved but its options silently vanished. */
      if (type === 'select' || type === 'choice') {
        const opts = (Array.isArray(f.options) ? f.options : String(f.options || '').split(/[\n,]/))
          .map(o => String(o).trim()).filter(Boolean).slice(0, 30);
        field.options = opts.length ? opts : ['Option 1'];
      }
      if (type === 'choice' && f.maxChoices) {
        field.maxChoices = Math.max(1, Math.min(30, Number(f.maxChoices)));
      }
      /* Scale end-captions are decoration; keep them short so a phone layout
         can still put both under the row of numbers. */
      if (type === 'scale') {
        if (f.minLabel) field.minLabel = String(f.minLabel).slice(0, 40);
        if (f.maxLabel) field.maxLabel = String(f.maxLabel).slice(0, 40);
      }
      /* Textarea for long answers; a file question stores whether an upload is
         required, but the file itself lives in db.uploads (see /api/uploads). */
      if (f.rows) field.rows = Math.max(2, Math.min(12, Number(f.rows) || 4));
      if (type === 'file') field.maxSize = Math.max(1, Math.min(10, Number(f.maxSize) || 2));
      out.push(field);
    });
    return out;
  }

  /* Sheet projection for the dashboard + CSV: one shape, one truth. */
  function sheetPayload(ev, regs) {
    const cols = FF.sheetColumns(ev);
    const rows = regs.map(r => FF.sheetRow(ev, r));
    return { columns: cols, rows };
  }

  function csvEscape(v) {
    const s = v == null ? '' : String(v);
    // Formula injection: a cell starting with = + - @ is untrusted content
    // that Excel will happily evaluate. Prefix with a quote to keep it text.
    const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    return /[",\r\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
  }

  function toCsv(columns, rows) {
    const head = columns.map(c => csvEscape(c.label)).join(',');
    const body = rows.map(r => columns.map(c => csvEscape(r[c.key])).join(',')).join('\r\n');
    return '\uFEFF' + head + '\r\n' + body + '\r\n';
  }

  /* ================= routes ================= */
  const routes = [];

  /* ---- auth ---- */
  routes.push(['POST', /^\/api\/auth\/signup$/, async (req, res) => {
    const body = await readBody(req);
    const email = FF.normaliseAccountEmail(body.email);
    const name = String(body.name || '').trim().slice(0, 80);
    const password = String(body.password || '');
    const club = String(body.club || '').trim().slice(0, 80);

    /* 10 signups per IP per hour is right for a real deployment; a test run
       from one machine legitimately needs more, and is asked for explicitly. */
    const signupCap = process.env.FF_TEST_MODE === '1' ? 2000 : LIMIT.signupPerHour;
    const rl = rateLimit('signup:' + (req.socket.remoteAddress || 'x'), signupCap, 60 * 60 * 1000);
    if (!rl.ok) return json(res, 429, { code: 'rate-limited', message: `Too many signups. Try again in ${rl.retryIn}s.` });

    const errs = {};
    if (!FF.isEmail(email)) errs.email = 'That does not look like an email address.';
    if (!name) errs.name = 'What should we call you?';
    const pwProblem = FF.passwordProblem(password);
    if (pwProblem) errs.password = pwProblem;
    if (Object.keys(errs).length) return json(res, 422, { code: 'validation', message: 'Please check the form', errors: errs });

    if (userByEmail(email)) return json(res, 409, { code: 'email-taken', message: 'An account with that email already exists. Sign in instead.' });

    const user = {
      id: newId('USR'),
      email, name,
      passwordHash: FF.hashPasswordNative(password),
      provider: 'password',
      avatar: initials(name),
      createdAt: now(),
      activeWorkspaceId: null
    };
    db.users.push(user);

    const wsName = club || (name.split(' ')[0] + "'s workspace");
    const ws = {
      id: newId('WSP'),
      name: wsName,
      slug: slugify(wsName),
      // A club name is not a college name. Only fill college when the user
      // actually gave us something that is not already the workspace name.
      college: '',
      ownerId: user.id,
      members: [],
      createdAt: now()
    };
    db.workspaces.push(ws);
    user.activeWorkspaceId = ws.id;
    save();
    const token = issueSession(req, res, user);
    return json(res, 201, { ok: true, sessionToken: token, user: publicUser(user), workspaces: workspacesOf(user), workspace: ws });
  }]);

  routes.push(['POST', /^\/api\/auth\/login$/, async (req, res) => {
    const body = await readBody(req);
    const email = FF.normaliseAccountEmail(body.email);
    const password = String(body.password || '');
    const ip = req.socket.remoteAddress || 'x';

    const byEmail = rateLimit('login:email:' + email, LIMIT.loginPerEmailPer15Min, 15 * 60 * 1000);
    const byIp = rateLimit('login:ip:' + ip, LIMIT.loginPerIpPer15Min, 15 * 60 * 1000);
    if (!byEmail.ok || !byIp.ok) {
      const wait = Math.max(byEmail.retryIn, byIp.retryIn);
      const mins = Math.ceil(wait / 60);
      const scope = !byEmail.ok ? 'this email address' : 'this connection';
      return json(res, 429, {
        code: 'rate-limited',
        retryIn: wait,
        message: `Too many sign-in attempts for ${scope}. Try again in ${mins} minute${mins === 1 ? '' : 's'} — a correct password clears it immediately.`
      });
    }

    const user = userByEmail(email);
    // Same message and roughly the same work either way: no account enumeration.
    const stored = user ? user.passwordHash : FF.hashPasswordNative('decoy-password-for-timing');
    const good = FF.verifyPasswordNative(password, stored) && !!user;
    if (!good) return json(res, 401, { code: 'bad-credentials', message: 'Email or password is wrong.' });
    /* A successful sign-in wipes the failed attempts for that address. The
       throttle exists to stop a guessing loop, not to punish someone who
       mistyped their password a few times and then got it right. */
    buckets.delete('login:email:' + email);

    const token = issueSession(req, res, user);
    return json(res, 200, { ok: true, sessionToken: token, user: publicUser(user), workspaces: workspacesOf(user), workspace: activeWorkspace(user) });
  }]);

  routes.push(['POST', /^\/api\/auth\/logout$/, async (req, res) => {
    const token = bearerToken(req) || readCookie(req, 'ff_session');
    if (token) {
      const hash = FF.hashSessionToken(token);
      db.sessions = db.sessions.filter(s => !FF.timingSafeEqualHex(s.tokenHash, hash));
      save();
    }
    cookie(res, 'ff_session', '', 0);
    return json(res, 200, { ok: true });
  }]);

  routes.push(['GET', /^\/api\/auth\/me$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 200, { ok: true, user: null });
    return json(res, 200, {
      ok: true,
      user: publicUser(user),
      workspaces: workspacesOf(user),
      workspace: activeWorkspace(user)
    });
  }]);

  /* ---------------------------------------------------------------- Google */
  /* Sign-in with Google, scope `openid email profile` only.
     If the three settings are absent the endpoint still answers 501 with a
     precise list of what is missing — an unconfigured build must say so, not
     pretend, and not crash the whole server on boot. */
  routes.push(['GET', /^\/api\/auth\/google$/, async (req, res) => {
    if (!GOOGLE.configured || (!GOOGLE.publicBase() && !GOOGLE.baseFromRequest(req))) {
      return json(res, 501, {
        code: 'google-not-configured',
        message: 'Google sign-in is not switched on. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and PUBLIC_URL, then restart.',
        needs: GOOGLE.missing()
      });
    }
    const u = new URL(req.url, 'http://x');
    const next = String(u.searchParams.get('next') || '/app');
    /* Wrap the redirect target in the signed state: an open `next` parameter
       on its own is an open-redirect waiting to happen. */
    /* The origin is pinned into the signed state, so the callback exchanges the
       code against exactly the redirect_uri that was sent — Google rejects a
       mismatch, and a load balancer that rotates hosts would otherwise cause
       one intermittently. */
    const base = GOOGLE.baseFromRequest(req);
    const state = GOOGLE.signState({ at: Date.now(), next: next.slice(0, 300), mode: 'signin', base: base });
    res.writeHead(302, { Location: GOOGLE.authUrl(state, null, base), 'Cache-Control': 'no-store' });
    return res.end();
  }]);

  routes.push(['GET', /^\/api\/auth\/google\/callback$/, async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const back = (why) => {
      res.writeHead(302, { Location: '/app?googleError=' + encodeURIComponent(why), 'Cache-Control': 'no-store' });
      return res.end();
    };
    if (!GOOGLE.configured) return back('Sign-in with Google is not configured on this server.');
    if (u.searchParams.get('error')) {
      return back(u.searchParams.get('error') === 'access_denied'
        ? 'You cancelled the Google sign-in.' : 'Google refused the sign-in.');
    }
    const state = GOOGLE.readStateOnce(u.searchParams.get('state'));
    if (!state) return back('That sign-in link expired. Please try again.');
    const code = u.searchParams.get('code');
    if (!code) return back('Google did not send an authorisation code.');

    let claims;
    try {
      const tokens = await GOOGLE.exchange(code, state.base);
      claims = await GOOGLE.verifyIdToken(tokens.id_token);
    } catch (err) {
      return back(err.message || 'Google sign-in failed.');
    }

    /* An unverified Google address is not proof that the person owns it,
       and this email becomes their login identity — so it is refused. */
    if (claims.email_verified === false) {
      return back('That Google account has an unverified email address.');
    }
    const email = FF.normaliseAccountEmail(claims.email || '');
    if (!FF.isEmail(email)) return back('Google did not return a usable email address.');

    /* Find or create. An existing password account with the same address is
       adopted rather than duplicated, so nobody ends up with two logins. */
    let user = db.users.find(x => FF.normaliseAccountEmail(x.email) === email);
    let created = false;
    if (!user) {
      user = {
        id: 'USR' + crypto.randomBytes(4).toString('hex').toUpperCase(),
        email: email,
        name: String(claims.name || claims.given_name || email.split('@')[0]).slice(0, 80),
        passwordHash: null,
        provider: 'google',
        googleSub: String(claims.sub || '').slice(0, 64),
        avatar: initials(String(claims.name || email)),
        createdAt: new Date().toISOString(),
        activeWorkspaceId: null
      };
      db.users.push(user);
      created = true;
    } else {
      /* Never overwrite a password user's identity, but do remember the link. */
      user.provider = user.provider === 'password' ? 'password+google' : 'google';
      if (!user.googleSub) user.googleSub = String(claims.sub || '').slice(0, 64);
      if (!user.avatar) user.avatar = initials(user.name || email);
    }

    /* A brand-new account with no workspace gets its own, exactly as the
       signup form does — otherwise they land on an empty console. */
    if (!user.activeWorkspaceId) {
      const wsName = String(claims.name || email.split('@')[0]).split(' ')[0] + "'s workspace";
      const ws = {
        id: newId('WSP'),
        name: wsName.slice(0, 80),
        slug: slugify(wsName),
        college: '',
        ownerId: user.id,
        members: [],
        createdAt: now()
      };
      db.workspaces.push(ws);
      user.activeWorkspaceId = ws.id;
    }

    const token = issueSession(req, res, user);
    save();
    /* The token has to reach a page that stores it in localStorage the same
       way /signin does. It is handed over once, in the fragment, which never
       leaves the browser or appears in a server log. */
    res.writeHead(302, {
      Location: '/app#google=' + encodeURIComponent(token) + '&next=' + encodeURIComponent(state.next || '/app'),
      'Cache-Control': 'no-store'
    });
    return res.end();
  }]);

  routes.push(['POST', /^\/api\/auth\/password$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const body = await readBody(req);
    if (!FF.verifyPasswordNative(String(body.currentPassword || body.current || ''), user.passwordHash)) {
      return json(res, 403, { code: 'bad-password', message: 'Your current password is wrong.' });
    }
    const problem = FF.passwordProblem(String(body.newPassword || body.next || ''));
    if (problem) return json(res, 422, { code: 'validation', message: problem, errors: { password: problem } });
    user.passwordHash = FF.hashPasswordNative(String(body.newPassword || body.next));
    // Changing a password kills every other session.
    const token = bearerToken(req) || readCookie(req, 'ff_session');
    const keep = token ? FF.hashSessionToken(token) : null;
    db.sessions = db.sessions.filter(s => s.userId !== user.id || (keep && FF.timingSafeEqualHex(s.tokenHash, keep)));
    save();
    return json(res, 200, { ok: true });
  }]);

  /* Name and workspace name. Email is deliberately not editable here: it is
     the login identity and changing it needs a verification step. */
  routes.push(['POST', /^\/api\/auth\/profile$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const body = await readBody(req);
    const errs = {};
    if (body.name !== undefined) {
      const n = String(body.name).trim();
      if (!n) errs.name = 'Your name cannot be empty.';
      else if (n.length > 80) errs.name = 'Keep your name under 80 characters.';
      else { user.name = n; user.avatar = initials(n); }
    }
    if (body.workspaceName !== undefined) {
      /* activeWorkspace() hands back a projection built for responses, so
         writing to it renames nothing (this is why a saved workspace name
         came back unchanged). Rename the stored record instead. */
      const active = activeWorkspace(user);
      const ws = active ? db.workspaces.find(w => w.id === active.id) : null;
      const n = String(body.workspaceName).trim();
      if (!ws) errs.workspaceName = 'No workspace to rename.';
      else if (!n) errs.workspaceName = 'The workspace needs a name.';
      else if (n.length > 80) errs.workspaceName = 'Keep it under 80 characters.';
      else ws.name = n;
    }
    if (Object.keys(errs).length) return json(res, 422, { code: 'validation', message: 'Please fix the highlighted fields.', errors: errs });
    save();
    return json(res, 200, { ok: true, user: publicUser(user), workspace: activeWorkspace(user) });
  }]);

  /* ---- workspaces ---- */
  routes.push(['GET', /^\/api\/workspaces$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    return json(res, 200, { workspaces: workspacesOf(user), active: activeWorkspace(user) });
  }]);

  routes.push(['POST', /^\/api\/workspaces$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const body = await readBody(req);
    const name = String(body.name || '').trim().slice(0, 80);
    if (!name) return json(res, 422, { code: 'validation', message: 'Name the workspace.', errors: { name: 'Required' } });
    const ws = {
      id: newId('WSP'), name, slug: slugify(name),
      college: String(body.college || '').slice(0, 80),
      ownerId: user.id, members: [], createdAt: now()
    };
    db.workspaces.push(ws);
    user.activeWorkspaceId = ws.id;
    save();
    return json(res, 201, { ok: true, workspace: ws, workspaces: workspacesOf(user) });
  }]);

  routes.push(['POST', /^\/api\/workspaces\/([A-Za-z0-9_-]+)\/activate$/, async (req, res, m) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const ws = workspacesOf(user).find(w => w.id === m[1]);
    if (!ws) return json(res, 404, { code: 'not-found', message: 'Workspace not found.' });
    moveToWorkspace(user, ws.id);
    return json(res, 200, { ok: true, workspace: ws });
  }]);

  /* ---- dashboard ---- */
  routes.push(['GET', /^\/api\/dashboard$/, async (req, res) => {
    const auth = currentUserDetailed(req);
    const user = auth.user;
    if (!user) return json(res, 401, {
      code: 'no-session',
      message: 'Sign in first.',
      /* Not for the person to read — for the sign-in trail. */
      authVia: auth.via, authReason: auth.reason,
      sawAuthHeader: !!req.headers.authorization,
      sawCookie: !!readCookie(req, 'ff_session')
    });
    const ws = activeWorkspace(user);
    if (!ws) return json(res, 200, { workspace: null, events: [], summaries: {}, clashes: [], upcoming: [] });

    const events = eventsOfUser(user.id).filter(e => e.workspaceId === ws.id);
    const summaries = {};
    let totalRegs = 0, totalChecked = 0, totalCerts = 0;
    events.forEach(e => {
      const c = ctx.countsOf(regsOfEvent(e.id));
      summaries[e.id] = c;
      totalRegs += c.total;
      totalChecked += c.checkedIn;
      totalCerts += c.certified;
    });

    const allEvents = db.events.filter(e =>
      e.workspaceId === ws.id || db.workspaces.some(w =>
        w.id === e.workspaceId && (w.ownerId === user.id || (w.members || []).some(x => x.userId === user.id))));
    const allRegs = db.regs.filter(r => allEvents.some(e => e.id === r.eventId));
    const clashes = FF.findClashes(allEvents, allRegs);

    const upcoming = events
      .slice()
      .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
      .map(e => ({
        id: e.id, title: e.title, startsAt: e.startsAt, endsAt: e.endsAt,
        venue: e.venue, status: e.status, capacity: e.capacity,
        slug: e.slug, publicSlug: e.publicSlug || e.slug,
        counts: summaries[e.id]
      }));

    return json(res, 200, {
      workspace: ws,
      user: publicUser(user),
      events: upcoming,
      summaries,
      totals: { events: events.length, registrations: totalRegs, checkedIn: totalChecked, certificates: totalCerts },
      clashes,
      clashCount: clashes.length
    });
  }]);

  /* What is actually enforced right now, so the UI can state it instead of
     guessing. Numbers are Infinity when turned off; the client prints that as
     "no limit". */
  routes.push(['GET', /^\/api\/limits$/, async (req, res) => {
    return json(res, 200, {
      ok: true,
      limitsOff: LIMITS_OFF,
      submitPerEventPer10Min: LIMIT.submitPerEvent,
      signupPerHour: LIMIT.signupPerHour,
      loginPerEmailPer15Min: LIMIT.loginPerEmailPer15Min,
      loginPerIpPer15Min: LIMIT.loginPerIpPer15Min,
      maxBodyBytes: LIMIT.bodyBytes,
      recentEvents: LIMIT.recentEvents,
      editsPerReg: LIMIT.editsPerReg,
      email: {
        configured: !!process.env.FF_SMTP_URL,
        provider: process.env.FF_SMTP_URL ? 'smtp (FF_SMTP_URL is set)' : null,
        from: process.env.FF_MAIL_FROM || null
      }
    });
  }]);

  /* ---------- email ----------
     Two things organisers actually need: tell one person something, and tell
     everybody something. Both go out over the organiser's own SMTP account,
     and both answer honestly when mail is not configured. */
  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/email$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Event not found.' });
    const body = await readBody(req);
    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim();
    if (!subject) return json(res, 422, { code: 'validation', message: 'An email needs a subject.', errors: { subject: 'Add a subject.' } });
    if (!message) return json(res, 422, { code: 'validation', message: 'An email needs a message.', errors: { message: 'Add a message.' } });
    if (!ctx.mail || !ctx.mail.configured) {
      return json(res, 501, {
        code: 'mail-not-configured',
        message: 'This server has no SMTP account configured, so nothing was sent. Set FF_SMTP_URL and FF_MAIL_FROM to turn email on.',
        reason: ctx.mail ? ctx.mail.reason : 'mailer not mounted'
      });
    }

    /* Who receives it: one person by regId, or everyone matching a status. */
    const regs = regsOfEvent(a.ev.id).filter(r => {
      if (body.regId) return r.regId === body.regId;
      if (r.status === 'cancelled') return false;
      if (body.audience === 'confirmed') return r.status === 'confirmed';
      if (body.audience === 'checkedin') return !!r.checkedInAt;
      if (body.audience === 'notcheckedin') return r.status === 'confirmed' && !r.checkedInAt;
      return r.status !== 'cancelled';
    });
    const recipients = regs.map(r => r.email).filter(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '')));
    if (!recipients.length) return json(res, 400, { code: 'no-recipients', message: 'Nobody in this event has an email address to send to.' });

    const link = (process.env.FF_PUBLIC_ORIGIN || '') + '/f/' + (a.ev.publicSlug || a.ev.slug);
    const html = `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:26px">
      <div style="font-weight:800;font-size:15px;color:#156d56;margin-bottom:16px">formflow.</div>
      <h2 style="font-size:19px;margin:0 0 6px;color:#1a2927">${escapeHtml(a.ev.title)}</h2>
      <p style="font-size:12px;color:#70807b;margin:0 0 18px">${escapeHtml(String(a.ev.startsAt || '').slice(0, 16).replace('T', ' '))} · ${escapeHtml(a.ev.venue || '')}</p>
      <div style="font-size:14px;line-height:1.65;color:#26332e;white-space:pre-wrap">${escapeHtml(message)}</div>
      <p style="margin:22px 0 0;font-size:12px;color:#70807b">Details: <a href="${escapeHtml(link)}" style="color:#156d56">${escapeHtml(link)}</a></p>
      <p style="margin:18px 0 0;font-size:11px;color:#9aa8a4">Sent by the organisers of ${escapeHtml(a.ev.title)} through FormFlow.</p>
    </div>`;

    const results = { sent: 0, failed: 0, skipped: countsGap(regs, recipients), errors: [] };
    /* Sequential with a small gap: public SMTP providers throttle bursts, and
       pretending a batch "succeeded" is worse than taking a few seconds. */
    for (const to of recipients.slice(0, Number(body.max) || 500)) {
      try {
        await ctx.mail.send({ to, subject, text: message + '\n\n' + a.ev.title + ' — ' + link, html });
        results.sent++;
      } catch (err) {
        results.failed++;
        if (results.errors.length < 5) results.errors.push({ to, message: err.message });
      }
      await new Promise(r => setTimeout(r, 120));
    }
    if (body.regId && results.sent) noteEdit(db.regs.find(r => r.regId === body.regId), 'emailed', subject);
    save();
    return json(res, 200, { ok: true, ...results, total: recipients.length, recent: ctx.mail.recent().slice(0, 5) });
  }]);

  /* Is mail on, and can we prove it? The organiser can send themselves a test
     before trusting a broadcast to 200 students. */
  routes.push(['POST', /^\/api\/email\/test$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const body = await readBody(req);
    const to = String(body.to || user.email || '');
    if (!ctx.mail || !ctx.mail.configured) {
      return json(res, 501, { code: 'mail-not-configured', message: 'No SMTP account configured: ' + (ctx.mail ? ctx.mail.reason : 'mailer not mounted') });
    }
    try {
      const info = await ctx.mail.send({
        to,
        subject: 'FormFlow test message',
        text: 'If you are reading this, FormFlow can send email through your SMTP account.',
        html: '<p style="font-family:system-ui,sans-serif">If you are reading this, <b>FormFlow can send email</b> through your SMTP account.</p>'
      });
      return json(res, 200, { ok: true, to, messageId: info.messageId, from: ctx.mail.from });
    } catch (err) {
      return json(res, 502, { code: 'mail-failed', message: err.message });
    }
  }]);

  /* ---------- backups ----------
     Three things: see what copies exist, take one now, and go back to one.
     Restoring ARCHIVES the current state first — restoring is itself
     undoable, which is the whole point of having backups. */
  routes.push(['GET', /^\/api\/backups$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    return json(res, 200, { ok: true, ...ctx.backups.stats(), snapshots: ctx.backups.list().slice(0, 60) });
  }]);

  routes.push(['POST', /^\/api\/backups$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const body = await readBody(req);
    const label = String(body.label || 'manual').slice(0, 40);
    const name = ctx.backups.snapshot('manual', label);
    if (!name) return json(res, 500, { code: 'snapshot-failed', message: 'Could not write the snapshot. Check the server log.' });
    return json(res, 201, { ok: true, name, ...ctx.backups.stats() });
  }]);

  /* ---------- off-site copies ----------
     The snapshot in data/backups/ is on the same disk as the database. These
     three routes are the far copy: see whether it is working, push one now,
     and prove the copy can be pulled back and matches. Owner only — an
     editor has no business moving the club's off-site data. */
  routes.push(['GET', /^\/api\/offsite$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    if (!ctx.offsite) return json(res, 200, { ok: true, enabled: false, problem: 'Off-site backup is not available on this server.' });
    return json(res, 200, Object.assign({ ok: true }, ctx.offsite.status()));
  }]);

  routes.push(['POST', /^\/api\/offsite\/backup$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    if (!ownsActiveWorkspace(user)) return json(res, 403, { code: 'not-owner', message: 'Only the owner of this workspace can move off-site backups.' });
    if (!ctx.offsite) return json(res, 200, { ok: false, error: 'Off-site backup is not available on this server.' });
    const label = String((await readBody(req)).label || 'manual').slice(0, 30);
    ctx.offsite.backupNow(label, out => {
      activity(user, out.ok ? 'offsite.backup' : 'offsite.failed',
        out.ok ? (out.file + ' → ' + (ctx.offsite.status().remote || 'remote')) : out.error,
        { workspaceId: activeWorkspace(user) && activeWorkspace(user).id });
      res.writeHead(out.ok ? 200 : 502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(Object.assign({ ok: out.ok }, out, out.ok ? {} : { message: out.error })));
    });
  }]);

  routes.push(['POST', /^\/api\/offsite\/verify$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    if (!ownsActiveWorkspace(user)) return json(res, 403, { code: 'not-owner', message: 'Only the owner of this workspace can verify off-site backups.' });
    if (!ctx.offsite) return json(res, 200, { ok: false, error: 'Off-site backup is not available on this server.' });
    ctx.offsite.verify(out => {
      activity(user, out.ok ? 'offsite.verified' : 'offsite.verify-failed',
        out.ok ? (out.file + ' matches the live database') : out.error,
        { workspaceId: activeWorkspace(user) && activeWorkspace(user).id });
      res.writeHead(out.ok ? 200 : 502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(Object.assign({ ok: out.ok }, out, out.ok ? {} : { message: out.error })));
    });
  }]);

  /* Download the current database as a file — no dependency, opens in any
     editor or can be fed straight back in through restore-from-json. */
  routes.push(['GET', /^\/api\/backups\/export$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const body = JSON.stringify(ctx.db, null, 1);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="formflow-backup-${stamp}.json"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.end(body);
  }]);

  routes.push(['POST', /^\/api\/backups\/restore$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const body = await readBody(req);
    let parsed = null;
    let source = null;

    if (body.fromJson) {
      /* Pasting a JSON file back in: the way out of "the server lost its data
         and the organiser has the export". */
      try { parsed = typeof body.fromJson === 'string' ? JSON.parse(body.fromJson) : body.fromJson; }
      catch (e) { return json(res, 422, { code: 'bad-json', message: 'That is not valid JSON: ' + e.message }); }
      source = 'uploaded json';
    } else {
      const snap = ctx.backups.read(body.name);
      if (!snap) return json(res, 404, { code: 'not-found', message: 'That snapshot is not on this server.' });
      try { parsed = JSON.parse(snap.raw); }
      catch (e) { return json(res, 422, { code: 'bad-snapshot', message: 'That snapshot is not readable JSON: ' + e.message }); }
      source = snap.name;
    }

    /* Shape check before anything is overwritten. A half-valid file restored
       over a good database is worse than refusing it. */
    const need = ['users', 'events', 'regs'];
    const missing = need.filter(k => !Array.isArray(parsed[k]));
    if (missing.length) {
      return json(res, 422, {
        code: 'wrong-shape',
        message: 'That file is missing ' + missing.join(', ') + ' — it does not look like a FormFlow database, so nothing was changed.'
      });
    }

    /* Archive what is live right now. */
    const before = ctx.backups.snapshot('pre', 'before-restore');

    parsed.sessions = Array.isArray(parsed.sessions) ? parsed.sessions : [];
    parsed.workspaces = Array.isArray(parsed.workspaces) ? parsed.workspaces : [];

    /* ---- keep the person who pressed the button signed in ----
       Sessions are stored as HMACs and the HMAC key is per-process, so every
       token inside an older snapshot is already dead. Restoring those verbatim
       logged the organiser out (the very next click answered "Sign in first")
       and left them staring at an empty console. Instead: keep the live
       session table, and only adopt the snapshot's sessions if it has none of
       its own that we can honour. An explicit re-login is never required for
       the person doing the restore. */
    const liveSessions = Array.isArray(db.sessions) ? db.sessions.slice() : [];
    const myToken = bearerToken(req);
    const myHash = myToken ? FF.hashSessionToken(myToken) : null;
    const keepLive = myHash ? liveSessions.some(s => FF.timingSafeEqualHex(s.tokenHash, myHash)) : false;
    parsed.sessions = keepLive ? liveSessions : (parsed.sessions.length ? parsed.sessions : liveSessions);

    /* Users carry the passwords: if the snapshot predates the account that is
       signed in, re-add it so the organiser is not locked out of their own
       console by their own restore. */
    const me = userByEmail(user.email);
    if (me && !parsed.users.some(u => u.email === me.email)) parsed.users.push(me);

    ctx.reloadDb(parsed);
    ctx.save();

    return json(res, 200, {
      ok: true,
      restoredFrom: source,
      archivedAs: before,
      counts: { users: parsed.users.length, events: parsed.events.length, registrations: parsed.regs.length },
      message: 'Restored. You stay signed in; everyone else may need to sign in again.'
    });
  }]);

  /* ---- events ---- */
  routes.push(['GET', /^\/api\/events$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const ws = activeWorkspace(user);
    const list = ws ? eventsOfUser(user.id).filter(e => e.workspaceId === ws.id) : [];
    return json(res, 200, {
      events: list.map(e => ({
        id: e.id, slug: e.slug, publicSlug: e.publicSlug || e.slug, title: e.title, tagline: e.tagline, venue: e.venue,
        startsAt: e.startsAt, endsAt: e.endsAt, deadline: e.deadline,
        capacity: e.capacity, status: e.status, acceptingResponses: e.acceptingResponses,
        feeAmount: Number(e.feeAmount) || 0,
        teamMode: e.teamMode || { enabled: false },
        fieldCount: (e.fields || []).length,
        counts: ctx.countsOf(regsOfEvent(e.id))
      }))
    });
  }]);

  routes.push(['POST', /^\/api\/events$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    let ws = activeWorkspace(user);
    const body = await readBody(req);
    if (body.workspaceId) ws = workspacesOf(user).find(w => w.id === body.workspaceId && w.role === 'owner') || ws;
    if (!ws) return json(res, 400, { code: 'no-workspace', message: 'Create a workspace first.' });
    const out = createEventFor(user, ws, body);
    if (out.errors) return json(res, 422, { code: 'validation', message: 'Please check the form', errors: out.errors });
    const ev = out.event;
    return json(res, 201, { ok: true, event: organiserEvent(ev) });
  }]);

  function organiserEvent(e) {
    return {
      id: e.id, slug: e.slug, publicSlug: e.publicSlug || e.slug, title: e.title, tagline: e.tagline, venue: e.venue,
      startsAt: e.startsAt, endsAt: e.endsAt, deadline: e.deadline,
      capacity: e.capacity, waitlistEnabled: e.waitlistEnabled, waitlistCap: e.waitlistCap,
      /* Fee and team settings are read by the Money tab, the Team tab and the
         fee column. They exist on the stored event; this shaper is what the
         console actually receives, so leaving them out made every one of those
         screens look empty even though the write had succeeded. */
      feeAmount: Number(e.feeAmount) || 0, feeNote: e.feeNote || '',
      teamMode: e.teamMode || { enabled: false, minSize: 1, maxSize: 6 },
      reminderCount: (e.reminders || []).length,
      status: e.status, acceptingResponses: e.acceptingResponses,
      schemaVersion: e.schemaVersion, fields: e.fields, createdAt: e.createdAt,
      formHash: e.formHash, secret: e.secret, workspaceId: e.workspaceId
    };
  }

  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/detail$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: a.error === 401 ? 'Sign in first.' : 'Event not found.' });
    const regs = regsOfEvent(a.ev.id);
    return json(res, 200, {
      event: organiserEvent(a.ev),
      counts: ctx.countsOf(regs),
      sheet: sheetPayload(a.ev, regs),
      clashCount: FF.findClashes(db.events.filter(e => e.workspaceId === a.ev.workspaceId), db.regs.filter(r => db.events.some(e => e.workspaceId === a.ev.workspaceId && e.id === r.eventId))).filter(c => c.a.eventId === a.ev.id || c.b.eventId === a.ev.id).length
    });
  }]);

  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/update$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: a.error === 401 ? 'Sign in first.' : 'Event not found.' });
    const body = await readBody(req);
    const ev = a.ev;
    const errs = {};

    if (body.title !== undefined) {
      const t = String(body.title).trim();
      if (!t) errs.title = 'Give the event a name.';
      else if (t.length > 90) errs.title = 'Keep the name under 90 characters.';
      else ev.title = t;
    }
    ['tagline', 'venue', 'deadline'].forEach(k => {
      if (body[k] !== undefined) ev[k] = String(body[k] || '').slice(0, 200) || null;
    });
    if (body.startsAt !== undefined || body.endsAt !== undefined) {
      const startsAt = body.startsAt !== undefined ? String(body.startsAt) : ev.startsAt;
      const endsAt = body.endsAt !== undefined ? String(body.endsAt) : ev.endsAt;
      const w = FF.eventWindow({ startsAt, endsAt });
      if (!FF.parseWhen(startsAt)) errs.startsAt = 'That start time does not parse.';
      else if (!FF.parseWhen(endsAt)) errs.endsAt = 'That end time does not parse.';
      else if (!w) errs.endsAt = 'The end must be after the start.';
      else { ev.startsAt = startsAt; ev.endsAt = endsAt; }
    }
    if (body.capacity !== undefined) {
      ev.capacity = body.capacity === '' || body.capacity === null ? null : Math.max(1, Math.min(5000, Number(body.capacity) || 0)) || null;
    }
    if (body.feeAmount !== undefined) ev.feeAmount = cleanFee(body.feeAmount);
    if (body.feeNote !== undefined) ev.feeNote = String(body.feeNote || '').slice(0, 200);
    if (body.teamMode && typeof body.teamMode === 'object') {
      ev.teamMode = {
        enabled: body.teamMode.enabled === true,
        minSize: Math.max(1, Math.min(20, Number(body.teamMode.minSize) || 1)),
        maxSize: Math.max(1, Math.min(20, Number(body.teamMode.maxSize) || 6)),
        collectMembers: !!body.teamMode.collectMembers
      };
    }
    if (body.waitlistCap !== undefined) {
      ev.waitlistCap = body.waitlistCap === '' || body.waitlistCap === null ? null : Math.max(0, Math.min(2000, Number(body.waitlistCap)));
    }
    /* Absent here meant the switch did nothing: create stored the flag, update
       ignored it, so turning the waitlist off (or back on) silently failed and
       the event kept refusing everyone with "the waitlist is off". */
    if (body.waitlistEnabled !== undefined) ev.waitlistEnabled = body.waitlistEnabled !== false && body.waitlistEnabled !== 'false';
    if (body.status !== undefined && ['draft', 'published', 'closed'].includes(body.status)) ev.status = body.status;
    if (body.acceptingResponses !== undefined) ev.acceptingResponses = !!body.acceptingResponses;

    if (Object.keys(errs).length) return json(res, 422, { code: 'validation', message: 'Please check the form', errors: errs });

    if (Array.isArray(body.fields)) {
      const next = normaliseFields(body.fields, ev.fields);
      if (!next.length) return json(res, 422, { code: 'validation', message: 'A form needs at least one question.', errors: { fields: 'Add a question.' } });
      // Removing a question never destroys the answers already collected:
      // they stay in answers and remain importable, they just leave the sheet.
      const changed = JSON.stringify(next) !== JSON.stringify(ev.fields);
      ev.fields = next;
      if (changed) {
        ev.schemaVersion = (ev.schemaVersion || 1) + 1;
        ev.formHash = FF.hmacSha256Hex(ev.secret, JSON.stringify(ev.fields)).slice(0, 12);
      }
    }
    /* A bigger room (or a cleared capacity) can seat the people who were told
       there was no place. Promote them, and say so in the response. */
    let promoted = null;
    if (body.capacity !== undefined || body.waitlistCap !== undefined) promoted = promote(ev, 'capacity was increased');
    activity(a.user, 'event.updated', ev.title, { eventId: ev.id, workspaceId: ev.workspaceId });
    save();
    return json(res, 200, { ok: true, event: organiserEvent(ev), promoted: promoted ? editableReg(ev, promoted) : null });
  }]);

  routes.push(['DELETE', /^\/api\/events\/([A-Za-z0-9_-]+)$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Event not found.' });
    if (a.ws.ownerId !== a.user.id) return json(res, 403, { code: 'not-owner', message: 'Only the workspace owner can delete an event.' });
    /* Snapshot first, labelled with this event, so "I deleted the wrong event"
       is a restore away instead of an apology. */
    const before = ctx.backups.snapshot('pre', 'delete-' + (a.ev.slug || a.ev.id));
    const regsDropped = regsOfEvent(a.ev.id).length;
    db.events = db.events.filter(e => e.id !== a.ev.id);
    db.regs = db.regs.filter(r => r.eventId !== a.ev.id);
    activity(a.user, 'event.deleted', a.ev.title + ' · ' + regsDropped + ' registration(s)', { workspaceId: a.ev.workspaceId });
    save();
    return json(res, 200, {
      ok: true,
      deleted: { eventId: a.ev.id, title: a.ev.title, registrations: regsDropped },
      snapshot: before
    });
  }]);

  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/sheet$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Event not found.' });
    const regs = regsOfEvent(a.ev.id);
    return json(res, 200, { sheet: sheetPayload(a.ev, regs), counts: ctx.countsOf(regs) });
  }]);

  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/sheet\.csv$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    const regs = regsOfEvent(a.ev.id);
    const { columns, rows } = sheetPayload(a.ev, regs);
    const csv = toCsv(columns, rows);
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${a.ev.slug}-registrations.csv"`,
      'Content-Length': Buffer.byteLength(csv)
    });
    return res.end(csv);
  }]);

  /* Check-in from the organiser's desk: by registration id (search and tap)
     or by pasted ticket. Both land on the same rules. */
  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/checkin-sheet$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: a.error === 401 ? 'Sign in first.' : 'Event not found.' });
    const body = await readBody(req);
    let reg = null;
    if (body.regId) {
      reg = db.regs.find(r => r.eventId === a.ev.id && r.regId === String(body.regId));
    } else if (body.ticket) {
      const v = FF.verifyTicket(a.ev.secret, a.ev.id, String(body.ticket));
      if (!v.ok) return json(res, 400, { code: v.reason, message: v.reason === 'bad-signature' ? 'That ticket is forged — the signature does not match.' : 'That ticket is not readable.' });
      reg = db.regs.find(r => r.eventId === a.ev.id && r.regId === v.regId);
    } else {
      return json(res, 400, { code: 'no-target', message: 'Send a regId or a ticket.' });
    }
    if (!reg) return json(res, 404, { code: 'not-found', message: 'That person is not on this list.' });
    if (reg.status === 'cancelled') return json(res, 409, { code: 'cancelled', message: 'That registration was cancelled' + (reg.cancelledReason === 'duplicate' ? ' (duplicate submission).' : '.') });
    if (reg.status === 'waitlisted') return json(res, 409, { code: 'waitlisted', message: 'They are on the waitlist, not confirmed. Promote them first.' });
    if (reg.checkedInAt) return json(res, 409, { code: 'duplicate-scan', message: 'Already checked in at ' + new Date(reg.checkedInAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) + '.' });
    reg.checkedInAt = now();
    save();
    return json(res, 200, { ok: true, reg: publicRegLite(reg), counts: ctx.countsOf(regsOfEvent(a.ev.id)) });
  }]);

  function publicRegLite(r) {
    return { regId: r.regId, name: r.name, email: r.email, status: r.status, checkedInAt: r.checkedInAt };
  }

  /* ================= participants: edit / add / cancel =================

     Everything here re-uses eventAccess() so an outsider gets 404, and
     re-validates answers with FF.validateSubmission so an edit cannot put
     something into the sheet that the public form would have refused. */

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function countsGap(regs, recipients) {
    return Math.max(0, regs.length - recipients.length);
  }

  function editableReg(ev, reg) {
    return {
      regId: reg.regId,
      name: reg.name || null,
      email: reg.email || null,
      status: reg.status,
      cancelledReason: reg.cancelledReason || null,
      checkedInAt: reg.checkedInAt || null,
      certificateId: reg.certificateId || null,
      submittedAt: reg.submittedAt,
      paid: reg.paid || null,
      team: reg.team || null,
      answers: Object.assign({}, reg.answers || {}),
      edits: (reg.edits || []).slice(-8)  /* newest last */
    };
  }

  /* A history entry, so "who changed this and when" is answerable. */
  function noteEdit(reg, what, detail) {
    reg.edits = reg.edits || [];
    reg.edits.push({ at: now(), what: what, detail: String(detail || '').slice(0, 200) });
    if (reg.edits.length > LIMIT.editsPerReg) reg.edits = reg.edits.slice(-LIMIT.editsPerReg);
  }

  /* Editing one row. Answers are validated against the event's live fields;
     system columns (regId, submittedAt) are never writable. */
  routes.push(['PATCH', /^\/api\/events\/([A-Za-z0-9_-]+)\/registrations\/([A-Za-z0-9_-]+)$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Registration not found.' });
    const reg = db.regs.find(r => r.eventId === a.ev.id && r.regId === m[2]);
    if (!reg) return json(res, 404, { code: 'not-found', message: 'That participant is not on this event.' });

    const body = await readBody(req);
    const changed = [];

    if (body.answers && typeof body.answers === 'object') {
      /* Build a candidate answers object and run it through the same
         validator the public form uses. Partial edits are allowed, so the
         validator is given the merged result. */
      const merged = Object.assign({}, reg.answers || {}, body.answers);
      const v = FF.validateSubmission(a.ev, merged);
      if (!v.ok) return json(res, 422, { code: 'validation', message: 'That edit is not valid.', errors: v.errors });

      Object.keys(body.answers).forEach(k => {
        const field = (a.ev.fields || []).find(f => f.key === k);
        if (!field) return;                       /* unknown key: ignored, never stored */
        const before = (reg.answers || {})[k];
        const after = v.clean[k];
        if (String(before == null ? '' : before) !== String(after == null ? '' : after)) {
          changed.push(field.label);
        }
        reg.answers = reg.answers || {};
        reg.answers[k] = after == null ? '' : after;
      });
    }

    const wasConfirmed = reg.status === 'confirmed';
    if (body.status && ['confirmed', 'waitlisted', 'cancelled'].includes(body.status)) {
      /* Giving someone a seat by hand must respect capacity, or the sheet ends
         up with 61 confirmed in a 60-seat room and the waitlist means nothing.
         Refuse loudly and let the organiser decide who loses out. */
      if (body.status === 'confirmed' && reg.status !== 'confirmed' && a.ev.capacity) {
        const confirmedNow = db.regs.filter(r => r.eventId === a.ev.id && r.status === 'confirmed').length;
        if (confirmedNow >= a.ev.capacity) {
          return json(res, 409, {
            code: 'capacity-full',
            message: `All ${a.ev.capacity} seats are taken. Cancel a row or raise the capacity first.`,
            counts: ctx.countsOf(db.regs.filter(r => r.eventId === a.ev.id))
          });
        }
      }
      if (body.status !== reg.status) changed.push('status → ' + body.status);
      reg.status = body.status;
      if (body.status === 'cancelled') reg.cancelledReason = body.reason === 'duplicate' ? 'duplicate' : 'organiser';
      else reg.cancelledReason = null;
    }

    /* Fee: `paid` true/false/null and the amount can be changed on the row.
       Money is never silently invented — an unset fee stays null. */
    if (body.paid !== undefined) {
      const isPaid = body.paid === true || body.paid === 'paid';
      reg.paid = isPaid ? {
        status: 'paid',
        amount: body.amount !== undefined ? cleanFee(body.amount) : cleanFee(reg.paid && reg.paid.amount || a.ev.feeAmount || 0),
        at: now(),
        by: a.user.email
      } : { status: 'unpaid', amount: cleanFee(a.ev.feeAmount || 0), at: null, by: a.user.email };
      changed.push(isPaid ? 'marked paid' : 'marked unpaid');
    }

    if (!changed.length) return json(res, 200, { ok: true, unchanged: true, registration: editableReg(a.ev, reg) });
    noteEdit(reg, 'edited', changed.join(', '));

    /* A cancelled row frees its seat. Before this, the waitlist never moved and
       a student who wanted to come was left out while the seat sat empty. */
    let promoted = null;
    if (wasConfirmed && reg.status !== 'confirmed') promoted = promote(a.ev, 'a seat was freed', reg.regId);

    if (promoted) activity(a.user, 'promoted', promoted.name + ' moved off the waitlist for ' + a.ev.title, { eventId: a.ev.id, workspaceId: a.ev.workspaceId });
    activity(a.user, 'registration.changed', (reg.name || reg.regId) + ': ' + changed.join(', ') + ' · ' + a.ev.title, { eventId: a.ev.id, workspaceId: a.ev.workspaceId });
    save();
    return json(res, 200, {
      ok: true,
      changed: changed,
      registration: editableReg(a.ev, reg),
      promoted: promoted ? editableReg(a.ev, promoted) : null,
      counts: ctx.countsOf(regsOfEvent(a.ev.id))
    });
  }]);

  /* Adding a participant by hand — the walk-in at the desk, or someone who
     paid in cash. Same validation, same duplicate rule, same clash flagging. */
  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/registrations$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Event not found.' });
    const body = await readBody(req);
    const v = FF.validateSubmission(a.ev, body.answers);
    if (!v.ok) return json(res, 422, { code: 'validation', message: 'Please fix the highlighted answers.', errors: v.errors });

    /* Duplicate guard: one live registration per person per event. */
    const contact = FF.contactOf(a.ev, v.clean);
    const dupe = regsOfEvent(a.ev.id).find(r => {
      if (r.status === 'cancelled') return false;
      const c = FF.contactOf(a.ev, r.answers || {});
      return c && contact && ((c.email && contact.email && c.email.toLowerCase() === contact.email.toLowerCase())
        || (c.phone && contact.phone && FF.normPhone(c.phone) === FF.normPhone(contact.phone)));
    });
    if (dupe) return json(res, 409, { code: 'duplicate', message: 'That person is already registered as ' + dupe.regId + '.', regId: dupe.regId });

    const c = ctx.countsOf(regsOfEvent(a.ev.id));
    let status = 'confirmed';
    if (a.ev.capacity && c.confirmed >= a.ev.capacity) {
      if (!a.ev.waitlistEnabled) return json(res, 409, { code: 'full', message: 'The event is full and the waitlist is off.' });
      status = 'waitlisted';
    }

    const reg = {
      regId: newId('REG'),
      eventId: a.ev.id,
      answers: v.clean,
      name: v.clean[(a.ev.fields.find(f => f.key === 'name') || {}).key] || '',
      email: contact ? contact.email : '',
      phone: contact ? contact.phone : '',
      status,
      submittedAt: now(),
      checkedInAt: body.checkInNow ? now() : null,
      certificateId: null,
      source: 'organiser',
      edits: [{ at: now(), what: 'added by hand', detail: '' }]
    };
    db.regs.push(reg);
    save();
    const clashes = FF.findClashes([a.ev], [reg]);
    return json(res, 201, {
      ok: true,
      registration: editableReg(a.ev, reg),
      clashes,
      counts: ctx.countsOf(regsOfEvent(a.ev.id))
    });
  }]);

  /* Deleting vs cancelling. Cancel keeps the row (a record that they were in
     and backed out); delete removes it for a genuine data-entry mistake. */
  routes.push(['DELETE', /^\/api\/events\/([A-Za-z0-9_-]+)\/registrations\/([A-Za-z0-9_-]+)$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Registration not found.' });
    const reg = db.regs.find(r => r.eventId === a.ev.id && r.regId === m[2]);
    if (!reg) return json(res, 404, { code: 'not-found', message: 'That participant is not on this event.' });

    const hard = /[?&]hard=1/.test(req.url || '');
    if (hard) {
      db.regs = db.regs.filter(r => !(r.eventId === a.ev.id && r.regId === m[2]));
    } else {
      reg.status = 'cancelled';
      reg.cancelledReason = 'organiser';
      noteEdit(reg, 'cancelled', 'by an organiser');
    }
    let promoted = null;
    if (reg.status === 'confirmed') promoted = promote(a.ev, hard ? 'a row was deleted' : 'a seat was freed', reg.regId);
    activity(a.user, hard ? 'registration.deleted' : 'registration.cancelled',
      (reg.name || reg.regId) + ' · ' + a.ev.title, { eventId: a.ev.id, workspaceId: a.ev.workspaceId });
    save();
    return json(res, 200, {
      ok: true, hard: hard,
      promoted: promoted ? editableReg(a.ev, promoted) : null,
      counts: ctx.countsOf(regsOfEvent(a.ev.id))
    });
  }]);

  /* Bulk actions — the whole reason a spreadsheet feels good. */
  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/registrations\/bulk$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Event not found.' });
    const body = await readBody(req);
    const ids = Array.isArray(body.regIds) ? body.regIds.map(String) : [];
    if (!ids.length) return json(res, 400, { code: 'no-targets', message: 'Select at least one row.' });
    const action = String(body.action || '');
    const mine = regsOfEvent(a.ev.id).filter(r => ids.includes(r.regId));
    if (!mine.length) return json(res, 404, { code: 'not-found', message: 'None of those rows are on this event.' });

    let done = 0;
    for (const r of mine) {
      if (action === 'confirm' && r.status !== 'confirmed') { r.status = 'confirmed'; r.cancelledReason = null; done++; }
      else if (action === 'waitlist' && r.status !== 'waitlisted') { r.status = 'waitlisted'; done++; }
      else if (action === 'cancel' && r.status !== 'cancelled') { r.status = 'cancelled'; r.cancelledReason = 'organiser'; done++; }
      else if (action === 'checkin' && !r.checkedInAt && r.status === 'confirmed') { r.checkedInAt = now(); done++; }
      else if (action === 'undo-checkin' && r.checkedInAt) { r.checkedInAt = null; done++; }
      else if (action === 'certify') {
        if (r.checkedInAt && r.status === 'confirmed' && !r.certificateId) {
          r.certificateId = FF.signCertificate(a.ev.secret, a.ev.id, r.regId);
          done++;
        }
      } else if (action === 'delete') { done++; }
      else if (action === 'paid') { r.paid = { status: 'paid', amount: cleanFee(r.paid && r.paid.amount || a.ev.feeAmount || 0), at: now(), by: a.user.email }; done++; }
      else if (action === 'unpaid') { r.paid = { status: 'unpaid', amount: cleanFee(a.ev.feeAmount || 0), at: null, by: a.user.email }; done++; }
      if (action === 'delete') noteEdit(r, 'deleted', 'removed from the event');
      else if (done) noteEdit(r, 'bulk ' + action, ids.length + ' selected');
    }
    if (action === 'delete') {
      db.regs = db.regs.filter(r => !(r.eventId === a.ev.id && ids.includes(r.regId)));
    }
    /* Any bulk action that removes confirmed seats must let the waitlist in. */
    let promoted = null;
    if (['cancel', 'delete', 'waitlist'].includes(action)) promoted = promote(a.ev, 'bulk ' + action, action === 'waitlist' ? ids : null);
    activity(a.user, 'bulk.' + action, done + ' row(s) on ' + a.ev.title, { eventId: a.ev.id, workspaceId: a.ev.workspaceId });
    if (promoted) activity(a.user, 'promoted', promoted.name + ' moved off the waitlist', { eventId: a.ev.id, workspaceId: a.ev.workspaceId });
    save();
    return json(res, 200, {
      ok: true, action, affected: done,
      promoted: promoted ? editableReg(a.ev, promoted) : null,
      counts: ctx.countsOf(regsOfEvent(a.ev.id))
    });
  }]);

  /* Per-question statistics: the sheet answers "who", this answers "what". */
  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/stats$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Event not found.' });
    const regs = regsOfEvent(a.ev.id).filter(r => r.status !== 'cancelled');
    const out = [];
    for (const f of (a.ev.fields || [])) {
      const values = regs.map(r => (r.answers || {})[f.key]).filter(v => v != null && v !== '');
      const item = { key: f.key, label: f.label, type: f.type, answered: values.length, missing: regs.length - values.length };
      if (f.type === 'select' || (f.options && f.options.length)) {
        const tally = {};
        values.forEach(v => { const k = String(v); tally[k] = (tally[k] || 0) + 1; });
        item.buckets = Object.entries(tally).sort((x, y) => y[1] - x[1]).map(([value, count]) => ({ value, count }));
      } else if (/team/i.test(f.key) || f.type === 'number') {
        const nums = values.map(Number).filter(n => isFinite(n));
        if (nums.length) {
          item.numeric = {
            sum: nums.reduce((x, y) => x + y, 0),
            avg: Math.round((nums.reduce((x, y) => x + y, 0) / nums.length) * 10) / 10,
            max: Math.max.apply(null, nums),
            min: Math.min.apply(null, nums)
          };
        }
      } else {
        item.distinct = new Set(values.map(v => String(v).trim().toLowerCase())).size;
      }
      out.push(item);
    }

    const byDay = {};
    regs.forEach(r => {
      const d = String(r.submittedAt || '').slice(0, 10);
      if (d) byDay[d] = (byDay[d] || 0) + 1;
    });

    return json(res, 200, {
      questions: out,
      counts: ctx.countsOf(regsOfEvent(a.ev.id)),
      registrationsByDay: Object.entries(byDay).sort().map(([day, count]) => ({ day, count })),
      sources: regs.reduce((acc, r) => { const k = r.source || 'form'; acc[k] = (acc[k] || 0) + 1; return acc; }, {})
    });
  }]);

  /* ---------- certificates ----------
     The id itself carries the proof: CERT1|<event>|<reg>|<sig>. Nothing here
     invents a new format, so the printed id can be verified offline with the
     same HMAC the ticket uses. Only people who actually turned up get one. */
  function certificateView(ev, r) {
    return {
      regId: r.regId,
      name: r.name,
      email: r.email,
      checkedInAt: r.checkedInAt,
      certificateId: r.certificateId || null,
      /* The human page, not the JSON endpoint: this URL is what goes on the
         certificate QR, and a recruiter scanning it should see a page. */
      verifyUrl: r.certificateId ? '/verify/' + r.certificateId : null,
      signatureValid: r.certificateId ? !!FF.verifyCertificate(ev.secret, ev.id, r.certificateId).ok : false
    };
  }

  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/certificates$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Event not found.' });
    const regs = regsOfEvent(a.ev.id);
    const inside = regs.filter(r => r.checkedInAt && r.status === 'confirmed');
    const issued = inside.filter(r => r.certificateId);
    return json(res, 200, {
      eligible: inside.length,
      issued: issued.map(r => certificateView(a.ev, r)),
      waiting: inside.filter(r => !r.certificateId).map(r => ({ regId: r.regId, name: r.name }))
    });
  }]);

  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/certificates\/issue$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: a.error === 401 ? 'no-session' : 'not-found', message: 'Event not found.' });
    const regs = regsOfEvent(a.ev.id);
    const issued = [];
    let skipped = 0;
    for (const r of regs) {
      /* Checked in AND confirmed. A waitlisted or cancelled person never gets one. */
      if (!(r.checkedInAt && r.status === 'confirmed')) { if (!r.certificateId) skipped++; continue; }
      if (!r.certificateId) {
        r.certificateId = FF.signCertificate(a.ev.secret, a.ev.id, r.regId);
        issued.push(certificateView(a.ev, r));
      }
    }
    if (issued.length) save();
    return json(res, 200, {
      ok: true,
      issued,
      created: issued.length,
      skipped,
      eligible: regs.filter(r => r.checkedInAt && r.status === 'confirmed').length
    });
  }]);

  routes.push(['GET', /^\/api\/clashes$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const evs = db.events.filter(e => db.workspaces.some(w => w.id === e.workspaceId &&
      (w.ownerId === user.id || (w.members || []).some(x => x.userId === user.id))));
    const regs = db.regs.filter(r => evs.some(e => e.id === r.eventId));
    const clashes = FF.findClashes(evs, regs);
    return json(res, 200, { clashes, count: clashes.length });
  }]);

  /* ---- public: the form a participant actually opens ---- */
  routes.push(['GET', /^\/api\/f\/([A-Za-z0-9_-]+)$/, async (req, res, m) => {
    const ev = findPublicEvent(m[1]);
    if (!ev) return json(res, 404, { code: 'not-found', message: 'This form link is not valid.' });
    const ws = db.workspaces.find(w => w.id === ev.workspaceId);
    const c = ctx.countsOf(regsOfEvent(ev.id));
    const w = FF.eventWindow(ev);
    const nowMs = Date.now();
    let state = 'open';
    if (ev.status !== 'published' || !ev.acceptingResponses) state = 'closed';
    else if (ev.deadline && new Date(ev.deadline) < new Date()) state = 'deadline';
    else if (w && nowMs > w.end) state = 'ended';
    else if (ev.capacity && c.confirmed >= ev.capacity && !ev.waitlistEnabled) state = 'full';
    return json(res, 200, {
      event: {
        id: ev.id, slug: ev.slug, title: ev.title, tagline: ev.tagline, venue: ev.venue,
        startsAt: ev.startsAt || ev.eventDate, endsAt: ev.endsAt, deadline: ev.deadline,
        capacity: ev.capacity, status: ev.status, fields: ev.fields,
        waitlistEnabled: !!ev.waitlistEnabled, waitlistCap: ev.waitlistCap,
        feeAmount: Number(ev.feeAmount) || 0, feeNote: ev.feeNote || '',
        teamMode: ev.teamMode || { enabled: false },
        workspace: ws ? ws.name : '', college: ws ? ws.college : '',
        state, seatsLeft: ev.capacity ? Math.max(0, ev.capacity - c.confirmed) : null,
        startsIn: w ? Math.round((w.start - nowMs) / 60000) : null
      }
    });
  }]);

  routes.push(['POST', /^\/api\/f\/([A-Za-z0-9_-]+)$/, async (req, res, m) => {
    const ev = findPublicEvent(m[1]);
    if (!ev) return json(res, 404, { code: 'not-found', message: 'This form link is not valid.' });

    const ip = req.socket.remoteAddress || 'x';
    const rl = rateLimit('submit:' + ev.id + ':' + ip, LIMIT.submitPerEvent, 10 * 60 * 1000);
    if (!rl.ok) return json(res, 429, { code: 'rate-limited', message: `Too many submissions. Try again in ${rl.retryIn}s.` });

    const body = await readBody(req);
    const v = FF.validateSubmission(ev, body.answers);
    if (!v.ok) {
      const err = { code: 'validation', message: 'Please check the highlighted answers.', errors: v.errors };
      return json(res, 422, err);
    }

    /* ---- teams ---- A team registration is one row; the team block comes
       from body.team, never from answers, so it cannot collide with a field. */
    let team = null;
    const tm = ev.teamMode || {};
    if (tm.enabled) {
      const raw = body.team && typeof body.team === 'object' ? body.team : {};
      const teamName = String(raw.name || '').trim().slice(0, 80);
      const membersRaw = Array.isArray(raw.members) ? raw.members.slice(0, 20) : [];
      const members = membersRaw.map(m => ({
        name: FF.normName(m && m.name || '').slice(0, 80),
        email: FF.normaliseAccountEmail(m && m.email || '')
      })).filter(m => m.name || m.email);
      if (!teamName) {
        return json(res, 422, { code: 'validation', message: 'A team needs a name.', errors: { teamName: 'Give your team a name.' } });
      }
      const size = 1 + members.length;
      if (tm.minSize && size < tm.minSize) {
        return json(res, 422, { code: 'validation', message: 'Teams need at least ' + tm.minSize + ' people.', errors: { teamSize: 'Add ' + (tm.minSize - size) + ' more member(s).' } });
      }
      if (tm.maxSize && size > tm.maxSize) {
        return json(res, 422, { code: 'validation', message: 'Teams can have at most ' + tm.maxSize + ' people.', errors: { teamSize: 'Remove ' + (size - tm.maxSize) + ' member(s).' } });
      }
      const badEmail = members.find(m => m.email && !FF.isEmail(m.email));
      if (badEmail) return json(res, 422, { code: 'validation', message: 'One teammate email does not look right.', errors: { teamMembers: badEmail.email } });
      team = { name: teamName, members: members, joinedAt: now() };
    }

    const contact = FF.contactOf(ev, v.clean);
    const c = ctx.countsOf(regsOfEvent(ev.id));
    const nowMs = Date.now();
    if (ev.status !== 'published' || !ev.acceptingResponses) {
      return json(res, 403, { code: 'closed', message: 'This form is not accepting responses.' });
    }
    if (ev.deadline && new Date(ev.deadline) < new Date()) {
      return json(res, 403, { code: 'deadline-passed', message: 'Registration closed on ' + String(ev.deadline).slice(0, 10) });
    }
    const w = FF.eventWindow(ev);
    if (w && nowMs > w.end) return json(res, 403, { code: 'ended', message: 'This event has already finished.' });

    /* The built-in form can block duplicates at submit time — unlike a Google
       Form, this is our page, so we should. One live registration per person
       per event, matched on email or phone, and the participant gets a clear
       answer instead of a second empty seat. */
    const teamEmails = team ? team.members.map(m => m.email).filter(Boolean) : [];

    // Both duplicate detection and the insert must be inside the same lock.
    // Checking first and then waiting for the lock lets two concurrent
    // requests for the same person both pass the check.
    const result = await ctx.withLock('submit:' + ev.id, async () => {
      const existing = regsOfEvent(ev.id).filter(r => r.status !== 'cancelled');
      const clashReg = existing.find(r => {
        if ((contact.email && r.email && r.email === contact.email) ||
            (contact.phone && r.phone && r.phone === contact.phone)) return true;
        if (!teamEmails.length) return false;
        return FEAT.teamContactEmails(r).some(e => teamEmails.includes(e));
      });
      if (clashReg) return { clashReg };
      return { reg: await ctx.submitToEvent(ev, v.clean, contact, c, team) };
    });
    if (result.clashReg) {
      const clashReg = result.clashReg;
      return json(res, 409, {
        code: 'already-registered',
        message: 'You are already registered for this event.',
        existing: { regId: clashReg.regId, status: clashReg.status, submittedAt: clashReg.submittedAt, name: clashReg.name }
      });
    }
    const reg = result.reg;
    if (!reg) {
      return json(res, 409, { code: 'full', message: 'The event is full and the waitlist is off.' });
    }

    /* Clash FLAG, never a block (the user's explicit choice).
       The participant is told, and the organiser sees it too. */
    /* Compare against the other events in this workspace only. Passing the
       event's own registrations as a `reg` filter used to hide the clash
       whenever the person's row in the OTHER event was not the one filtered
       on — here the two rows have different ids, so nothing survived the
       filter and the participant saw no warning. Filter by the person's
       contact instead. */
    const wsEvents = db.events.filter(e => e.workspaceId === ev.workspaceId);
    const wsRegs = db.regs.filter(r => wsEvents.some(e => e.id === r.eventId));
    const clashes = FF.findClashes(wsEvents, wsRegs).filter(x => {
      const sameEmail = reg.email && x.person.contact === reg.email;
      const samePhone = reg.phone && x.person.key === 'phone:' + reg.phone;
      return (sameEmail || samePhone) &&
        (x.a.eventId === ev.id || x.b.eventId === ev.id);
    });

    return json(res, reg.status === 'waitlisted' ? 202 : 201, {
      ok: true,
      registration: {
        regId: reg.regId, status: reg.status, ticket: reg.ticket,
        name: reg.name, submittedAt: reg.submittedAt
      },
      clashes: clashes.map(x => ({
        with: x.a.regId === reg.regId ? x.b : x.a,
        overlapMinutes: x.overlapMinutes
      })),
      counts: ctx.countsOf(regsOfEvent(ev.id))
    });
  }]);

  mount.sheetFor = sheetPayload;

  /* ---- extras: duplicate, reminders, activity, analytics, roles, fees,
     uploads, self-cancel, feedback, calendar, the verification page ----
     Mounted here rather than in server.js so they run against the same live
     db and the same session/ownership helpers as everything else. */
  const originOf = (req) => {
    if (process.env.FF_PUBLIC_ORIGIN) return process.env.FF_PUBLIC_ORIGIN;
    const host = req.headers['x-forwarded-host'] || req.headers.host || '';
    const proto = req.headers['x-forwarded-proto'] || 'http';
    return host ? proto + '://' + host : '';
  };
  const ExtraRoutes = require('./extras.js').mountExtras({
    db, save, json, readBody, now,
    currentUser, eventAccess, workspacesOf, regsOfEvent,
    activity, promote, cleanFee, noteEdit, editableReg,
    emailer: ctx.mail, originOf,
    rateLimit
  });
  ExtraRoutes.forEach(r => routes.push(r));

  return routes;
}

module.exports = { mount };
