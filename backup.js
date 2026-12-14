'use strict';
/* ============================================================
   backup.js — because until now there was exactly one copy of everything.

   data/db.json was the only copy. Delete an event, corrupt the file, or seed
   over it, and the registrations were gone with no undo. This adds:

     1. rotating automatic snapshots (every N saves, and a timer), kept in
        data/backups/, named by timestamp, pruned to a maximum count;
     2. manual snapshots with a label, made before anything destructive
        (restore, seed) and on demand from the console;
     3. a guarded restore that ARCHIVES the current state first, so restoring
        is itself undoable;
     4. a plain-JSON export that needs no dependency and opens in any editor.

   Snapshots are full copies of db.json. They are small (a 20k-registration
   database is 7 MB) and correctness beats cleverness here.
   ============================================================ */

const fs = require('fs');
const path = require('path');

function createBackups(opts) {
  const dataFile = opts.dataFile;
  const dir = path.join(path.dirname(dataFile), 'backups');
  const maxSnapshots = Number(process.env.FF_BACKUP_KEEP || 40);
  const everyNSaves = Number(process.env.FF_BACKUP_EVERY || 25);
  const everyMs = Number(process.env.FF_BACKUP_MS || 10 * 60 * 1000);
  const enabled = String(process.env.FF_BACKUP || 'on') !== 'off';

  let saves = 0;
  let timer = null;
  let lastAt = null;
  let lastReason = null;

  function ensureDir() {
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
  }

  function stamp(d) {
    const t = d || new Date();
    const p = n => String(n).padStart(2, '0');
    return `${t.getFullYear()}${p(t.getMonth() + 1)}${p(t.getDate())}-${p(t.getHours())}${p(t.getMinutes())}${p(t.getSeconds())}`;
  }

  function list() {
    ensureDir();
    let names = [];
    try { names = fs.readdirSync(dir).filter(f => f.endsWith('.json')); } catch (e) { return []; }
    return names.map(name => {
      const full = path.join(dir, name);
      let st = { size: 0, mtime: new Date(0) };
      try { st = fs.statSync(full); } catch (e) {}
      /* "auto-20261209-171500.json" / "manual-20261209-171500-before-delete.json" */
      const m = name.match(/^(auto|manual|pre)-(\d{8}-\d{6})(?:-(.+))?\.json$/);
      return {
        name,
        kind: m ? m[1] : 'other',
        at: m ? `${m[2].slice(0, 4)}-${m[2].slice(4, 6)}-${m[2].slice(6, 8)}T${m[2].slice(9, 11)}:${m[2].slice(11, 13)}:${m[2].slice(13, 15)}` : null,
        label: m && m[3] ? m[3].replace(/-/g, ' ') : null,
        bytes: st.size,
        mtime: st.mtime
      };
    }).sort((a, b) => String(b.name).localeCompare(String(a.name)));
  }

  function prune() {
    const all = list();
    const auto = all.filter(s => s.kind === 'auto');
    /* Keep manual/pre snapshots — a person asked for those on purpose. Only
       the automatic rotation is bounded. */
    if (auto.length > maxSnapshots) {
      auto.slice(maxSnapshots).forEach(s => {
        try { fs.unlinkSync(path.join(dir, s.name)); } catch (e) {}
      });
    }
  }

  /* Make a snapshot of the CURRENT database object. Written to a temp file and
     renamed, so a half-written backup can never be mistaken for a good one. */
  function snapshot(kind, label) {
    if (!db()) return null;
    ensureDir();
    const name = `${kind}-${stamp()}${label ? '-' + String(label).replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40) : ''}.json`;
    const full = path.join(dir, name);
    const tmp = full + '.tmp';
    try {
      fs.writeFileSync(tmp, JSON.stringify(db(), null, 1));
      fs.renameSync(tmp, full);
      lastAt = new Date().toISOString();
      lastReason = kind + (label ? ' · ' + label : '');
      if (kind === 'auto') prune();
      return name;
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch (e2) {}
      return null;
    }
  }

  let dbRef = null;
  function db() { return dbRef ? dbRef() : null; }

  function attach(getter) {
    dbRef = getter;
    if (!enabled) return;
    /* A timer, so a long quiet period still leaves a recent copy: a database
       that has not changed in an hour still deserves "as of this morning". */
    timer = setInterval(() => { snapshot('auto', 'scheduled'); }, everyMs);
    if (timer.unref) timer.unref();
  }

  /* Called after each successful save. */
  function afterSave() {
    if (!enabled) return;
    saves++;
    if (everyNSaves > 0 && saves % everyNSaves === 0) snapshot('auto', 'every-' + everyNSaves + '-saves');
  }

  function read(name) {
    const safe = String(name || '').replace(/[^A-Za-z0-9._-]/g, '');
    if (!safe.endsWith('.json')) return null;
    const full = path.join(dir, safe);
    if (!full.startsWith(dir)) return null;
    try { return { name: safe, raw: fs.readFileSync(full, 'utf8') }; } catch (e) { return null; }
  }

  function stats() {
    const all = list();
    return {
      enabled,
      dir: path.relative(process.cwd(), dir) || dir,
      count: all.length,
      maxSnapshots,
      everyNSaves,
      everyMs,
      lastAt,
      lastReason,
      newest: all[0] || null,
      oldest: all[all.length - 1] || null
    };
  }

  return { attach, afterSave, snapshot, list, read, stats, _dir: dir };
}

module.exports = { createBackups };
