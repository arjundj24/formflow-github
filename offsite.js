'use strict';
/* ============================================================
   offsite.js — the copy that is not in the same building.

   Every snapshot this app makes lands in data/backups/, which is on the
   same disk as data/db.json. A dead disk takes both. This module pushes the
   newest snapshot to a remote the club controls (their Google Drive, or
   anything else rclone speaks) so "the laptop died" stops being a
   catastrophe.

   WHY RCLONE AND NOT A HAND-WRITTEN GOOGLE CLIENT

   Writing a Drive client ourselves means storing a Google OAuth token for the
   club account in our own database — a credential that grants access to that
   account's mail, docs and photos, kept in the same file we are trying to
   protect. It would also mean owning the 7-day refresh-token cliff that
   Google applies to unverified apps in "Testing".

   rclone already solves both: the token lives in rclone's own config file
   (never in db.json, never exposed by any route), and refreshing it is
   rclone's problem. It also means swapping Drive for S3 or another machine
   later is a change to one string, not a rewrite.

   With no configuration at all this module is inert: status() says
   "not configured" and nothing else in the app changes. That matters — the
   offline backup path must never depend on the network.
   ============================================================ */

const fs = require('fs');
const path = require('path');
const { execFile, execFileSync } = require('child_process');

function createOffsite(opts) {
  const backups = opts.backups;          // the backup module, for list()/snapshot()
  const dataDir = path.dirname(opts.dataFile);
  const remote = String(process.env.FF_OFFSITE_REMOTE || '').trim();   // e.g. "gdrive:formflow-backups"
  const bin = String(process.env.FF_RCLONE || 'rclone').trim();
  const enabled = String(process.env.FF_OFFSITE || 'on') !== 'off';
  const everyMs = Number(process.env.FF_OFFSITE_MS || 24 * 60 * 60 * 1000);  // nightly
  /* The no-rclone path: an Apps Script endpoint in the club's own Drive. */
  const webhookUrl = String(process.env.FF_BACKUP_WEBHOOK || '').trim();
  const webhookToken = String(process.env.FF_BACKUP_TOKEN || '').trim();
  const staleHours = Number(process.env.FF_OFFSITE_STALE_HOURS || 48);
  const stateFile = path.join(dataDir, 'offsite-state.json');

  let timer = null;
  let running = false;

  /* ---------- state ---------- */
  function readState() {
    try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); }
    catch (e) { return { lastAttemptAt: null, lastOkAt: null, lastError: null, lastBytes: 0, lastFile: null, uploaded: [] }; }
  }
  function writeState(s) {
    try {
      fs.writeFileSync(stateFile + '.tmp', JSON.stringify(s, null, 1));
      fs.renameSync(stateFile + '.tmp', stateFile);
    } catch (e) { /* a status file we cannot write must not crash a backup */ }
  }

  /* ---------- is rclone there? ---------- */
  let versionCache;
  function rcloneVersion() {
    if (versionCache !== undefined) return versionCache;
    try {
      const out = execFileSync(bin, ['version'], { timeout: 5000, encoding: 'utf8' });
      versionCache = (out.match(/rclone v?([\d.]+)/i) || [])[1] || 'installed';
    } catch (e) { versionCache = null; }
    return versionCache;
  }

  function configured() { return enabled && !!remote && !!rcloneVersion(); }

  /* A human sentence for every way this can be un-ready. The console shows
     this verbatim, because "why is my backup not running" is the only
     question anyone ever asks about this feature. */
  function why() {
    if (!enabled) return 'Off-site backup is switched off (FF_OFFSITE=off).';
    if (!remote && webhookUrl) {
      return webhookToken ? null
        : 'FF_BACKUP_WEBHOOK is set but FF_BACKUP_TOKEN is empty — the endpoint would accept anything. Set both.';
    }
    if (!remote) return 'No destination set. On a laptop: FF_OFFSITE_REMOTE=gdrive:formflow-backups. On a host: FF_BACKUP_WEBHOOK. See DEPLOY.md step 5.';
    if (!rcloneVersion()) return 'rclone is not installed on this machine. Install it, then run: rclone config';
    return null;
  }

  /* ---------- upload ---------- */
  function newestLocal() {
    const all = backups.list();
    return all.length ? all[0] : null;    // list() is newest-first
  }

  /* Copies one snapshot up. execFile, not exec: the path can contain spaces
     and we are not handing a shell a filename built from a timestamp. */
  /* A second destination that is not rclone.
     A free PaaS has 512 MB of memory and no rclone binary, so the Google
     Drive story "let rclone hold the token" cannot run there. This posts the
     snapshot straight to a Google Apps Script web app running in the club's
     own Drive (see DEPLOY.md) — the token never comes near this
     app, and nothing needs installing on the host. */
  function uploadByWebhook(fileName, cb) {
    const done = typeof cb === 'function' ? cb : () => {};
    const local = path.join(dataDir, 'backups', fileName);
    if (!fs.existsSync(local)) return done({ ok: false, error: 'That snapshot is not on disk: ' + fileName });
    let body;
    try { body = fs.readFileSync(local); } catch (e) { return done({ ok: false, error: 'Cannot read the snapshot: ' + e.message }); }
    const started = Date.now();
    const url = webhookUrl + (webhookUrl.includes('?') ? '&' : '?') + 'name=' + encodeURIComponent(fileName);
    (async () => {
      try {
        if (typeof fetch !== 'function') throw new Error('This Node version has no fetch (needs 18+).');
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-FormFlow-Token': webhookToken },
          body: JSON.stringify({
            name: fileName,
            secret: webhookToken,                       // Apps Script cannot read headers
            bytes: body.length,
            data: body.toString('base64')               // base64 in a string: Drive appends it as a file
          })
        });
        const text = await res.text();
        if (!res.ok) throw new Error('Backup endpoint said HTTP ' + res.status + ': ' + text.slice(0, 200));
        let parsed = {}; try { parsed = JSON.parse(text); } catch (e) {}
        if (parsed && parsed.ok === false) throw new Error(String(parsed.error || 'The endpoint refused the file'));
        const s = readState();
        s.lastAttemptAt = new Date().toISOString();
        s.lastFile = fileName;
        s.lastOkAt = s.lastAttemptAt;
        s.lastError = null;
        s.lastBytes = body.length;
        s.uploaded = [{ file: fileName, at: s.lastOkAt, bytes: body.length }].concat(s.uploaded || []).slice(0, 50);
        writeState(s);
        done({ ok: true, file: fileName, bytes: body.length, ms: Date.now() - started, via: 'webhook' });
      } catch (err) {
        const s = readState();
        s.lastAttemptAt = new Date().toISOString();
        s.lastFile = fileName;
        s.lastError = String(err.message || err).slice(0, 400);
        writeState(s);
        done({ ok: false, error: s.lastError, ms: Date.now() - started });
      }
    })();
  }

  function upload(fileName, cb) {
    const done = typeof cb === 'function' ? cb : () => {};
    if (!remote && webhookUrl) {
      /* why() also enforces that a token is set — an unauthenticated endpoint
         that accepts any file is worse than no backup at all. */
      const webhookProblem = why();
      if (webhookProblem) return done({ ok: false, error: webhookProblem, skipped: true });
      return uploadByWebhook(fileName, done);
    }
    const problem = why();
    if (problem) return done({ ok: false, error: problem, skipped: true });

    const local = path.join(dataDir, 'backups', fileName);
    if (!fs.existsSync(local)) return done({ ok: false, error: 'That snapshot is not on disk: ' + fileName });

    let size = 0;
    try { size = fs.statSync(local).size; } catch (e) {}

    const started = Date.now();
    execFile(bin, ['copy', local, remote, '--no-traverse', '--stats-one-line', '--timeout', '60s'],
      { timeout: 120000, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        const s = readState();
        s.lastAttemptAt = new Date().toISOString();
        s.lastFile = fileName;
        if (err) {
          s.lastError = String((stderr || err.message || '').trim()).slice(0, 400) || 'rclone failed';
          writeState(s);
          return done({ ok: false, error: s.lastError, ms: Date.now() - started });
        }
        s.lastOkAt = s.lastAttemptAt;
        s.lastError = null;
        s.lastBytes = size;
        s.uploaded = [{ file: fileName, at: s.lastOkAt, bytes: size }].concat(s.uploaded || []).slice(0, 50);
        writeState(s);
        done({ ok: true, file: fileName, bytes: size, ms: Date.now() - started, output: String(stderr || '').trim().slice(0, 200) });
      });
  }

  /* Take a fresh snapshot and push it in one step — what the button and the
     nightly timer both use, so the button genuinely exercises the same path
     the timer does. */
  function backupNow(label, cb) {
    const done = typeof cb === 'function' ? cb : () => {};
    if (running) return done({ ok: false, error: 'A backup is already running.' });
    running = true;
    const name = backups.snapshot('manual', label || 'offsite');
    if (!name) { running = false; return done({ ok: false, error: 'Could not take a local snapshot first.' }); }
    upload(name, out => { running = false; done(Object.assign({ snapshot: name }, out)); });
  }

  /* ---------- verify ----------
     A backup nobody has restored is a hope. This pulls the file back down to
     a temp directory and compares it against the live database — row counts,
     not just "the download worked" — so an empty or truncated upload is
     caught while it is still fixable. */
  function verify(cb) {
    const done = typeof cb === 'function' ? cb : () => {};
    const problem = why();
    if (problem) return done({ ok: false, error: problem, skipped: true });

    const tmpDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ff-verify-'));
    execFile(bin, ['copy', remote, tmpDir, '--no-traverse', '--timeout', '60s'],
      { timeout: 120000, maxBuffer: 1024 * 1024 },
      (err, stdout, stderr) => {
        const cleanup = () => { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {} };
        if (err) {
          const msg = String((stderr || err.message || '').trim()).slice(0, 300);
          cleanup();
          return done({ ok: false, error: 'Could not download from ' + remote + ': ' + msg });
        }
        let files = [];
        try { files = fs.readdirSync(tmpDir).filter(f => f.endsWith('.json')); } catch (e) {}
        if (!files.length) { cleanup(); return done({ ok: false, error: 'The remote folder is empty — nothing has been uploaded yet.' }); }

        /* newest by mtime */
        files.sort((a, b) => fs.statSync(path.join(tmpDir, b)).mtimeMs - fs.statSync(path.join(tmpDir, a)).mtimeMs);
        const pick = files[0];
        let remoteDb;
        try { remoteDb = JSON.parse(fs.readFileSync(path.join(tmpDir, pick), 'utf8')); }
        catch (e) { cleanup(); return done({ ok: false, error: 'Downloaded ' + pick + ' but it is not valid JSON — the upload is corrupted.' }); }

        const live = opts.getDb ? (opts.getDb() || {}) : {};
        const count = db => ({
          events: (db.events || []).length,
          registrations: (db.regs || []).length,
          users: (db.users || []).length
        });
        const a = count(live), b = count(remoteDb);
        /* The remote copy is a snapshot, so it may legitimately be older than
           live. It must never be NEWER in a way that suggests a mix-up, and it
           must never be empty when live is not. */
        const problems = [];
        if (b.registrations === 0 && a.registrations > 0) problems.push('the off-site copy has 0 registrations but live has ' + a.registrations);
        if (b.users === 0 && a.users > 0) problems.push('the off-site copy has 0 accounts but live has ' + a.users);
        if (b.registrations > a.registrations) problems.push('the off-site copy has MORE registrations (' + b.registrations + ') than live (' + a.registrations + ')');
        cleanup();

        const s = readState();
        s.lastVerifyAt = new Date().toISOString();
        s.lastVerifyOk = !problems.length;
        s.lastVerifyError = problems.length ? problems.join('; ') : null;
        writeState(s);

        if (problems.length) return done({ ok: false, error: problems.join('; '), file: pick, remote: b, live: a });
        done({ ok: true, file: pick, remote: b, live: a });
      });
  }

  /* ---------- status for the console ---------- */
  function status() {
    const s = readState();
    const problem = why();
    const ageMs = s.lastOkAt ? (Date.now() - new Date(s.lastOkAt).getTime()) : null;
    const stale = !problem && (ageMs === null || ageMs > staleHours * 3600 * 1000);
    return {
      enabled, configured: !problem, problem,
      remote: remote || null,
      rclone: rcloneVersion(),
      everyMs, staleHours,
      lastAttemptAt: s.lastAttemptAt || null,
      lastOkAt: s.lastOkAt || null,
      lastError: s.lastError || null,
      lastBytes: s.lastBytes || 0,
      lastFile: s.lastFile || null,
      lastVerifyAt: s.lastVerifyAt || null,
      lastVerifyOk: s.lastVerifyOk === undefined ? null : s.lastVerifyOk,
      lastVerifyError: s.lastVerifyError || null,
      /* The one boolean the UI acts on. Silence is the enemy here: a backup
         that stopped three weeks ago looks exactly like one that is working. */
      stale,
      dueInMs: s.lastOkAt ? Math.max(0, everyMs - ageMs) : 0
    };
  }

  function start() {
    if (timer) return;
    if (!configured()) return;      // inert until someone sets it up
    timer = setInterval(() => { backupNow('nightly', () => {}); }, everyMs);
    if (timer.unref) timer.unref();
    /* Catch up on boot if the last good upload is already older than the
       interval — otherwise a machine that restarts daily never backs up. */
    const s = readState();
    const age = s.lastOkAt ? Date.now() - new Date(s.lastOkAt).getTime() : Infinity;
    if (age > everyMs) setTimeout(() => backupNow('catch-up', () => {}), 30000).unref();
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }

  return { status, backupNow, upload, verify, start, stop, newestLocal, configured, why, _stateFile: stateFile };
}

module.exports = { createOffsite };
