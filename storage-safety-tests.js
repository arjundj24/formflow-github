'use strict';
// Disposable startup checks. Never reads or changes the app's real database.
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

function boot(dir, backend) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, FF_DATA_DIR: dir, FF_SEED_DEMO: '0', FF_STORAGE_BACKEND: backend, PORT: '0' };
    const proc = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env });
    let output = '', completed = false;
    const timer = setTimeout(() => { if (!completed) { completed = true; proc.kill(); reject(new Error('Startup timed out: ' + output)); } }, 10000);
    function finish(result) { if (completed) return; completed = true; clearTimeout(timer); resolve(result); }
    const collect = chunk => {
      output += chunk.toString();
      if (output.includes('FormFlow running on')) { proc.kill(); finish({ started: true, output }); }
    };
    proc.stdout.on('data', collect); proc.stderr.on('data', collect);
    proc.on('error', error => { if (!completed) { completed = true; clearTimeout(timer); reject(error); } });
    proc.on('exit', code => finish({ started: false, code, output }));
  });
}
(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'formflow-store-test-'));
  try {
    const empty = path.join(root, 'empty'); fs.mkdirSync(empty);
    const good = await boot(empty, 'local');
    assert(good.started, 'a new local database should start');
    console.log('PASS: empty local database starts');
    const bad = path.join(root, 'bad'); fs.mkdirSync(bad);
    const corrupted = '{ this is not valid JSON';
    fs.writeFileSync(path.join(bad, 'db.json'), corrupted);
    const refused = await boot(bad, 'local');
    assert(!refused.started && refused.code !== 0 && refused.output.includes('Refusing to start'));
    assert.strictEqual(fs.readFileSync(path.join(bad, 'db.json'), 'utf8'), corrupted);
    console.log('PASS: corrupted data is preserved and startup is refused');
    const wrongShape = path.join(root, 'wrong-shape'); fs.mkdirSync(wrongShape);
    fs.writeFileSync(path.join(wrongShape, 'db.json'), '{"events":{}}');
    const malformed = await boot(wrongShape, 'local');
    assert(!malformed.started && malformed.code !== 0 && malformed.output.includes('invalid database structure'));
    console.log('PASS: invalid database structures are rejected');
    const remote = path.join(root, 'remote'); fs.mkdirSync(remote);
    const blocked = await boot(remote, 'supabase');
    assert(!blocked.started && blocked.code !== 0 && blocked.output.includes('not implemented'));
    assert(!fs.existsSync(path.join(remote, 'db.json')));
    console.log('PASS: unimplemented Supabase mode cannot silently fall back to a local database');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
