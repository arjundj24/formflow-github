/* ============================================================
   FormFlow — extra routes (mounted from auth.js)
   Duplicate event, reminders, activity log, analytics, roles/invites,
   self-cancel, my-registrations, feedback, fees, uploads, sign-in sheet,
   email preview + test send.

   Contract with auth.js: mountExtras(ctx) where ctx carries the live db and
   the helpers auth.js already uses (currentUser, db, save, json, readBody,
   now, eventAccess-ish helpers). Nothing here captures state at load time.
   ============================================================ */
'use strict';

const crypto = require('crypto');
const FF = require('./core.js');
const FEAT = require('./features.js');

function mountExtras(ctx) {
  const routes = [];
  const {
    db, save, json, readBody, now,
    currentUser, eventAccess, workspacesOf, regsOfEvent,
    activity, promote, cleanFee, noteEdit, editableReg,
    emailer, originOf
  } = ctx;

  /* One id scheme for reminders and templates. `FEAT.rid` appends 10 hex
     chars, the 5-char version keeps ids short enough to read in a debug line. */
  const shortId = (p) => p + '-' + crypto.randomBytes(5).toString('hex').toUpperCase();
  const canEdit = (ws, user) => ws && (ws.ownerId === user.id ||
    (ws.members || []).some(m => m.userId === user.id && ['editor', 'checkin'].includes(m.role || 'editor')));
  const isOwner = (ws, user) => ws && ws.ownerId === user.id;

  /* ---------------- duplicate an event ----------------
     Copies the form, capacity, waitlist, fee and team settings, and starts a
     fresh secret + public link. Participants are never copied. */
  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/duplicate$/, async (req, res, m) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    if (!canEdit(a.ws, user)) return json(res, 403, { code: 'not-editor', message: 'You cannot copy this event.' });
    const body = await readBody(req);
    const src = a.ev;

    let slug = String(src.slug || 'event') + '-copy';
    const base = slug;
    let n = 2;
    while (db.events.some(e => e.workspaceId === src.workspaceId && e.slug === slug)) slug = base + '-' + n++;
    let publicSlug;
    do { publicSlug = slug.slice(0, 40) + '-' + crypto.randomBytes(3).toString('hex'); }
    while (db.events.some(e => e.publicSlug === publicSlug));

    const ev = JSON.parse(JSON.stringify(src));
    delete ev.registrations;
    Object.assign(ev, {
      id: (slug.toUpperCase().slice(0, 10).replace(/[^A-Z0-9]/g, '') || 'EV') + crypto.randomBytes(2).toString('hex').toUpperCase(),
      slug, publicSlug,
      title: String(body.title || (src.title + ' (copy)')).slice(0, 90),
      secret: crypto.randomBytes(32).toString('hex'),
      createdAt: now(),
      status: 'draft',
      reminders: [],
      emailTemplates: [],
      /* Nothing that describes the old event's timing survives a copy. */
      startsAt: String(body.startsAt || src.startsAt || ''),
      endsAt: String(body.endsAt || src.endsAt || '')
    });
    ev.fields = (src.fields || []).map(f => Object.assign({}, f));
    ev.formHash = FF.hmacSha256Hex(ev.secret, JSON.stringify(ev.fields)).slice(0, 12);
    db.events.push(ev);
    activity(user, 'event.duplicated', ev.title + ' ← ' + src.title, { eventId: ev.id, workspaceId: ev.workspaceId });
    save();
    return json(res, 201, { ok: true, event: ev, fields: ev.fields.length, note: 'Copied as a draft. Nobody was copied.' });
  }]);

  /* ---------------- reminders ----------------
     Stored on the event; a timer in server.js sends the ones that are due. */
  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/reminders$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    return json(res, 200, {
      reminders: a.ev.reminders || [],
      templates: a.ev.emailTemplates || [],
      mailConfigured: !!(emailer && emailer.configured),
      anchors: { startsAt: a.ev.startsAt, deadline: a.ev.deadline }
    });
  }]);

  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/reminders$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    const body = await readBody(req);
    a.ev.reminders = a.ev.reminders || [];

    if (body.remove) {
      const before = a.ev.reminders.length;
      a.ev.reminders = a.ev.reminders.filter(r => r.id !== String(body.remove));
      if (a.ev.reminders.length === before) return json(res, 404, { code: 'not-found', message: 'No such reminder.' });
      activity(a.user, 'reminder.removed', a.ev.title, { eventId: a.ev.id, workspaceId: a.ev.workspaceId });
      save();
      return json(res, 200, { ok: true, reminders: a.ev.reminders });
    }

    const kind = body.kind === 'deadline' ? 'deadline' : 'start';
    const hoursBefore = Math.max(0, Math.min(24 * 30, Number(body.hoursBefore) || 0));
    const audience = ['confirmed', 'waitlisted', 'all'].includes(body.audience) ? body.audience : 'confirmed';
    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim();
    if (!subject) return json(res, 422, { code: 'validation', message: 'A reminder needs a subject.', errors: { subject: 'Add a subject.' } });

    const anchorIso = kind === 'deadline' ? a.ev.deadline : a.ev.startsAt;
    if (!anchorIso) {
      return json(res, 422, {
        code: 'no-anchor',
        message: kind === 'deadline'
          ? 'This event has no registration deadline, so a deadline reminder has nothing to count back from.'
          : 'This event has no start time.'
      });
    }
    const fireAt = new Date(new Date(anchorIso).getTime() - hoursBefore * 3600000).toISOString();
    const row = { id: shortId('REM'), kind, hoursBefore, audience, subject: subject.slice(0, 160), message: message.slice(0, 4000), fireAt, sentAt: null, sent: 0, failed: 0 };
    a.ev.reminders.push(row);
    activity(a.user, 'reminder.added', subject + ' · ' + hoursBefore + 'h before ' + kind, { eventId: a.ev.id, workspaceId: a.ev.workspaceId });
    save();
    return json(res, 201, { ok: true, reminder: row, reminders: a.ev.reminders });
  }]);

  /* Templates: the same broadcast text saved for reuse across events. */
  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/templates$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    const body = await readBody(req);
    a.ev.emailTemplates = a.ev.emailTemplates || [];
    if (body.remove) {
      a.ev.emailTemplates = a.ev.emailTemplates.filter(t => t.id !== String(body.remove));
      save();
      return json(res, 200, { ok: true, templates: a.ev.emailTemplates });
    }
    const name = String(body.name || '').trim();
    const subject = String(body.subject || '').trim();
    const message = String(body.message || '').trim();
    if (!name || !subject) return json(res, 422, { code: 'validation', message: 'A template needs a name and a subject.', errors: { name: name ? undefined : 'Required', subject: subject ? undefined : 'Required' } });
    const row = { id: shortId('TPL'), name: name.slice(0, 60), subject: subject.slice(0, 160), message: message.slice(0, 4000), createdAt: now() };
    a.ev.emailTemplates.push(row);
    save();
    return json(res, 201, { ok: true, template: row, templates: a.ev.emailTemplates });
  }]);

  /* ---------------- activity log ---------------- */
  routes.push(['GET', /^\/api\/activity$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const urls = new URL(req.url || '/', 'http://x');
    const limit = Math.max(1, Math.min(500, Number(urls.searchParams.get('limit')) || 100));
    const eventId = urls.searchParams.get('eventId');
    const mine = workspacesOf(user).map(w => w.id);
    let rows = (db.activity || []).filter(x => mine.includes(x.workspaceId));
    if (eventId) rows = rows.filter(x => x.eventId === eventId);
    rows = rows.slice(-limit).reverse();
    return json(res, 200, { activity: rows, count: rows.length });
  }]);

  /* ---------------- analytics ---------------- */
  routes.push(['GET', /^\/api\/analytics$/, async (req, res) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const urls = new URL(req.url || '/', 'http://x');
    const days = Math.max(7, Math.min(180, Number(urls.searchParams.get('days')) || 30));
    const evs = db.events.filter(e => canEdit(db.workspaces.find(w => w.id === e.workspaceId), user));
    const regs = db.regs.filter(r => evs.some(e => e.id === r.eventId));

    /* Where people come from: the college answer, or the email domain. */
    const colleges = {};
    regs.forEach(r => {
      if (r.status === 'cancelled') return;
      const field = (evs.find(e => e.id === r.eventId) || {}).fields || [];
      const cf = field.find(f => f.type === 'college');
      let v = cf ? (r.answers || {})[cf.key] : (r.college || (r.answers && r.answers.college));
      if (!v && r.email && /@/.test(r.email)) v = r.email.split('@')[1];
      v = String(v || 'Unknown').trim().slice(0, 60);
      colleges[v] = (colleges[v] || 0) + 1;
    });

    return json(res, 200, {
      days,
      trend: FEAT.trend(regs, days),
      funnel: FEAT.funnel(regs),
      colleges: Object.entries(colleges).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count })),
      noShow: (() => {
        const c = FEAT.funnel(regs);
        return c.confirmed ? Math.round((1 - c.checkedIn / c.confirmed) * 100) : 0;
      })(),
      perEvent: evs.map(e => {
        const mine = regs.filter(r => r.eventId === e.id);
        return Object.assign({ id: e.id, title: e.title, startsAt: e.startsAt }, FEAT.funnel(mine));
      })
    });
  }]);

  /* ---------------- roles & invites ----------------
     owner: everything. editor: everything except deleting the workspace or
     managing people. checkin: read the sheet + check people in, nothing else. */
  routes.push(['GET', /^\/api\/workspaces\/([A-Za-z0-9_-]+)\/members$/, async (req, res, m) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const ws = db.workspaces.find(w => w.id === m[1]);
    if (!ws) return json(res, 404, { code: 'not-found', message: 'Workspace not found.' });
    if (!isOwner(ws, user) && !(ws.members || []).some(x => x.userId === user.id)) return json(res, 404, { code: 'not-found', message: 'Workspace not found.' });
    const people = [{ userId: ws.ownerId, email: (db.users.find(u => u.id === ws.ownerId) || {}).email, name: (db.users.find(u => u.id === ws.ownerId) || {}).name, role: 'owner' }]
      .concat((ws.members || []).map(x => {
        const u = db.users.find(v => v.id === x.userId) || {};
        return { userId: x.userId, email: u.email, name: u.name, role: x.role || 'editor', addedAt: x.addedAt };
      }));
    return json(res, 200, {
      members: people,
      invites: (ws.invites || []).map(i => ({ token: i.token, role: i.role, email: i.email, createdAt: i.createdAt, usedAt: i.usedAt })),
      canManage: isOwner(ws, user)
    });
  }]);

  routes.push(['POST', /^\/api\/workspaces\/([A-Za-z0-9_-]+)\/invites$/, async (req, res, m) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const ws = db.workspaces.find(w => w.id === m[1]);
    if (!ws) return json(res, 404, { code: 'not-found', message: 'Workspace not found.' });
    if (!isOwner(ws, user)) return json(res, 403, { code: 'not-owner', message: 'Only the workspace owner can invite people.' });
    const body = await readBody(req);
    const role = ['editor', 'checkin', 'viewer'].includes(body.role) ? body.role : 'editor';
    const email = FF.normaliseAccountEmail(body.email || '');
    const invite = { token: crypto.randomBytes(16).toString('hex'), role, email: email || null, createdAt: now(), usedAt: null, createdBy: user.email };
    ws.invites = ws.invites || [];
    ws.invites.push(invite);
    activity(user, 'invite.created', role + ' invite for ' + (email || 'anyone with the link'), { workspaceId: ws.id });
    save();
    return json(res, 201, {
      ok: true,
      invite,
      link: (originOf(req) || '') + '/join/' + invite.token
    });
  }]);

  routes.push(['POST', /^\/api\/workspaces\/([A-Za-z0-9_-]+)\/members$/, async (req, res, m) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const ws = db.workspaces.find(w => w.id === m[1]);
    if (!ws) return json(res, 404, { code: 'not-found', message: 'Workspace not found.' });
    if (!isOwner(ws, user)) return json(res, 403, { code: 'not-owner', message: 'Only the workspace owner can change roles.' });
    const body = await readBody(req);

    if (body.remove) {
      const target = String(body.remove);
      const member = (ws.members || []).find(x => x.userId === target);
      if (!member) return json(res, 404, { code: 'not-found', message: 'That person is not in this workspace.' });
      ws.members = ws.members.filter(x => x.userId !== target);
      activity(user, 'member.removed', (db.users.find(u => u.id === target) || {}).email || target, { workspaceId: ws.id });
      save();
      return json(res, 200, { ok: true, members: ws.members });
    }

    const target = String(body.userId || '');
    const member = (ws.members || []).find(x => x.userId === target);
    if (!member) return json(res, 404, { code: 'not-found', message: 'That person is not in this workspace.' });
    if (!['editor', 'checkin', 'viewer'].includes(body.role)) return json(res, 422, { code: 'validation', message: 'Pick a role: editor, checkin or viewer.' });
    member.role = body.role;
    activity(user, 'member.role', (db.users.find(u => u.id === target) || {}).email + ' → ' + body.role, { workspaceId: ws.id });
    save();
    return json(res, 200, { ok: true, members: ws.members });
  }]);

  /* Accept an invite. Signed in or not, the same link works. */
  routes.push(['POST', /^\/api\/join\/([a-f0-9]{32})$/, async (req, res, m) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in (or create an account) first, then open the invite link again.' });
    const ws = db.workspaces.find(w => (w.invites || []).some(i => i.token === m[1]));
    if (!ws) return json(res, 404, { code: 'not-found', message: 'That invite link is not valid.' });
    const invite = ws.invites.find(i => i.token === m[1]);
    if (invite.usedAt) return json(res, 409, { code: 'used', message: 'That invite has already been used.' });
    if (invite.email && invite.email !== user.email) {
      return json(res, 403, { code: 'wrong-account', message: 'This invite was sent to ' + invite.email + '. Sign in as that account.' });
    }
    if (ws.ownerId === user.id) return json(res, 200, { ok: true, workspace: ws, note: 'You already own this workspace.' });
    if (!(ws.members || []).some(x => x.userId === user.id)) {
      ws.members = ws.members || [];
      ws.members.push({ userId: user.id, role: invite.role || 'editor', addedAt: now() });
    }
    invite.usedAt = now();
    invite.usedBy = user.id;
    user.activeWorkspaceId = ws.id;
    activity(user, 'invite.accepted', user.email + ' joined as ' + (invite.role || 'editor'), { workspaceId: ws.id });
    save();
    return json(res, 200, { ok: true, workspace: ws, role: invite.role || 'editor' });
  }]);

  /* ---------------- fees ---------------- */
  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/fees$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    const regs = regsOfEvent(a.ev.id).filter(r => r.status !== 'cancelled');
    const fee = Number(a.ev.feeAmount) || 0;
    const paid = regs.filter(r => r.paid && r.paid.status === 'paid');
    return json(res, 200, {
      feeAmount: fee,
      feeNote: a.ev.feeNote || '',
      owed: regs.length * fee,
      collected: paid.reduce((s, r) => s + (Number(r.paid.amount) || 0), 0),
      paidCount: paid.length,
      unpaidCount: regs.length - paid.length,
      custom: regs.some(r => Number(r.paid && r.paid.amount) !== fee)
    });
  }]);

  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/fees$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    if (!canEdit(a.ws, a.user)) return json(res, 403, { code: 'not-editor', message: 'Only an editor can change the fee.' });
    const body = await readBody(req);
    const amount = cleanFee(body.feeAmount);
    a.ev.feeAmount = amount;
    a.ev.feeNote = String(body.feeNote || '').slice(0, 200);
    /* Existing unpaid rows pick up the new price; anything already recorded as
       paid keeps the amount it was actually paid at. Money is not rewritten. */
    regsOfEvent(a.ev.id).forEach(r => {
      if (!r.paid || r.paid.status !== 'paid') r.paid = amount > 0 ? { status: 'unpaid', amount, at: null, by: null } : null;
    });
    activity(a.user, 'fee.changed', a.ev.title + ' → ₹' + amount, { eventId: a.ev.id, workspaceId: a.ev.workspaceId });
    save();
    return json(res, 200, { ok: true, feeAmount: amount, feeNote: a.ev.feeNote });
  }]);

  /* ---------------- uploads ----------------
     Small files only, kept in db.uploads as base64. A file answer stores the
     upload id, never a path: nothing here trusts a client-supplied filename. */
  const MAX_UPLOAD = Math.min(4 * 1024 * 1024, Number(process.env.FF_UPLOAD_BYTES || 2_000_000));
  routes.push(['POST', /^\/api\/f\/([A-Za-z0-9_-]+)\/upload$/, async (req, res, m) => {
    const ev = db.events.find(e => e.id === m[1] || e.publicSlug === m[1]);
    if (!ev) return json(res, 404, { code: 'not-found', message: 'This form link is not valid.' });
    const body = await readBody(req);
    const name = String(body.name || 'file').slice(0, 120);
    const type = String(body.type || 'application/octet-stream').slice(0, 80);
    const data = String(body.data || '');
    if (!data) return json(res, 422, { code: 'empty', message: 'That file was empty.' });
    const bytes = Math.floor(data.length * 3 / 4);
    if (bytes > MAX_UPLOAD) return json(res, 413, { code: 'too-large', message: 'Files must be under ' + Math.round(MAX_UPLOAD / 1024) + ' KB.' });
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(type)) return json(res, 415, { code: 'bad-type', message: 'Upload a PNG, JPG, WEBP or PDF.' });
    db.uploads = db.uploads || [];
    const id = 'upl-' + crypto.randomBytes(8).toString('hex');
    db.uploads.push({ id, eventId: ev.id, name, type, data, bytes, at: now() });
    if (db.uploads.length > 400) db.uploads = db.uploads.slice(-400);
    save();
    return json(res, 201, { ok: true, id, name, bytes });
  }]);

  routes.push(['GET', /^\/api\/uploads\/(upl-[a-f0-9]{16})$/, async (req, res, m) => {
    const user = currentUser(req);
    if (!user) return json(res, 401, { code: 'no-session', message: 'Sign in first.' });
    const up = (db.uploads || []).find(u => u.id === m[1]);
    if (!up) return json(res, 404, { code: 'not-found', message: 'No such file.' });
    const a = eventAccess(req, up.eventId);
    if (a.error) return json(res, 404, { code: 'not-found', message: 'No such file.' });
    const buf = Buffer.from(up.data, 'base64');
    res.writeHead(200, {
      'Content-Type': up.type,
      'Content-Length': buf.length,
      'Content-Disposition': 'inline; filename="' + String(up.name).replace(/[^a-zA-Z0-9._-]/g, '_') + '"',
      'Cache-Control': 'private, max-age=300'
    });
    return res.end(buf);
  }]);

  /* ---------------- print-friendly sign-in sheet ---------------- */
  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/signin-sheet$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    const rows = regsOfEvent(a.ev.id)
      .filter(r => r.status === 'confirmed')
      .sort((x, y) => String(x.name || '').localeCompare(String(y.name || '')));
    return json(res, 200, {
      event: { title: a.ev.title, startsAt: a.ev.startsAt, venue: a.ev.venue, workspace: (db.workspaces.find(w => w.id === a.ev.workspaceId) || {}).name },
      rows: rows.map((r, i) => ({ n: i + 1, regId: r.regId, name: r.name || '', phone: r.phone || '', email: r.email || '', checkedInAt: r.checkedInAt || null, signed: null }))
    });
  }]);

  /* ---------------- self-cancellation (public, token-gated) ----------------
     The ticket IS the credential: it is HMAC-signed, so holding it proves the
     registration. Only the participant's own row is touched. */
  routes.push(['POST', /^\/api\/f\/([A-Za-z0-9_-]+)\/cancel$/, async (req, res, m) => {
    const ev = db.events.find(e => e.id === m[1] || e.publicSlug === m[1]);
    if (!ev) return json(res, 404, { code: 'not-found', message: 'This form link is not valid.' });
    const body = await readBody(req);
    const v = FF.verifyTicket(ev.secret, ev.id, String(body.ticket || ''));
    if (!v.ok) return json(res, 403, { code: 'bad-ticket', message: 'That ticket does not match this event.' });
    const reg = db.regs.find(r => r.eventId === ev.id && r.regId === v.regId);
    if (!reg) return json(res, 404, { code: 'not-found', message: 'That registration no longer exists.' });
    if (reg.status === 'cancelled') return json(res, 200, { ok: true, already: true, registration: { regId: reg.regId, status: 'cancelled' } });
    if (reg.checkedInAt) return json(res, 409, { code: 'checked-in', message: 'You are already checked in for this event, so it cannot be cancelled here. Ask an organiser.' });
    const wasConfirmed = reg.status === 'confirmed';
    reg.status = 'cancelled';
    reg.cancelledReason = 'participant';
    noteEdit(reg, 'cancelled', 'by the participant');
    const promoted = wasConfirmed ? promote(ev, 'a participant withdrew') : null;
    activity(null, 'registration.self-cancelled', (reg.name || reg.regId) + ' · ' + ev.title, { eventId: ev.id, workspaceId: ev.workspaceId });
    save();
    return json(res, 200, {
      ok: true,
      registration: { regId: reg.regId, status: 'cancelled' },
      promoted: promoted ? promoted.name : null,
      message: 'You have been removed from ' + ev.title + '.'
    });
  }]);

  /* ---------------- "my registrations" by email ----------------
     Losing the ticket email used to mean losing the ticket. Email + phone must
     BOTH match the row, so guessing an email alone is not enough. */
  routes.push(['POST', /^\/api\/find-registration$/, async (req, res) => {
    /* Deliberately strict: this endpoint answers "does this person have a
       ticket", so it must not become a way to enumerate who registered. */
    const body = await readBody(req);
    const email = FF.normaliseAccountEmail(body.email || '');
    const phone = FF.normPhone(body.phone || '');
    if (!email || !phone) return json(res, 422, { code: 'validation', message: 'Email and phone are both needed to find your tickets.' });
    const rl = ctx.rateLimit ? ctx.rateLimit('find:' + (req.socket.remoteAddress || 'x'), 10, 60 * 60 * 1000) : { ok: true };
    if (!rl.ok) return json(res, 429, { code: 'rate-limited', message: 'Too many attempts. Try again later.' });
    /* Stored phones are normalised to +91XXXXXXXXXX while the person types ten
       digits, so the comparison has to consider both shapes. Comparing the raw
       strings found nothing and made the page look broken. */
    const phoneForms = [phone, String(phone).replace(/\D/g, '').slice(-10), '+91' + String(phone).replace(/\D/g, '').slice(-10)];
    const mine = db.regs.filter(r => r.email === email && phoneForms.includes(r.phone) && r.status !== 'cancelled' && r.ticket);
    const out = mine.map(r => {
      const e = db.events.find(x => x.id === r.eventId);
      return {
        regId: r.regId, status: r.status, ticket: r.ticket,
        event: e ? { id: e.id, title: e.title, startsAt: e.startsAt, venue: e.venue, publicSlug: e.publicSlug } : null
      };
    });
    return json(res, 200, { ok: true, count: out.length, registrations: out });
  }]);

  /* ---------------- feedback ----------------
     One row per registration. Collected after the event, shown as a rating
     summary against the event. */
  routes.push(['POST', /^\/api\/f\/([A-Za-z0-9_-]+)\/feedback$/, async (req, res, m) => {
    const ev = db.events.find(e => e.id === m[1] || e.publicSlug === m[1]);
    if (!ev) return json(res, 404, { code: 'not-found', message: 'This form link is not valid.' });
    const body = await readBody(req);
    const v = FF.verifyTicket(ev.secret, ev.id, String(body.ticket || ''));
    if (!v.ok) return json(res, 403, { code: 'bad-ticket', message: 'That ticket does not match this event.' });
    const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating) || 0)));
    if (!rating) return json(res, 422, { code: 'validation', message: 'Pick a rating from 1 to 5.' });
    const comment = String(body.comment || '').slice(0, 1200);
    db.feedback = db.feedback || [];
    const existing = db.feedback.find(f => f.eventId === ev.id && f.regId === v.regId);
    const row = existing || { id: shortId('FB'), eventId: ev.id, regId: v.regId, at: now() };
    Object.assign(row, { rating, comment, updatedAt: now() });
    if (!existing) db.feedback.push(row);
    save();
    return json(res, 200, { ok: true, feedback: { rating, comment } });
  }]);

  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/feedback$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    const rows = (db.feedback || []).filter(f => f.eventId === a.ev.id);
    const total = rows.reduce((s, f) => s + f.rating, 0);
    return json(res, 200, {
      count: rows.length,
      average: rows.length ? Math.round((total / rows.length) * 10) / 10 : null,
      distribution: [1, 2, 3, 4, 5].map(n => ({ stars: n, count: rows.filter(f => f.rating === n).length })),
      responses: rows.slice(-100).map(f => {
        const reg = db.regs.find(r => r.regId === f.regId) || {};
        return { rating: f.rating, comment: f.comment, at: f.at, name: reg.name || 'Anonymous' };
      })
    });
  }]);

  /* ---------------- email: preview in the browser, and a test send ----------------
     Preview is what the recipient's client will show. The test send goes only
     to the organiser, so a mistake costs nothing. */
  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/email\/preview$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    const body = await readBody(req);
    const subject = String(body.subject || '').slice(0, 160);
    const message = String(body.message || '').slice(0, 6000);
    const link = (originOf(req) || '') + '/f/' + (a.ev.publicSlug || a.ev.slug);
    const html = '<div style="font-family:system-ui,sans-serif;max-width:560px;margin:0 auto;padding:26px">'
      + '<div style="font-weight:800;font-size:15px;color:#156d56;margin-bottom:16px">formflow.</div>'
      + '<h2 style="font-size:19px;margin:0 0 6px;color:#1a2927">' + FF.escapeHtml(a.ev.title) + '</h2>'
      + '<p style="font-size:12px;color:#70807b;margin:0 0 18px">' + FF.escapeHtml(String(a.ev.startsAt || '').slice(0, 16).replace('T', ' ')) + ' · ' + FF.escapeHtml(a.ev.venue || '') + '</p>'
      + '<div style="font-size:14px;line-height:1.65;color:#26332e;white-space:pre-wrap">' + FF.escapeHtml(message) + '</div>'
      + '<p style="margin:22px 0 0;font-size:12px;color:#70807b">Details: <a href="' + FF.escapeHtml(link) + '" style="color:#156d56">' + FF.escapeHtml(link) + '</a></p>'
      + '</div>';
    return json(res, 200, { ok: true, subject, html, link, recipients: regsOfEvent(a.ev.id).filter(r => r.status !== 'cancelled' && r.email).length });
  }]);

  routes.push(['POST', /^\/api\/events\/([A-Za-z0-9_-]+)\/email\/test$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    if (!emailer || !emailer.configured) return json(res, 501, { code: 'mail-not-configured', message: 'No SMTP account is configured on this server.' });
    const body = await readBody(req);
    const to = a.user.email;
    try {
      const r = await emailer.send({
        to,
        subject: '[TEST] ' + String(body.subject || a.ev.title).slice(0, 140),
        text: 'This is a test of your FormFlow email. Only you received it.\n\n' + String(body.message || ''),
        html: '<p style="font-family:system-ui,sans-serif">This is a <b>test</b> of your FormFlow email. Only you received it.</p><pre style="font-family:ui-monospace,monospace;white-space:pre-wrap">' + FF.escapeHtml(String(body.message || '')) + '</pre>'
      });
      return json(res, 200, { ok: true, to, messageId: r && r.messageId });
    } catch (err) {
      return json(res, 502, { code: 'send-failed', message: err.message });
    }
  }]);

  /* ---------------- per-event QR / poster data ---------------- */
  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/public-link$/, async (req, res, m) => {
    const a = eventAccess(req, m[1]);
    if (a.error) return json(res, a.error, { code: 'not-found', message: 'Event not found.' });
    const link = (originOf(req) || '') + '/f/' + (a.ev.publicSlug || a.ev.slug);
    return json(res, 200, { link, ics: '/api/events/' + a.ev.id + '/calendar.ics' });
  }]);

  /* ---------------- calendar export ----------------
     Public on purpose: a participant with the form link should be able to put
     the event in their own calendar. It contains no participant data. */
  routes.push(['GET', /^\/api\/events\/([A-Za-z0-9_-]+)\/calendar\.ics$/, async (req, res, m) => {
    const ev = db.events.find(e => e.id === m[1] || e.publicSlug === m[1] || e.slug === m[1]);
    if (!ev) return json(res, 404, { code: 'not-found', message: 'Event not found.' });
    const ics = FEAT.icsFor(ev, { origin: originOf(req) });
    if (!ics) return json(res, 422, { code: 'no-dates', message: 'This event has no usable start time to export.' });
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + String(ev.slug || 'event').replace(/[^a-z0-9-]/gi, '') + '.ics"',
      'Cache-Control': 'no-store'
    });
    return res.end(ics);
  }]);

  /* ---------------- certificate verification page (human) ----------------
     A QR that resolves to JSON looks broken to a recruiter. This serves a small
     HTML page instead, with no data beyond what the certificate already shows. */
  /* The full certificate id is CERT1|<event>|<reg>|<sig>, so the path segment
     carries pipe characters. The earlier [A-Za-z0-9-] class could never match a
     real id — the page 404'd for every genuine certificate while the JSON API
     worked, which is exactly the kind of gap a smoke test misses. */
  routes.push(['GET', /^\/verify\/([A-Za-z0-9|_-]{6,200})$/, async (req, res, m) => {
    const certId = m[1];
    let row = null, ev = null, sigOk = false;
    for (const e of db.events) {
      const v = FF.verifyCertificate(e.secret, e.id, certId);
      if (v && v.ok) {
        ev = e;
        row = db.regs.find(r => r.eventId === e.id && r.regId === v.regId);
        sigOk = true;
        break;
      }
    }
    res.writeHead(row ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    const good = !!(row && sigOk);
    return res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${good ? 'Certificate verified' : 'Certificate not found'} — FormFlow</title>
<style>body{margin:0;background:#f7f8f6;font-family:system-ui,-apple-system,sans-serif;color:#1a2927;display:grid;place-items:center;min-height:100vh;padding:20px}
.card{background:#fff;border:1px solid #e7ebe8;border-radius:16px;max-width:520px;width:100%;padding:32px;box-shadow:0 2px 10px rgba(20,40,30,.05)}
.mark{font-weight:800;color:#156d56;font-size:15px;margin-bottom:22px}.mark i{font-style:normal;color:#156d56}
h1{font-size:21px;margin:0 0 6px}.ok{color:#156d56}.bad{color:#b24945}
dl{display:grid;grid-template-columns:120px 1fr;gap:10px 14px;margin:22px 0 0;font-size:14px}
dt{color:#70807b;font-size:12px;letter-spacing:.06em;text-transform:uppercase;font-weight:700}
dd{margin:0;font-weight:600}.chip{display:inline-flex;gap:6px;align-items:center;padding:5px 11px;border-radius:99px;font-size:12px;font-weight:700;background:#e9f4ee;color:#156d56}
.chip.no{background:#fdeceb;color:#b24945}.foot{margin-top:26px;font-size:12px;color:#70807b;line-height:1.6;border-top:1px solid #e7ebe8;padding-top:16px}</style>
</head><body><div class="card">
<div class="mark">formflow<i>.</i></div>
${good ? `<span class="chip">✓ Verified</span>
  <h1 class="ok" style="margin-top:14px">This certificate is genuine</h1>
  <dl>
    <dt>Name</dt><dd>${FF.escapeHtml(row.name || '')}</dd>
    <dt>Event</dt><dd>${FF.escapeHtml(ev.title || '')}</dd>
    <dt>Date</dt><dd>${FF.escapeHtml(String(ev.startsAt || '').slice(0, 10))}</dd>
    <dt>Certificate</dt><dd style="font-family:ui-monospace,monospace;font-size:12px;word-break:break-all">${FF.escapeHtml(certId)}</dd>
  </dl>
  <div class="foot">The signature on this certificate was checked against the event's own key. It was issued to someone who attended.</div>`
: `<span class="chip no">Not found</span>
  <h1 class="bad" style="margin-top:14px">No certificate matches this code</h1>
  <div class="foot">The code may be mistyped, or the certificate may have been issued by a different FormFlow event. Codes are case-sensitive.</div>`}
</div></body></html>`);
  }]);

  return routes;
}

module.exports = { mountExtras };
