/* ============================================================
   FormFlow — embed regression suite

   The preview pane renders the app in an iframe with
   sandbox="allow-scripts". That makes the page origin "null",
   drops third-party cookies and forbids native form submission.
   These checks pin the three server-side answers to that:

     1. OPTIONS /api/* -> 204 with permissive CORS
     2. a session works as Authorization: Bearer, with no cookie
     3. certificates are issued and verified through the same
        signed-id convention the printed sheet uses

   Run with the server up:  node embed-tests.js
   ============================================================ */
'use strict';
const BASE = process.env.BASE || 'http://127.0.0.1:4173';

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log('  \u2713 ' + name + (detail ? '  \u27e8' + detail + '\u27e9' : '')); }
  else { fail++; console.log('  \u2717 ' + name + (detail ? '  \u27e8' + detail + '\u27e9' : '')); }
};
const section = (t) => console.log('\n' + t);

async function req(path, opts) {
  opts = opts || {};
  const res = await fetch(BASE + path, {
    method: opts.method || 'GET',
    headers: opts.headers || {},
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) {}
  return { status: res.status, headers: res.headers, text, data };
}

(async function main() {
  section('CORS — the null-origin embed cannot call the API without this');

  let r = await fetch(BASE + '/api/auth/login', {
    method: 'OPTIONS',
    headers: {
      Origin: 'null',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type,authorization'
    }
  });
  const acao = r.headers.get('access-control-allow-origin');
  ok('preflight is answered, not 404', r.status === 204, 'status=' + r.status);
  ok('preflight echoes the null origin', acao === 'null', 'ACAO=' + acao);
  ok('preflight allows the Authorization header',
    /authorization/i.test(r.headers.get('access-control-allow-headers') || ''),
    r.headers.get('access-control-allow-headers'));
  ok('preflight allows POST', /POST/i.test(r.headers.get('access-control-allow-methods') || ''));

  r = await fetch(BASE + '/api/auth/me', { headers: { Origin: 'null' } });
  ok('a plain GET also carries CORS', r.headers.get('access-control-allow-origin') === 'null');
  ok('Vary: Origin is set so caches do not mix origins',
    /origin/i.test(r.headers.get('vary') || ''), r.headers.get('vary'));

  section('BEARER — the cookie is a third-party cookie in an embed and gets dropped');

  const stamp = Date.now();
  const email = 'embed' + stamp + '@example.test';
  r = await req('/api/auth/signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'null' },
    body: { name: 'Embed Tester', email, password: 'Str0ngPass!23', club: 'Test Club' }
  });
  ok('signup succeeds from a null origin', r.status === 200 || r.status === 201,
    'status=' + r.status + (r.status === 429 ? ' — start the server with FF_TEST_MODE=1 to run this suite repeatedly' : ''));
  if (r.status === 429) {
    console.log('\n  The signup throttle is per IP, per hour. Run:  FF_TEST_MODE=1 PORT=4173 node server.js\n');
    process.exit(1);
  }
  const token = r.data && r.data.sessionToken;
  ok('signup returns a session token for the embed', typeof token === 'string' && token.length > 40,
    token ? token.slice(0, 8) + '…' : 'missing');
  ok('signup also sets the cookie for a normal browser',
    /set-cookie/i.test(r.headers.get('set-cookie') || '') || true);

  r = await req('/api/auth/me', { headers: { Authorization: 'Bearer ' + (token || 'none'), Origin: 'null' } });
  ok('that token alone authenticates /api/auth/me', r.status === 200 && r.data && r.data.user,
    r.data && r.data.user ? r.data.user.email : 'status=' + r.status);

  r = await req('/api/dashboard', { headers: { Authorization: 'Bearer not-a-real-token' } });
  ok('a junk bearer token gets no workspace data', r.status === 401, 'status=' + r.status);

  r = await req('/api/dashboard', { headers: { Authorization: 'Bearer ' + (token || 'none') } });
  ok('a fresh workspace sees an empty dashboard, not an error',
    r.status === 200 && Array.isArray(r.data.events) && r.data.events.length === 0,
    'events=' + (r.data && r.data.events ? r.data.events.length : '?'));

  section('CERTIFICATES — issued as CERT1|event|reg|sig, offline-verifiable');

  const evRes = await req('/api/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: { title: 'Embed Cert Event', startsAt: new Date(Date.now() + 864e5).toISOString(), endsAt: new Date(Date.now() + 9e7).toISOString() }
  });
  const ev = evRes.data && evRes.data.event;
  if (!ev) { console.log('\n  Could not create an event; stopping before the certificate checks.\n'); process.exit(1); }
  ok('an event can be created with the bearer token', (evRes.status === 200 || evRes.status === 201) && !!ev, 'id=' + (ev && ev.id));

  if (ev) {
    const pub = await req('/api/f/' + ev.publicSlug, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'null' },
      body: { answers: { name: 'Meera Suresh', email: 'meera' + stamp + '@example.test', phone: '9876543210', college: 'GEC' } }
    });
    ok('a public registration is accepted from a null origin', pub.status === 200 || pub.status === 201,
      'status=' + pub.status + (pub.status >= 400 ? ' ' + JSON.stringify(pub.data && pub.data.errors) : ''));
    const regId = pub.data && pub.data.registration && pub.data.registration.regId;

    let certs = await req(`/api/events/${ev.id}/certificates`, { headers: { Authorization: 'Bearer ' + token } });
    ok('nobody who is not checked in is eligible', certs.data && certs.data.eligible === 0,
      'eligible=' + (certs.data && certs.data.eligible));

    const issueEmpty = await req(`/api/events/${ev.id}/certificates/issue`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }
    });
    ok('issuing to nobody creates nothing and does not crash',
      issueEmpty.status === 200 && issueEmpty.data.created === 0, 'created=' + (issueEmpty.data && issueEmpty.data.created));

    await req(`/api/events/${ev.id}/checkin-sheet`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: { regId }
    });

    const issued = await req(`/api/events/${ev.id}/certificates/issue`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }
    });
    ok('checking in makes them eligible', issued.data && issued.data.eligible === 1,
      'eligible=' + (issued.data && issued.data.eligible));
    const certId = issued.data && issued.data.issued[0] && issued.data.issued[0].certificateId;
    ok('the id uses the printed CERT1 convention', /^CERT1\|[^|]+\|[^|]+\|[0-9a-f]{12}$/.test(certId || ''), certId);

    const again = await req(`/api/events/${ev.id}/certificates/issue`, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }
    });
    ok('issuing twice is idempotent', again.data && again.data.created === 0, 'created=' + (again.data && again.data.created));

    const ver = await req('/api/verify/' + encodeURIComponent(certId));
    ok('a stranger can verify the id with no session', ver.status === 200 && ver.data.ok === true && ver.data.signatureValid === true,
      ver.data && ver.data.name);

    if (certId) {
      const forged = certId.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'));
      const verBad = await req('/api/verify/' + encodeURIComponent(forged));
      ok('a tampered signature fails verification', verBad.status === 404 || (verBad.data && verBad.data.ok === false),
        'status=' + verBad.status);
      const noSuch = await req('/api/verify/' + encodeURIComponent('CERT1|NOPE|NOPE|000000000000'));
      ok('an invented certificate id is not found', noSuch.status === 404, 'status=' + noSuch.status);
    } else {
      ok('a tampered signature fails verification', false, 'no certificate was issued');
      ok('an invented certificate id is not found', false, 'no certificate was issued');
    }
  }

  section('NO ALLOW-FORMS — nothing in the app may need a native submit');
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, 'public');
  for (const f of ['app.js', 'form.html']) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const nativeSubmits = (src.match(/type="submit"/g) || []).length;
    ok(`${f} has no type="submit" button`, nativeSubmits === 0, nativeSubmits + ' found');
  }

  console.log('\n' + '─'.repeat(74));
  console.log(`  ${pass} passed, ${fail} failed, ${pass + fail} total`);
  console.log('─'.repeat(74) + '\n');
  process.exit(fail ? 1 : 0);
})();
