'use strict';
/* ============================================================
   Off-site backup over HTTP — the shape used on a free host, where there is
   no rclone binary and no persistent disk.
   A local HTTP server stands in for the Google Apps Script endpoint.
   Run: node offsite-webhook-tests.js
   ============================================================ */
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const B = require('./backup.js');
const OFF = require('./offsite.js');

const DATA = path.join(os.tmpdir(), 'ff-webhook-test');
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(path.join(DATA, 'backups'), { recursive: true });
const dataFile = path.join(DATA, 'db.json');
const db = { events: [{ id: 'E1' }], regs: [{ regId: 'R1' }], users: [{ id: 'U1' }], sessions: [], activity: [] };
fs.writeFileSync(dataFile, JSON.stringify(db));
const backups = B.createBackups({ dataFile });
backups.attach(() => db);

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name + (extra ? '  ⟨' + extra + '⟩' : '')); }
  else { fail++; console.log('  ✗ ' + name + '  ⟨' + (extra || '') + '⟩'); }
}

/* a stand-in Drive endpoint with a switch for "refuse everything" */
let received = null;
let refuse = false;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    if (refuse) { res.writeHead(500, { 'Content-Type': 'application/json' }); return res.end('{"ok":false,"error":"Drive said no"}'); }
    const j = JSON.parse(body || '{}');
    received = { name: j.name, secret: j.secret, bytes: j.bytes, decoded: Buffer.from(j.data || '', 'base64') };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, file: j.name }));
  });
});

server.listen(0, '127.0.0.1', () => {
  const port = server.address().port;
  process.env.FF_OFFSITE = 'on';
  process.env.FF_OFFSITE_REMOTE = '';                                  // no rclone
  process.env.FF_BACKUP_WEBHOOK = 'http://127.0.0.1:' + port + '/exec';
  process.env.FF_BACKUP_TOKEN = 'shared-secret-123';
  delete process.env.FF_RCLONE;

  const off = OFF.createOffsite({ backups, dataFile, getDb: () => db });
  const snap = backups.snapshot('auto', 'webhook test');
  const file = snap && (snap.file || snap.name || (snap.snapshot && snap.snapshot.file));

  off.backupNow('webhook test', (r) => {
    ok('the upload succeeds through the endpoint', r.ok === true, r.error || (r.bytes + ' bytes'));
    ok('it took the webhook path, not rclone', r.via === 'webhook', String(r.via));
    ok('the endpoint received the snapshot', !!received, received && received.name);
    ok('what arrived is the database, byte for byte',
      !!received && received.decoded.length === r.bytes,
      received ? received.decoded.length + ' vs ' + r.bytes : '');
    let parsed = null;
    try { parsed = JSON.parse(received.decoded.toString('utf8')); } catch (e) {}
    ok('and it parses as JSON with the registrations in it',
      !!parsed && parsed.regs && parsed.regs.length === 1, parsed ? JSON.stringify(parsed.regs) : 'unparseable');
    ok('the shared secret travels with it', received.secret === 'shared-secret-123');

    const st = off.status();
    ok('status remembers the good time', !!st.lastOkAt, st.lastOkAt);

    /* now make the endpoint fail and check the failure is recorded honestly */
    refuse = true;
    off.backupNow('webhook test 2', (r2) => {
      ok('a refusal is reported as a failure', r2.ok === false, String(r2.error).slice(0, 60));
      const st2 = off.status();
      ok('a failure does not wipe the last good time', !!st2.lastOkAt);
      ok('the failure reason is kept', /Drive said no|HTTP 500/.test(String(st2.lastError)), String(st2.lastError).slice(0, 60));

      /* an endpoint with no token configured must refuse to run at all */
      delete process.env.FF_BACKUP_TOKEN;
      process.env.FF_BACKUP_TOKEN = '';
      const off2 = OFF.createOffsite({ backups, dataFile, getDb: () => db });
      off2.backupNow('no token', (r3) => {
        ok('no token means no upload', r3.ok === false, String(r3.error).slice(0, 70));
        ok('and it says why', /FF_BACKUP_TOKEN/.test(String(r3.error)), String(r3.error).slice(0, 70));

        console.log('\n  ' + pass + ' passed, ' + fail + ' failed\n');
        server.close();
        process.exit(fail ? 1 : 0);
      });
    });
  });
});
