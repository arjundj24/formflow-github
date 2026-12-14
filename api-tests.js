/* ============================================================
   Live API test suite — hits a running FormFlow server.
   Usage: node api-tests.js [baseUrl]
   ============================================================ */
const BASE = process.argv[2] || 'http://localhost:4173';

let pass = 0, fail = 0;
const rows = [];
function ok(name, cond, detail) {
  if (cond) { pass++; rows.push(['PASS', name, detail]); }
  else { fail++; rows.push(['FAIL', name, detail]); }
}
/* v3 gate: every /api/events/... route now needs a signed-in organiser.
   This suite is about the event mechanics, so it signs in as the demo
   account once and reuses the cookie for every request. */
let COOKIE = '';
async function req(path, opts = {}) {
  const headers = {};
  if (COOKIE) headers.Cookie = COOKIE;
  if (opts.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const setc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  setc.forEach(c => {
    const [pair] = c.split(';');
    if (/^ff_session=/.test(pair)) COOKIE = pair;
  });
  let data = null;
  try { data = await res.json(); } catch (e) {}
  return { status: res.status, data, res };
}
async function signIn() {
  const r = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'demo@formflow.local', password: 'formflow-demo' })
  });
  const setc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  setc.forEach(c => { const [pair] = c.split(';'); if (/^ff_session=/.test(pair)) COOKIE = pair; });
  return r.status;
}

(async () => {
  const loginStatus = await signIn();
  ok('demo organiser signs in for the event tests', loginStatus === 200, `status=${loginStatus}`);
  if (loginStatus !== 200) {
    console.log('  Cannot run: seed the demo data first (node reset.js restarts with the demo account).');
    process.exit(1);
  }

  /* ---------- baseline ---------- */
  let r = await req('/api/health');
  ok('health endpoint responds', r.status === 200 && r.data.ok, `events=${r.data && r.data.events}`);

  r = await req('/api/events/TF27');
  const ev = r.data;
  ok('organiser view includes the secret', !!ev.secret, 'server-side only');

  r = await req('/api/public/events/TF27');
  ok('public view never includes the secret',
    !JSON.stringify(r.data).includes(ev.secret));
  ok('public view exposes seat count', typeof r.data.seatsLeft === 'number',
    `seatsLeft=${r.data.seatsLeft}`);

  /* ---------- registration ---------- */
  const uniq = Date.now();
  const person = {
    name: 'Test Runner ' + uniq,
    email: `runner${uniq}@example.com`,
    phone: '9' + String(uniq).slice(-9),
    college: 'Test College',
    track: 'Hackathon'
  };

  r = await req('/api/events/TF27/register', { method: 'POST', body: { answers: person } });
  ok('valid registration accepted', r.status === 201 && r.data.registration && r.data.registration.regId,
    r.data && r.data.registration && r.data.registration.regId);
  if (r.status !== 201) {
    console.log('\n  Stopping: registration failed —', JSON.stringify(r.data).slice(0, 200));
    console.log('  This suite is written against the demo event TF27. Seed it with: node seed-demo.js (server stopped)\n');
    process.exit(1);
  }
  const reg = r.data.registration;
  ok('registration carries a signed ticket', /^FF1\|TF27\|/.test(reg.ticket || ''));
  ok('event secret is not in the registration payload',
    !JSON.stringify(reg).includes(ev.secret));

  /* ---------- duplicate ---------- */
  r = await req('/api/events/TF27/register', { method: 'POST', body: { answers: person } });
  ok('exact duplicate rejected with 409', r.status === 409 && r.data.code === 'duplicate',
    `status=${r.status} code=${r.data && r.data.code}`);

  r = await req('/api/events/TF27/register', {
    method: 'POST',
    body: { answers: Object.assign({}, person, {
      email: `different${uniq}@example.com`,
      phone: '91' + person.phone.slice(-10)
    }) }
  });
  ok('same phone in +91 format still detected as duplicate',
    r.status === 409 && r.data.on === 'phone', `on=${r.data && r.data.on}`);

  /* ---------- validation ---------- */
  r = await req('/api/events/TF27/register', {
    method: 'POST', body: { answers: { name: '', email: 'nope', phone: '1', college: '', track: 'X' } }
  });
  ok('invalid submission rejected 422 with per-field errors',
    r.status === 422 && r.data.code === 'validation' && Object.keys(r.data.errors || {}).length >= 3,
    JSON.stringify(r.data && r.data.errors).slice(0, 70));

  r = await req('/api/events/TF27/register', {
    method: 'POST', body: { answers: Object.assign({}, person, { name: 'A'.repeat(400),
      email: `long${uniq}@e.com`, phone: '9' + String(uniq + 1).slice(-9) }) }
  });
  ok('oversized field rejected, not silently truncated',
    r.status === 422 && /Too long/.test(JSON.stringify(r.data.errors)),
    JSON.stringify(r.data && r.data.errors).slice(0, 50));

  /* ---------- malformed input ---------- */
  const raw = await fetch(BASE + '/api/events/TF27/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: COOKIE }, body: '{not json'
  });
  ok('malformed JSON rejected 400', raw.status === 400, `status=${raw.status}`);

  /* The body ceiling is now configuration (FF_MAX_BODY_BYTES, default 2 MB),
     so the test reads what this server actually allows instead of hard-coding
     the old 200 KB. The rule being pinned is: too big is REFUSED cleanly, never
     half-accepted and never silently truncated. */
  const lim = await req('/api/limits');
  const cap = (lim.data && lim.data.maxBodyBytes) || 2000000;
  const huge = await fetch(BASE + '/api/events/TF27/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: COOKIE },
    body: JSON.stringify({ answers: { name: 'x'.repeat(cap + 50000) } })
  }).catch(e => ({ status: 'connection-destroyed' }));
  ok('oversized request body refused', huge.status === 413 || huge.status === 'connection-destroyed',
    `status=${huge.status} cap=${cap}`);
  /* and the ceiling is not so tight that a legitimately long answer is lost */
  const longButLegal = await fetch(BASE + '/api/events/TF27/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: COOKIE },
    body: JSON.stringify({ answers: { name: 'x'.repeat(5000) } })
  }).then(r => r.status).catch(() => 'error');
  ok('a long-but-legal answer is not refused for size', longButLegal !== 413, `status=${longButLegal}`);

  /* ---------- ticket forgery ---------- */
  r = await req('/api/events/TF27/checkin', {
    method: 'POST', body: { ticket: `FF1|TF27|${reg.regId}|0000000000000000` }
  });
  ok('forged signature rejected', r.status === 400 && r.data.code === 'bad-signature',
    `code=${r.data && r.data.code}`);

  r = await req('/api/events/TF27/checkin', {
    method: 'POST', body: { ticket: `FF1|OTHER|${reg.regId}|${reg.ticket.split('|')[3]}` }
  });
  ok('ticket replayed against another event id rejected',
    r.status === 400 && r.data.code === 'wrong-event', `code=${r.data && r.data.code}`);

  for (const junk of ['', 'https://evil.example', 'FF1|TF27', 'null', '{}']) {
    r = await req('/api/events/TF27/checkin', { method: 'POST', body: { ticket: junk } });
    ok(`junk ticket "${junk || '(empty)'}" rejected cleanly`,
      r.status === 400 && !!r.data.code, `code=${r.data && r.data.code}`);
  }

  /* ---------- check-in lifecycle ---------- */
  r = await req('/api/events/TF27/checkin', { method: 'POST', body: { ticket: reg.ticket } });
  ok('valid ticket checks in', r.status === 200 && r.data.ok && r.data.reg.checkedInAt,
    r.data && r.data.reg && r.data.reg.checkedInAt);

  r = await req('/api/events/TF27/checkin', { method: 'POST', body: { ticket: reg.ticket } });
  ok('second scan blocked as duplicate',
    r.status === 409 && r.data.code === 'duplicate-scan', `code=${r.data && r.data.code}`);

  /* ---------- concurrent check-in on one ticket ---------- */
  const uniq2 = uniq + 7;
  const p2 = {
    name: 'Concurrent ' + uniq2, email: `cc${uniq2}@example.com`,
    phone: '8' + String(uniq2).slice(-9), college: 'Test', track: 'Web workshop'
  };
  const reg2 = (await req('/api/events/TF27/register', { method: 'POST', body: { answers: p2 } }))
    .data.registration;
  const scans = await Promise.all([
    req('/api/events/TF27/checkin', { method: 'POST', body: { ticket: reg2.ticket } }),
    req('/api/events/TF27/checkin', { method: 'POST', body: { ticket: reg2.ticket } }),
    req('/api/events/TF27/checkin', { method: 'POST', body: { ticket: reg2.ticket } })
  ]);
  const successes = scans.filter(s => s.status === 200).length;
  ok('3 concurrent scans of one ticket → exactly 1 success', successes === 1, `successes=${successes}`);

  /* ---------- concurrent registration race ---------- */
  const burst = [];
  for (let i = 0; i < 25; i++) {
    burst.push(req('/api/events/TF27/register', {
      method: 'POST',
      body: { answers: {
        name: `Burst ${uniq}-${i}`, email: `burst${uniq}-${i}@example.com`,
        phone: '7' + String(uniq + i).slice(-9), college: 'Test', track: 'Design sprint'
      } }
    }));
  }
  const burstRes = await Promise.all(burst);
  const created = burstRes.filter(b => b.status === 201).length;
  const dupes = burstRes.filter(b => b.status === 409).length;
  ok('25 concurrent registrations all resolve definitively',
    created + dupes === 25, `created=${created} rejected=${dupes}`);
  ok('no server errors under concurrent load',
    burstRes.every(b => b.status < 500), `max=${Math.max(...burstRes.map(b => b.status))}`);

  /* ---------- CSV ---------- */
  const csvRes = await fetch(BASE + '/api/events/TF27/export.csv', { headers: { Cookie: COOKIE } });
  // NB: Response.text() strips the BOM during UTF-8 decode, so inspect raw bytes.
  const csvBytes = new Uint8Array(await csvRes.clone().arrayBuffer());
  const csv = await csvRes.text();
  ok('CSV exports with a UTF-8 BOM for Excel',
    csvBytes[0] === 0xEF && csvBytes[1] === 0xBB && csvBytes[2] === 0xBF,
    `bytes=${[...csvBytes.slice(0,3)].map(b => b.toString(16)).join(' ')}`);
  // v3 exports the sheet itself: system columns plus one per form question.
  ok('CSV has a header row from the sheet columns',
    /Registration ID/.test(csv) && /Status/.test(csv), csv.split('\r\n')[0].slice(0, 70));
  ok('CSV has no live formulas',
    csv.split('\r\n').every(l => !/(^|,)=/.test(l)), 'no leading =');
  ok('CSV contains the registration we created', csv.includes(reg.regId));

  /* ---------- certificates ---------- */
  // Self-sufficient: check someone in so this section never depends on
  // whether an earlier run already certified everybody.
  {
    const pool = (await req('/api/events/TF27/registrations')).data.registrations
      .filter(x => !x.checkedInAt && x.status === 'confirmed');
    if (pool.length) await req(`/api/events/TF27/registrations/${pool[0].regId}/checkin`, { method: 'POST' });
  }
  r = await req('/api/events/TF27/certificates/issue', { method: 'POST' });
  ok('certificates issue only to checked-in people',
    r.status === 200 && r.data.issued && r.data.issued.length > 0 &&
    r.data.issued.every(x => x.checkedInAt), `issued=${r.data && r.data.issued.length}`);

  const notCheckedIn = (await req('/api/events/TF27/registrations')).data.registrations
    .find(x => !x.checkedInAt && x.status === 'confirmed');
  if (notCheckedIn) {
    ok('no-show was not given a certificate', !notCheckedIn.certificateId, notCheckedIn.regId);
  } else {
    ok('no-show check skipped (none available)', true, 'all confirmed are inside');
  }

  const certId = r.data.issued[0].certificateId;
  r = await req('/api/verify/' + certId);
  ok('certificate verification endpoint works',
    r.status === 200 && r.data.ok && r.data.name, `cert=${certId}`);

  r = await req('/api/verify/CERT-FAKE-000000');
  ok('fake certificate id rejected by verifier', r.status === 404, `status=${r.status}`);

  /* ---------- cancel + promotion ---------- */
  const regsNow = (await req('/api/events/TF27/registrations')).data;
  const victim = regsNow.registrations.find(x => x.status === 'confirmed' && !x.certificateId);
  if (victim) {
    r = await req(`/api/events/TF27/registrations/${victim.regId}/cancel`, { method: 'POST' });
    ok('cancel succeeds', r.status === 200 && r.data.cancelled.status === 'cancelled');
    const twice = await Promise.all([
      req(`/api/events/TF27/registrations/${victim.regId}/cancel`, { method: 'POST' }),
      req(`/api/events/TF27/registrations/${victim.regId}/cancel`, { method: 'POST' })
    ]);
    ok('double-cancel is idempotent, no crash',
      twice.every(t => t.status === 200 || t.status === 404),
      twice.map(t => t.status).join('/'));
  }

  /* ---------- import (coordinator-only model) ---------- */
  {
    // CSV is not JSON: req() would return data=null. Use the session cookie directly.
    const sample = await (await fetch(BASE + '/api/events/TF27/sample-export.csv', { headers: { Cookie: COOKIE } })).text();
    ok('sample Google Forms export is served', sample.includes('Full Name') && sample.length > 400);

    const pv = await req('/api/events/TF27/import/preview', { method: 'POST', body: { csv: sample } });
    ok('preview parses the export without writing',
      pv.status === 200 && pv.data.total === 14, `rows=${pv.data && pv.data.total}`);
    ok('preview auto-maps all six Google Forms headers',
      pv.data.mapping.name === 'Full Name' && pv.data.mapping.phone === 'Phone Number',
      JSON.stringify(pv.data.mapping));
    ok('preview reports both duplicate groups',
      pv.data.duplicates.length === 2,
      pv.data.duplicates.map(d => d.on).join('+'));
    ok('preview plans capacity before writing',
      pv.data.capacityPlan && pv.data.capacityPlan.liveRows === 12,
      JSON.stringify(pv.data.capacityPlan));

    const before = (await req('/api/events/TF27/registrations')).data.registrations.length;
    const imp = await req('/api/events/TF27/import', { method: 'POST', body: { csv: sample, mode: 'append' } });
    const after = (await req('/api/events/TF27/registrations')).data.registrations.length;
    /* The property that matters: appending the SAME file twice must add
       nothing the second time. An earlier version used the live-registration
       duplicate check, which ignores rows cancelled as duplicates — so every
       append re-added the same person and the sheet grew by a duplicate each
       time. Testing one append cannot catch that; two can. */
    const again = await req('/api/events/TF27/import', { method: 'POST', body: { csv: sample, mode: 'append' } });
    ok('appending the same file twice adds nothing the second time',
      again.status === 200 && again.data.imported === 0, `imported=${again.data && again.data.imported}`);
    ok('append never resurrects someone already on the list',
      imp.status === 200 && again.data.imported === 0,
      `first=${imp.data && imp.data.imported}, second=${again.data && again.data.imported}`);

    const rep = await req('/api/events/TF27/import', { method: 'POST', body: { csv: sample, mode: 'replace' } });
    ok('replace import writes all 14 rows',
      rep.status === 200 && rep.data.imported === 14, `imported=${rep.data && rep.data.imported}`);
    ok('later duplicate is marked, not deleted',
      rep.data.counts.duplicates === 2 && rep.data.counts.total === 14,
      `dupes=${rep.data.counts.duplicates} total=${rep.data.counts.total}`);

    const regs = (await req('/api/events/TF27/registrations')).data.registrations;
    ok('imported row keeps college and track',
      regs.some(x => x.college === 'NIT Calicut' && x.track === 'Web workshop'));
    ok('imported row keeps a Malayalam name intact',
      regs.some(x => x.name === 'അനന്യ രാജൻ'));
    ok('imported row keeps embedded quotes intact',
      regs.some(x => x.name === 'Nikhil "Nick" Menon'));
    ok('imported rows are still scannable (signed ticket present)',
      regs.every(x => /^FF1\|TF27\|TF27-[A-Z0-9]{7}\|[0-9a-f]{16}$/.test(x.ticket || '')),
      regs[0] && regs[0].ticket);

    const bad = await req('/api/events/TF27/import', { method: 'POST', body: { csv: '' } });
    ok('empty import is rejected cleanly', bad.status === 400 || bad.status === 422, `status=${bad.status}`);
  }

  /* ---------- routing / static ---------- */
  const home = await fetch(BASE + '/');
  // Title casing changed with the gpt-6-sol design port ("Formflow"),
  // so assert case-insensitively against the brand, not a literal string.
  ok('organiser console serves HTML', home.status === 200 &&
    /<title>\s*formflow/i.test(await home.text()));
  const part = await fetch(BASE + '/r/TF27');
  ok('participant page route serves HTML', part.status === 200);
  const unknown = await req('/api/nope');
  ok('unknown API route returns 404 json', unknown.status === 404 && unknown.data.code === 'no-route');

  const traversal = await fetch(BASE + '/../server.js');
  ok('path traversal cannot read server.js',
    traversal.status !== 200 || !(await traversal.text()).includes('http.createServer'));

  /* ---------- report ---------- */
  const W = 74;
  console.log('\n' + '═'.repeat(W));
  console.log('  FORMFLOW — LIVE API TEST SUITE   ' + BASE);
  console.log('═'.repeat(W));
  let group = '';
  for (const [st, name, detail] of rows) {
    if (st === 'PASS') process.stdout.write('  ✓ ' + name + (detail ? `  ⟨${detail}⟩` : '') + '\n');
    else process.stdout.write('  ✗ ' + name + (detail ? `  ⟨${detail}⟩` : '') + '\n');
  }
  console.log('─'.repeat(W));
  console.log(`  ${pass} passed, ${fail} failed, ${pass + fail} total`);
  console.log('─'.repeat(W) + '\n');
  process.exit(fail ? 1 : 0);
})();
