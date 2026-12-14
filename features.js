/* ============================================================
   FormFlow — feature module
   Everything here is additive and dependency-free: schema migration for the
   new fields, waitlist promotion, the activity log, reminder scheduling,
   calendar export, team/payment helpers and small formatting utilities.

   Why a separate file: auth.js is already the biggest route table in the
   project, and these are behaviours that several routes share. Each export
   takes the live db so nothing is captured at require time (the same trap that
   made backups restore into a stale object).
   ============================================================ */
'use strict';

const crypto = require('crypto');
const now = () => new Date().toISOString();
const rid = (p) => p + '-' + crypto.randomBytes(5).toString('hex').toUpperCase();

/* ---------- schema ----------
   Old databases keep working: every new collection is created lazily, and
   every new per-event/per-registration field is optional. Nothing is deleted
   or renamed, so a restore of an older snapshot still loads. */
function ensureSchema(db) {
  db.activity = db.activity || [];
  db.feedback = db.feedback || [];
  db.events = db.events || [];
  db.regs = db.regs || [];
  db.events.forEach(e => {
    e.reminders = Array.isArray(e.reminders) ? e.reminders : [];
    e.emailTemplates = Array.isArray(e.emailTemplates) ? e.emailTemplates : [];
    if (e.feeAmount === undefined) e.feeAmount = 0;
    if (!e.teamMode) e.teamMode = { enabled: false, minSize: 1, maxSize: 6, collectMembers: false };
    if (!Array.isArray(e.fields)) e.fields = [];
    e.fields.forEach(f => {
      if (f.min === undefined) f.min = null;
      if (f.max === undefined) f.max = null;
      if (f.showIf === undefined) f.showIf = null;
      if (f.maxSize === undefined) f.maxSize = null;
    });
  });
  db.regs.forEach(r => {
    if (r.paid === undefined) r.paid = null;
    if (r.team === undefined) r.team = null;
  });
  db.workspaces = db.workspaces || [];
  db.workspaces.forEach(w => {
    w.members = Array.isArray(w.members) ? w.members : [];
    w.invites = Array.isArray(w.invites) ? w.invites : [];
    w.members.forEach(m => { if (!m.role) m.role = 'editor'; });
  });
  return db;
}

/* ---------- activity log ----------
   Append-only, capped. The point is answering "who changed this and when",
   which individual rows cannot answer once a row is gone. */
const ACTIVITY_CAP = 3000;
function logActivity(db, entry) {
  db.activity = db.activity || [];
  const row = {
    id: rid('ACT'),
    at: now(),
    workspaceId: entry.workspaceId || null,
    eventId: entry.eventId || null,
    actor: entry.actor || 'system',
    action: String(entry.action || 'change').slice(0, 40),
    detail: String(entry.detail || '').slice(0, 240)
  };
  db.activity.push(row);
  if (db.activity.length > ACTIVITY_CAP) db.activity = db.activity.slice(-ACTIVITY_CAP);
  return row;
}

/* ---------- waitlist ----------
   The console's cancel path never promoted anyone: a seat opened and the
   waitlisted student stayed waitlisted forever. One helper, called wherever a
   seat frees up (cancel, hard delete, capacity increase, deadline change). */
function promoteWaitlist(ev, regs, reason, excludeRegId) {
  if (!ev) return null;
  const mine = regs.filter(r => r.eventId === ev.id);
  const confirmed = mine.filter(r => r.status === 'confirmed').length;
  if (ev.capacity && confirmed >= ev.capacity) return null;
  /* Someone deliberately moved DOWN to the waitlist must not be handed the
     very seat they just gave up — without the exclusion below, parking the
     person at the head of the queue put them straight back in the chair and
     the button looked like it did nothing. Works for a single id or a bulk
     list of ids. */
  const waiting = mine
    .filter(r => r.status === 'waitlisted' && !(Array.isArray(excludeRegId) ? excludeRegId.includes(r.regId) : r.regId === excludeRegId))
    .sort((a, b) => {
      /* Everyone who has ever held a seat ranks behind someone who never has;
         within each group, first come first served. */
      const ap = a.promotedAt ? 1 : 0, bp = b.promotedAt ? 1 : 0;
      if (ap !== bp) return ap - bp;
      return String(a.submittedAt).localeCompare(String(b.submittedAt));
    });
  if (!waiting.length) return null;
  const next = waiting[0];
  next.status = 'confirmed';
  next.promotedAt = now();
  next.promotedReason = reason || 'seat freed';
  next.edits = next.edits || [];
  next.edits.push({ at: now(), what: 'promoted', detail: 'waitlist → confirmed (' + (reason || 'seat freed') + ')' });
  return next;
}

/* ---------- teams ----------
   A team registration is one row with a team block. Every member's email is a
   real contact for clash detection, otherwise a person registered on two teams
   would never be spotted. */
function teamContactEmails(reg) {
  if (!reg || !reg.team || !Array.isArray(reg.team.members)) return [];
  return reg.team.members
    .map(m => String((m && m.email) || '').trim().toLowerCase())
    .filter(e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e !== String(reg.email || '').toLowerCase());
}

/* ---------- calendar ----------
   A hand-rolled .ics: no dependency, and it opens in Google Calendar, Apple
   Calendar and Outlook, which is the whole point. */
function icsStamp(iso) {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}
function icsEscape(s) {
  return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
function icsFor(ev, opts) {
  opts = opts || {};
  const start = icsStamp(ev.startsAt);
  if (!start) return null;
  const end = icsStamp(ev.endsAt) || start;
  const url = (opts.origin || '') + '/f/' + (ev.publicSlug || ev.slug);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FormFlow//Event//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:' + ev.id + '@formflow',
    'DTSTAMP:' + icsStamp(now()),
    'DTSTART:' + start,
    'DTEND:' + end,
    'SUMMARY:' + icsEscape(ev.title),
    'DESCRIPTION:' + icsEscape((ev.tagline ? ev.tagline + '\n\n' : '') + 'Register: ' + url),
    'LOCATION:' + icsEscape(ev.venue || ''),
    'URL:' + url,
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  return lines.join('\r\n') + '\r\n';
}

/* ---------- analytics ----------
   All of it is derived from submittedAt, so no new data had to be collected. */
function dayKey(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
function trend(regs, days) {
  const n = Math.max(1, Math.min(180, Number(days) || 30));
  const out = [];
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const byDay = {};
  regs.forEach(r => {
    const k = dayKey(r.submittedAt);
    if (k) byDay[k] = (byDay[k] || 0) + 1;
  });
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(today.getTime() - i * 86400000);
    const k = d.toISOString().slice(0, 10);
    out.push({ date: k, count: byDay[k] || 0 });
  }
  return out;
}
function funnel(regs) {
  const active = regs.filter(r => r.status !== 'cancelled');
  return {
    submitted: regs.length,
    confirmed: active.filter(r => r.status === 'confirmed').length,
    waitlisted: active.filter(r => r.status === 'waitlisted').length,
    cancelled: regs.length - active.length,
    checkedIn: active.filter(r => r.checkedInAt).length,
    certified: active.filter(r => r.certificateId).length
  };
}

/* ---------- reminders ----------
   Checked on a timer. A reminder is due when (anchor - hoursBefore) has passed
   and it has not been sent. Anchors: the event start, or the registration
   deadline. Failures are recorded, never retried forever. */
function dueReminders(ev, atMs) {
  const list = Array.isArray(ev.reminders) ? ev.reminders : [];
  const out = [];
  for (const r of list) {
    if (r.sentAt) continue;
    const anchorIso = r.kind === 'deadline' ? ev.deadline : ev.startsAt;
    if (!anchorIso) continue;
    const anchor = new Date(anchorIso).getTime();
    if (isNaN(anchor)) continue;
    const fireAt = anchor - (Number(r.hoursBefore) || 0) * 3600000;
    if (atMs >= fireAt) out.push(r);
  }
  return out;
}

module.exports = {
  ensureSchema, logActivity, promoteWaitlist, teamContactEmails,
  icsFor, trend, funnel, dueReminders, rid, now
};
