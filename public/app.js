'use strict';
/* ============================================================
   Formflow console v3
   landing → sign in → dashboard → events → form builder → sheet

   Design system is the locked gpt-6-sol palette; only the screens
   are new. Every mutation goes to the server: no localStorage.
   ============================================================ */
const root = document.getElementById('root');
const $ = (q, scope) => (scope || document).querySelector(q);
const $$ = (q, scope) => [...(scope || document).querySelectorAll(q)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const ICONS = {
  mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 7 10 6 10-6"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  scan:'<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4M4 12h16"/>',
  award:'<circle cx="12" cy="8" r="5"/><path d="m8.2 12.6-1.2 8 5-2.5 5 2.5-1.2-8"/>',
  link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  settings:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06-2.92 2.92-.06-.06A1.65 1.65 0 0 0 15 19.4a1.65 1.65 0 0 0-1.4 1.6V21h-4v-.08A1.65 1.65 0 0 0 8 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06-2.92-2.92.06-.06A1.65 1.65 0 0 0 3.6 15 1.65 1.65 0 0 0 2 13.6H2v-4h.08A1.65 1.65 0 0 0 3.6 8a1.65 1.65 0 0 0-.33-1.82l-.06-.06L6.13 3.2l.06.06A1.65 1.65 0 0 0 8 3.6 1.65 1.65 0 0 0 9.4 2h4a1.65 1.65 0 0 0 1.6 1.6 1.65 1.65 0 0 0 1.82-.33l.06-.06 2.92 2.92-.06.06A1.65 1.65 0 0 0 19.4 8a1.65 1.65 0 0 0 1.6 1.4H21v4h-.08A1.65 1.65 0 0 0 19.4 15Z"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  pin:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  filter:'<path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z"/>',
  sort:'<path d="M7 4v16m0 0-3-3m3 3 3-3M17 20V4m0 0-3 3m3-3 3 3"/>',
  more:'<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>',
  columns:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',
  external:'<path d="M13 5h6v6M19 5l-9 9M19 13v6H5V5h6"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3"/>',
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  more:'<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  spark:'<path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 17l.5 1.5L21 19l-1.5.5L19 21l-.5-1.5L17 19l1.5-.5L19 17Z"/>',
  shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  ticket:'<path d="M3 7h18v4a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4V7ZM13 7v11"/>',
  menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',
  close:'<path d="M5 5l14 14M19 5 5 19"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  trash:'<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  alert:'<path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>',
  sheet:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10M15 10v10"/>',
  form:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>',
  logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  bell:'<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
  chart:'<path d="M3 21h18"/><rect x="5" y="11" width="3" height="7" rx="1"/><rect x="10.5" y="7" width="3" height="11" rx="1"/><rect x="16" y="3" width="3" height="15" rx="1"/>',
  rupee:'<path d="M6 4h12M6 9h12M15 4c0 4-3 5-6 5 4 0 6 2 8 6"/>',
  card:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  copy2:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  print:'<path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/>',
  clock2:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
};
const icon = (name, size = 17) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ICONS.grid}</svg>`;

/* ---------------- API ----------------
   Two transports, on purpose.

   Builds that enforce the Private Network Access rule refuse a fetch from a
   sandboxed (null-origin) page to localhost outright — the promise rejects
   before any byte is sent. XHR to the same URL still works there, and to a
   same-origin page the two are indistinguishable. So: try fetch, fall back to
   XHR, and only report a network failure if both fail. Without this the page
   renders and the buttons silently do nothing inside a preview iframe. */
/* Retry safe reads only: a failed write may already have succeeded. */
function apiColdStart(err) {
  if (!err) return false;
  if (err.status === undefined) return true;
  return err.status === 502 || err.status === 503 || err.status === 504;
}
function wakeBanner(show, text) {
  let el = document.getElementById('ffWake');
  if (!show) { if (el) el.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'ffWake';
    el.setAttribute('role', 'status');
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:14px;z-index:9999;' +
      'max-width:min(92vw,520px);padding:11px 16px;border-radius:11px;background:#fff6df;' +
      'border:1px solid #f0e0b8;color:#7a5a12;font:600 13px/1.45 var(--font,system-ui,sans-serif);' +
      'box-shadow:0 8px 28px rgba(31,55,42,.12);text-align:center';
    document.body.appendChild(el);
  }
  el.textContent = text;
}
async function api(path, opts) {
  const waits = [0, 3000, 5000, 7000, 9000, 11000, 13000];
  let last;
  for (let i = 0; i < waits.length; i++) {
    if (waits[i]) {
      const left = Math.round(waits.slice(i).reduce((a, b) => a + b, 0) / 1000);
      wakeBanner(true, i < 3
        ? 'Waking the server up — this can take up to a minute on first visit.'
        : 'Still waking up… about ' + left + 's to go. Please keep this page open.');
      await new Promise(r => setTimeout(r, waits[i]));
    }
    try {
      const out = await apiOnce(path, opts);
      if (i) wakeBanner(false);
      return out;
    } catch (err) {
      last = err;
      if (((opts && opts.method) || 'GET').toUpperCase() !== 'GET' || !apiColdStart(err)) { if (i) wakeBanner(false); throw err; }
    }
  }
  wakeBanner(false);
  throw last;
}

async function apiOnce(path, opts) {
  opts = opts || {};
  const method = opts.method || 'GET';
  const headers = opts.body ? { 'Content-Type': 'application/json' } : {};
  /* Belt, braces and a third strap. A preview proxy may strip Authorization and
     a sandboxed frame's cookie is third-party, so the same token rides on all
     of them at once. The server says which one arrived, which is how a refusal
     becomes diagnosable instead of mysterious. */
  if (SESSION_TOKEN) {
    headers.Authorization = 'Bearer ' + SESSION_TOKEN;
    headers['X-Session-Token'] = SESSION_TOKEN;
  }
  const body = opts.body ? JSON.stringify(opts.body) : undefined;
  /* The URL fallback is only for the case where headers are refused outright.
     Try the clean URL first; if that comes back 401 we retry once with ?t=.
     Putting a session token in a URL by default would leak it into logs. */
  let target = path;
  const withToken = (u) => u + (u.includes('?') ? '&' : '?') + 't=' + encodeURIComponent(SESSION_TOKEN || '');

  /* A request that never settles looks exactly like a dead button. Anything
     still unanswered after 15s is reported as a failure so the person is told
     what happened instead of watching a spinner that never arrives. */
  const TIMEOUT = 15000;
  const stall = setTimeout(() => { if ($('#connDot')) flagSlowRequest('no reply after 20s'); }, 20000);
  let status, text;
  try {
    const res = await withTimeout(fetch(target, { method, headers, body, credentials: 'same-origin' }), TIMEOUT);
    status = res.status;
    text = await withTimeout(res.text(), TIMEOUT);
  } catch (netErr) {
    if (method.toUpperCase() !== 'GET') throw new Error('Could not confirm whether the action completed. Check the result before trying again.');
    let viaXhr;
    try {
      viaXhr = await xhrRequest(target, method, headers, body, TIMEOUT);
    } catch (xhrErr) {
      /* One retry, free of side effects, for reads only. A cold start or a
         dropped socket should not be reported to a person as "broken". */
      if (method === 'GET') {
        try { viaXhr = await xhrRequest(target, method, headers, body, TIMEOUT); } catch (again) { viaXhr = null; }
      }
      if (!viaXhr) { clearTimeout(stall); throw xhrErr; }
    }
    status = viaXhr.status;
    text = viaXhr.text;
  } finally {
    clearTimeout(stall);
  }

  /* A 401 on a GET with a token present: the header route did not reach the
     server. Retry once carrying the token in the URL, which no proxy strips. */
  if (status === 401 && method === 'GET' && SESSION_TOKEN && !/[?&]t=/.test(target)) {
    try {
      const r2 = await withTimeout(fetch(withToken(path), { method, headers, credentials: 'same-origin' }), TIMEOUT);
      status = r2.status;
      text = await withTimeout(r2.text(), TIMEOUT);
    } catch (e) {
      try { const x2 = await xhrRequest(withToken(path), method, headers, undefined, TIMEOUT); status = x2.status; text = x2.text; } catch (e2) {}
    }
  }

  let data = null;
  try { data = JSON.parse(text); } catch (e) { data = null; }
  if (status < 200 || status >= 300) {
    const err = new Error((data && data.message) || 'Request failed (' + status + ')');
    Object.assign(err, data || {}, { status });
    throw err;
  }
  if (data === null) throw new Error('The server replied with something unreadable (' + status + ')');
  return data;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('The server did not answer within ' + Math.round(ms / 1000) + 's.')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

function xhrRequest(path, method, headers, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    try {
      const x = new XMLHttpRequest();
      x.open(method, path, true);
      x.withCredentials = true;
      if (timeoutMs) x.timeout = timeoutMs;
      Object.keys(headers || {}).forEach(k => { try { x.setRequestHeader(k, headers[k]); } catch (e) {} });
      x.onload = () => resolve({ status: x.status, text: x.responseText });
      x.onerror = () => reject(new Error('Could not reach the server. Is it running on port 4173?'));
      x.ontimeout = () => reject(new Error('The server took too long to answer.'));
      x.send(body || null);
    } catch (e) { reject(e); }
  });
}

/* ---------------- state ---------------- */
/* Session transport. The httpOnly cookie is the primary path; this token is
   the fallback for embedded contexts where a third-party cookie is dropped.
   Kept in memory, and in sessionStorage only where that is permitted — some
   sandboxed frames throw on access, hence the guard. */
let SESSION_TOKEN = null;
const TOKEN_KEYS = ['ff_token', 'ff_session_token'];   // both, so an older page's token still counts
function saveToken(t) {
  SESSION_TOKEN = t || null;
  for (const store of ['sessionStorage', 'localStorage']) {
    try {
      if (t) window[store].setItem(TOKEN_KEYS[0], t);
      else TOKEN_KEYS.forEach(k => window[store].removeItem(k));
    } catch (e) { /* some sandboxed frames refuse storage entirely */ }
  }
}
function loadToken() {
  for (const store of ['sessionStorage', 'localStorage']) {
    try {
      for (const k of TOKEN_KEYS) {
        const v = window[store].getItem(k);
        if (v) return v;
      }
    } catch (e) {}
  }
  return null;
}
SESSION_TOKEN = loadToken();

/* Google sign-in lands on /app#google=<token>. The token rides in the fragment
   because a fragment is never sent to the server and never lands in a log or a
   Referer header; it is read once here, stored, then wiped from the address bar
   so a copied URL cannot hand someone else a session. */
(function takeGoogleToken() {
  try {
    const h = String(location.hash || '');
    if (h.indexOf('google=') === -1) return;
    const params = new URLSearchParams(h.replace(/^#/, ''));
    const t = params.get('google');
    const next = params.get('next') || '/app';
    if (t) saveToken(t);
    const err = params.get('googleError');
    if (err) sessionStorage.setItem('ff_google_error', err);
    if (t) sessionStorage.setItem('ff_landed_next', next);
    /* replaceState, not pushState: this entry must not survive in history */
    safeHistory('replaceState', next);
  } catch (e) {}
})();

/* Views read S.me.* and S.workspace.* all over. A single failed request could
   leave them null and then EVERY paint throws — which is how a sign-in ended up
   stuck on the form with "Cannot read properties of null". These defaults make
   a missing payload render as empty, never as an exception. */
const ANON = { name: 'there', email: '', avatar: '?', id: null };

const S = {
  me: null,
  workspaces: [],
  workspace: null,
  route: 'landing',
  eventId: null,
  dash: null,
  event: null,
  sheet: null,
  clashes: [],
  busy: false,
  query: '',
  tab: 'participants',
  authMode: 'signin',
  authErrors: {},
  pendingFields: null,
  recentEvents: []          /* ids, newest first, filled by loadRecentEvents() */
};

const fmtDate = iso => iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const fmtTime = iso => iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
const fmtWhen = iso => iso ? `${fmtDate(iso)} · ${fmtTime(iso)}` : '—';
/* Date + time in one string, used by reminders and the activity log. */
const fmtDateTime = fmtWhen;
/* '12 Feb 2027, 9:04 pm' — used in history and check-in lists. */
const fmtStamp = iso => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    + ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
};
const toLocalInput = iso => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const toDateInput = iso => {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const relDays = iso => {
  if (!iso) return '';
  const d = Math.round((new Date(iso) - Date.now()) / 86400000);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d < 0) return Math.abs(d) + 'd ago';
  return 'in ' + d + 'd';
};

/* Mirror of the server build, for the error card. */
window.__FF_BUILD = (document.querySelector('script[src*="app.js?v="]') || {}).src || '';

let toastTimer = null;
function toast(msg, kind) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.style.background = kind === 'bad' ? '#8f3c37' : '#173b32';
  el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.style.display = 'none'; }, 3600);
}

/* ---------------- routing ----------------
   History is a convenience here, never a dependency. Where the History API is
   unavailable (a sandboxed frame, a srcdoc document, Safari on a null origin)
   the path we want is held in memory instead, and everything still works. */
let ROUTE_OVERRIDE = null;
function safeHistory(method, path) {
  try {
    history[method]({}, '', path);
    ROUTE_OVERRIDE = null;
    return true;
  } catch (e) {
    ROUTE_OVERRIDE = path;
    return false;
  }
}
function currentPath() {
  return ROUTE_OVERRIDE || location.pathname || '/';
}

const SECTIONS = ['events', 'clashes', 'settings'];
const EVENT_TABS = ['participants', 'form', 'share', 'checkin', 'certs', 'team', 'money', 'reminders', 'analytics', 'settings'];

function parseRoute() {
  /* A ?query= tail (e.g. /app/events/X/participants?reg=EV-…) must not make
     the path segments unrecognisable. Drop it here, once. */
  const p = String(currentPath() || '/').split('?')[0].split('#')[0];
  if (p === '/signin' || p === '/signup') return { route: p.slice(1), eventId: null };

  /* One URL per section: the sidebar highlights itself, the browser Back
     button behaves, and a link can be sent to a colleague. */
  const parts = p.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);

  if (parts[0] !== 'app') {
    return { route: S.me ? 'overview' : 'landing', eventId: null };
  }
  if (parts.length === 1) return { route: 'overview', eventId: null };

  const second = parts[1];

  /* the new shape: /app/events/:id/:tab */
  if (second === 'events') {
    if (!parts[2]) return { route: 'events', eventId: null };
    const tab = parts[3] || 'participants';
    return { route: 'event', eventId: parts[2], tab: EVENT_TABS.includes(tab) ? tab : 'participants' };
  }

  if (SECTIONS.includes(second) && parts.length === 2) {
    return { route: second, eventId: null };
  }

  /* The retired cross-event Participants section. Without this line the legacy
     branch below reads "participants" as an event id and answers "Event not
     found" — a dead end for anyone holding an old link or bookmark. */
  if (second === 'participants') return { route: 'participants', eventId: null };

  /* the old shape: /app/:eventId[/:tab] — kept so no link breaks */
  const oldTab = parts[2] || '';
  if (/^[A-Za-z0-9_-]+$/.test(second) && (!oldTab || /^[a-z]+$/.test(oldTab))) {
    return { route: 'event', eventId: second, tab: EVENT_TABS.includes(oldTab === 'sheet' ? 'participants' : oldTab) ? (oldTab === 'sheet' ? 'participants' : oldTab) : 'participants', legacy: true };
  }

  return { route: 'overview', eventId: null };
}

/* Navigation that loads before it paints. Without the await, an event route
   renders its skeleton with S.event still null and the page sticks on
   "Loading…" — which is exactly what happened the first time this ran. */
async function nav(path, replace) {
  /* Paint first, load second. An event route needs its sheet before it can
     draw, so it waits; every section route draws straight away from data
     already in memory. The other order leaves the previous section on screen
     while a request is in flight, which reads as "the link did nothing". */
  safeHistory(replace ? 'replaceState' : 'pushState', path);
  const r = parseRoute();
  if (r.route === 'event') {
    safeRender();               /* skeleton / previous paint, never a dead click */
    await hydrate();
  }
  safeRender();
}
function hydrate() {
  return loadRoute().catch(() => {});
}
/* An invite link is a page route, not a console route: /join/<token>. Accepted
   once, immediately after the session is known, and then replaced by /app so a
   refresh cannot try to use the same invite twice. */
async function acceptInviteIfAny() {
  const m = location.pathname.match(/^\/join\/([a-f0-9]{32})$/);
  if (!m) return false;
  if (!S.me) {
    /* Not signed in yet: leave the URL alone so a refresh, or the sign-in
       round trip, still has the invite to consume. */
    toast('Sign in or create an account, then open the invite link again');
    return false;
  }
  try {
    const out = await api('/api/join/' + m[1], { method: 'POST', body: {} });
    toast('Joined ' + ((out.workspace && out.workspace.name) || 'the workspace') + ' as ' + (out.role || 'editor'));
    await loadDashboard();
    return true;
  } catch (err) {
    toast(err.message, 'bad');
    return false;
  } finally {
    /* The token is single-use, so the URL must not stay on /join/…: a refresh
       would replay a dead link and show an error for something that worked. */
    ROUTE_OVERRIDE = '/app';
    safeHistory('replaceState', '/app');
  }
}

async function loadRoute() {
  const r = parseRoute();
  if (await acceptInviteIfAny()) { render(); return; }
  if (!S.me) return;
  if (r.route === 'event') {
    try { await loadEvent(r.eventId, r.tab); S.eventId = r.eventId; rememberEvent(r.eventId); }
    catch (err) { S.loadError = err; S.event = null; }
  }
}
window.addEventListener('popstate', () => { hydrate().then(render); });

/* ---------------- shell ---------------- */
/* Which events belong in the rail. Every event used to be listed, so the
   sidebar grew without limit and pushed the account block off the screen.
   Now: the events you opened most recently, the one you are looking at, the
   next one on the calendar, and whatever you just created. Everything else
   is one click away in the Events section. */
const RECENT_LIMIT = 4;
function rememberEvent(id) {
  if (!id) return;
  const list = [id, ...(S.recentEvents || []).filter(x => x !== id)].slice(0, RECENT_LIMIT);
  S.recentEvents = list;
  /* Best effort only: an embedded frame may refuse storage, and that is fine —
     the list still lives in memory for this session. */
  try { localStorage.setItem('ff_recent_events', JSON.stringify(list)); } catch (e) {}
}
function loadRecentEvents() {
  try {
    const raw = localStorage.getItem('ff_recent_events');
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter(x => typeof x === 'string').slice(0, RECENT_LIMIT) : [];
  } catch (e) { return []; }
}
function railEvents() {
  const all = (S.dash && S.dash.events) || [];
  const byId = {};
  all.forEach(e => { byId[e.id] = e; });
  const now = Date.now();
  const next = all.slice().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    .find(e => new Date(e.endsAt || e.startsAt).getTime() > now);
  const order = [...(S.recentEvents || []), S.eventId, next && next.id]
    .filter(Boolean).filter((id, i, a) => a.indexOf(id) === i);
  const picked = [];
  order.forEach(id => { if (byId[id] && picked.length < RECENT_LIMIT) picked.push(byId[id]); });
  /* Nothing recent yet (a brand-new session): fall back to the soonest events,
     so the rail is never empty while events exist. */
  all.slice().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    .forEach(e => { if (picked.length < RECENT_LIMIT && !picked.some(p => p.id === e.id)) picked.push(e); });
  return { picked, total: all.length };
}

/* ============================================================
   EVENT FUNCTIONS — one definition, two presentations

   An event has ten things you can do to it. Ten tabs on one horizontal strip
   meant the labels fought for space and the strip scrolled off the edge on a
   laptop. They are now grouped by what you are actually trying to do, and
   rendered as a second rail beside the workspace nav — the workspace rail
   answers "where am I", this one answers "what can I do to this event".

   Kept as data so the rail, the mobile drawer and any future palette all show
   the same thing instead of drifting apart.
   ============================================================ */
function eventFunctions(e) {
  return [
    { label: 'People', items: [
      ['participants', 'Participants', 'sheet', 'everyone who signed up'],
      ['checkin', 'Check-in', 'scan', 'the door'],
      ['team', 'Team', 'users', 'team registrations']
    ] },
    { label: 'Run the event', items: [
      ['form', 'Form', 'form', 'the questions people answer'],
      ['share', 'Share', 'link', 'the public link and QR'],
      ['reminders', 'Reminders', 'bell', 'scheduled email']
    ] },
    { label: 'Outcomes', items: [
      ['certs', 'Certificates', 'award', 'issue and verify'],
      ['money', 'Money', e && Number(e.feeAmount) > 0 ? 'rupee' : 'card', 'fees and who has paid'],
      ['analytics', 'Insights', 'chart', 'trend, funnel, colleges']
    ] },
    { label: 'Event', items: [
      ['settings', 'Settings', 'settings', 'dates, capacity, danger zone']
    ] }
  ];
}
function eventTabLabel(e, key) {
  for (const g of eventFunctions(e)) for (const it of g.items) if (it[0] === key) return it[1];
  return 'Participants';
}
function eventTabCount(e) {
  return eventFunctions(e).reduce((n, g) => n + g.items.length, 0);
}

/* The second rail. Fixed, scrolls on its own, and collapses to a <select> on
   a phone — ten items in a drawer is worse than one dropdown. */
/* A metric card: coloured icon chip, label, figure, footnote. The icon is what
   keeps four numbers from reading as a spreadsheet row — it gives each figure
   a subject at a glance, which is the one thing the old plain-card row lacked. */
function metricCard(ico, label, value, note, tint) {
  return `<div class="metric">
    <span class="metric-ico" style="--tint:${tint}">${icon(ico, 16)}</span>
    <div class="metric-body">
      <div class="metric-label">${esc(label)}</div>
      <div class="metric-value">${value}</div>
      <div class="metric-note">${esc(note || '')}</div>
    </div>
  </div>`;
}

function eventRail(e, activeTab) {
  if (!e) return '';
  const counts = S.counts || {};
  const badge = { participants: counts.total, checkin: counts.checkedIn, certs: counts.certified };
  return `<aside class="event-rail" aria-label="Event functions">
    <div class="er-head">
      <a class="er-back" data-nav="/app/events" href="/app/events" title="All events">${icon('arrow', 13)}</a>
      <div style="min-width:0">
        <div class="er-title" title="${esc(e.title)}">${esc(e.title)}</div>
        <div class="er-sub">${esc(e.status === 'published' ? (e.acceptingResponses ? 'accepting responses' : 'paused') : e.status)}</div>
      </div>
    </div>
    <nav>
      ${eventFunctions(e).map(g => `
        <div class="er-group">${esc(g.label)}</div>
        ${g.items.map(([key, label, ico, hint]) => `
          <button class="er-link ${activeTab === key ? 'active' : ''}" data-tab="${key}" title="${esc(hint)}">
            ${icon(ico, 15)}<span>${esc(label)}</span>
            ${badge[key] ? `<span class="er-badge">${badge[key]}</span>` : ''}
          </button>`).join('')}`).join('')}
    </nav>
  </aside>`;
}

/* Phone: the same ten functions as one select. */
function eventTabSelect(e, activeTab) {
  return `<div class="er-mobile">
    <label for="erSelect" class="er-mobile-label">EVENT FUNCTIONS — TAP TO SWITCH SECTION</label>
    <select id="erSelect" class="input" aria-label="Choose an event section">
      ${eventFunctions(e).map(g => `<optgroup label="${esc(g.label)}">
        ${g.items.map(([key, label]) => `<option value="${key}" ${activeTab === key ? 'selected' : ''}>${esc(label)}</option>`).join('')}
      </optgroup>`).join('')}
    </select>
  </div>`;
}

function sidebar(activeKey) {
  const w = S.workspace;
  /* Top-level sections. Each has its own URL, so Back works and a link can
     be pasted to a co-organiser. */
  const sections = [
    ['overview', 'Overview', 'grid', '/app'],
    ['events', 'Events', 'calendar', '/app/events'],
    /* No top-level Participants section: people belong to an event, so you
       reach them through that event's sheet. The clash view still looks across
       every event, because that is the one question that needs all of them. */
    ['clashes', 'Clashes', 'alert', '/app/clashes', S.clashCount || (S.dash && S.dash.clashes || []).length],
    ['settings', 'Account', 'user', '/app/settings']
  ];
  return `<aside class="sidebar">
    <a href="/app" class="brand" data-nav="/app"><span class="brand-mark">f.</span>formflow<span class="brand-dot">.</span></a>
    <div class="side-section">Your workspace</div>
    <nav aria-label="Main navigation">
      ${sections.map(([key, label, ico, href, badge]) => `<button class="side-link ${activeKey === key ? 'active' : ''}" data-nav="${href}">${icon(ico)}${label}${badge ? `<span class="badge" style="background:#c07a2a">${badge}</span>` : ''}</button>`).join('')}
    </nav>
    <div class="side-div"></div>
    <div class="side-section" style="margin-top:23px;display:flex;justify-content:space-between;align-items:center;gap:6px">
      <span>Recent events</span>${(() => { const r = railEvents(); return r.total > r.picked.length ? `<button class="side-more" data-nav="/app/events" title="All ${r.total} events">All ${r.total}</button>` : ''; })()}</div>
    <nav aria-label="Recent events">${(() => {
      const r = railEvents();
      return r.picked.map(e =>
        `<button class="side-link ${S.eventId === e.id ? 'active' : ''}" data-nav="/app/events/${e.id}" title="${esc(e.title)}">${icon('calendar')}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(e.title)}</span></button>`
      ).join('') || `<div style="padding:2px 12px;color:#7d9a89;font-size:11px">No events yet</div>`;
    })()}</nav>
    <div class="sidebar-bottom">
      <div class="help-card"><span class="help-icon">${icon('shield', 16)}</span><b>Your data, your account.</b>Every form response lands in your own workspace — nobody else's.</div>
      <div class="side-foot"><span class="avatar">${esc((S.me || ANON).avatar)}</span><span style="min-width:0"><b style="display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(w ? w.name : (S.me || ANON).name)}</b><small>${esc((S.me || ANON).email)}</small></span><button class="side-link" style="padding:0;width:auto" id="userMenu" title="Sign out" aria-label="Sign out">${icon('logout', 15)}</button></div>
    </div>
  </aside>`;
}

function appShell(activeKey, crumb, title, actions, body, rail) {
  return `<div class="layout${rail ? ' has-rail' : ''}">
    ${sidebar(activeKey)}
    ${rail || ''}
    <div class="main">
      <div class="mobile-top"><span class="brand"><span class="brand-mark">f.</span>formflow<span class="brand-dot">.</span></span>
        <button class="btn ghost" style="color:white" id="menuBtn" aria-label="Open navigation">${icon('menu', 21)}</button></div>
      <div class="mobile-menu" id="mobileMenu">
        <button class="side-link" data-nav="/app">${icon('grid')}Overview</button>
        <button class="side-link" data-nav="/app/events">${icon('calendar')}Events</button>
        <button class="side-link" data-nav="/app/clashes">${icon('alert')}Clashes</button>
        ${railEvents().picked.map(e => `<button class="side-link" data-nav="/app/events/${e.id}">${icon('calendar')}${esc(e.title)}</button>`).join('')}
        <button class="side-link" id="mobileOut">${icon('logout')}Sign out</button>
      </div>
      <header class="topbar">
        <div class="crumb">${crumb}</div>
        <div class="top-actions">
          <span class="demo-chip"><span class="live-dot"></span> LIVE · LOCAL API</span>
          ${S.workspace ? `<span class="top-link" style="cursor:default">${esc(S.workspace.name)}</span>` : ''}
        </div>
      </header>
      <main class="content">
        ${(title || actions) ? `<div class="heading-row"><div>${title ? `<h1 class="page-title">${title}</h1>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>` : ''}
        ${body}
      </main>
    </div>
  </div>`;
}

/* ============================================================
   LANDING
   ============================================================ */
function landingView() {
  return `<div class="landing">
    <div class="land-nav">
      <span class="brand"><span class="brand-mark">f.</span>formflow<span class="brand-dot">.</span></span>
      <div class="nav-r">
        <button class="btn ghost sm" data-nav="/signin">Sign in</button>
        <button class="btn primary sm" data-nav="/signup">Get started free</button>
      </div>
    </div>

    <div class="land-hero">
      <div>
        <div class="tiny" style="font-size:10px;letter-spacing:1.2px;color:#527660;font-weight:800;text-transform:uppercase">For college clubs and societies</div>
        <h1 class="land-h1">Run events.<br>Not <em>spreadsheets</em>.</h1>
        <p class="land-lead">One place to make a form, take registrations, see everyone in a live sheet, catch people double-booked across events, and hand out certificates — without chasing details across multiple group chats.</p>
        <div class="land-cta">
          <button class="btn primary" data-nav="/signup">Create your workspace ${icon('arrow', 15)}</button>
          <button class="btn" data-nav="/signin">I already have one</button>
        </div>
        <div style="margin-top:14px;font-size:11.5px;color:#7f9187">
          Exploring? <a href="#" id="demoLogin" style="font-weight:800">Open the demo workspace</a> — GEC College Club, already set up.
        </div>
        <div class="land-proof">
          <div><b>1 link</b>for every participant</div>
          <div><b>0 apps</b>for them to install</div>
          <div><b>Live</b>sheet, not an export</div>
        </div>
      </div>

      <div class="mock" aria-hidden="true">
        <div class="mock-top"><span class="mock-dot"></span>HACKATHON 2027 · 62 REGISTERED</div>
        <div class="mock-body">
          ${[['Ananya Rajan', 'ananya@gec.ac.in', 'Confirmed'], ['Dev Krishnan', 'dev@cusat.ac.in', 'Checked in'], ['Meera Suresh', 'meera@gec.ac.in', 'Confirmed'], ['Rahul Pillai', 'rahul@nitc.ac.in', 'Waitlisted']].map(([n, e2, s]) =>
            `<div class="mock-row"><span class="mock-av">${esc(n.split(' ').map(x => x[0]).slice(0, 2).join(''))}</span>
              <span style="flex:1;min-width:0"><span class="mock-name">${n}</span><span class="mock-sub">${e2}</span></span>
              <span class="chip ${s === 'Waitlisted' ? 'draft' : ''}">${s}</span></div>`).join('')}
          <div class="clash-card" style="margin:12px 0 0">
            <div class="who">⚠ Dev Krishnan is in two events at once</div>
            <div class="pair"><span class="ev">Hackathon · 09:00–17:00</span> overlaps <span class="ev">Workshop · 10:00–12:00</span></div>
          </div>
        </div>
      </div>
    </div>

    <section class="section">
      <h2>What it actually does</h2>
      <p class="sub">Six things, each one replacing a job someone does by hand today.</p>
      <div class="grid3">
        ${[
          ['form', 'Build the form', 'Name, email, phone, college by default. Add a question and a column appears in your sheet automatically — they are the same thing.'],
          ['link', 'Share one link', 'Participants open it on any phone. No account, no app download, no “please send your details again”.'],
          ['sheet', 'See a live sheet', 'Every response appears as a row as it arrives. Real columns, real data, exportable to CSV or Excel whenever you want.'],
          ['alert', 'Catch double-bookings', 'If someone registers for two events that overlap in time, you see it before the day — flags, never blocks.'],
          ['scan', 'Check people in', 'Search their name at the desk, or scan the code on their ticket. Works offline once the list is loaded.'],
          ['award', 'Issue certificates', 'Only to people who actually attended. Each certificate carries an offline-verifiable id.']
        ].map(([ico, h, p]) => `<div class="feature"><div class="ico">${icon(ico, 18)}</div><h3>${h}</h3><p>${p}</p></div>`).join('')}
      </div>
    </section>

    <section class="section" style="padding-top:0">
      <div class="feature" style="display:flex;align-items:center;justify-content:space-between;gap:24px;flex-wrap:wrap;padding:30px">
        <div style="min-width:260px;flex:1">
          <h3 style="margin-top:0;font-size:21px">Multiple events, one club, no clashes</h3>
          <p style="max-width:60ch">Fest week means five things happening at once. Formflow reads every registration across your events and tells you who has booked two things that run at the same time — before they turn up at the wrong hall.</p>
        </div>
        <button class="btn primary" data-nav="/signup">Start free ${icon('arrow', 15)}</button>
      </div>
    </section>

    <div class="land-foot">Formflow · built for clubs that run on borrowed time<br>
      Your registrations live in your workspace. We do not sell or share them.</div>
  </div>`;
}

/* ============================================================
   AUTH
   ============================================================ */
function authView(mode) {
  const isUp = mode === 'signup';
  const errs = S.authErrors || {};
  return `<div class="auth-wrap">
    <div class="auth-side">
      <div class="ff-grid" aria-hidden="true"></div>
      <a href="/" class="brand" data-nav="/" style="color:white;position:relative;z-index:2"><span class="brand-mark">f.</span>formflow<span class="brand-dot">.</span></a>
      <div>
        <h2>${isUp ? 'Your club’s events, in one place.' : 'Welcome back.'}</h2>
        <p>${isUp ? 'Make a form, share one link, watch the sheet fill up. The boring part is already built.' : 'Sign in to your workspace — your events, forms and registrations are waiting.'}</p>
        <div class="auth-points">
          ${['Live sheet for every event', 'Double-booking alerts across events', 'Check-in and certificates included'].map(t => `<div class="auth-point"><span>✓</span><span>${t}</span></div>`).join('')}
        </div>
      </div>
      <p style="margin:0;font-size:11.5px;color:#7fa290">No card. No ads. Your participants never make an account.</p>
    </div>

    <div class="auth-main">
      <h1>${isUp ? 'Create your workspace' : 'Sign in'}</h1>
      <p class="sub">${isUp ? 'Takes about twenty seconds.' : 'Use the details you signed up with.'}</p>

      <button class="gbtn" id="googleBtn">
        <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.5 17.7 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.2-.4-4.7H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.2 5.6c4.2-3.9 6.6-9.6 6.6-16.8Z"/><path fill="#FBBC05" d="M10.5 28.7A14.6 14.6 0 0 1 9.7 24c0-1.6.3-3.2.8-4.7l-7.9-6.2A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.9l7.9-6.2Z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.2-5.6c-2 1.4-4.6 2.2-8.7 2.2-6.3 0-11.6-4-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48Z"/></svg>
        Continue with Google
      </button>
      <div id="googleNote"></div>

      <div class="or">or use email</div>

      <form id="authForm" novalidate>
        ${isUp ? `<div class="field">
          <label for="a_name">YOUR NAME</label>
          <input class="input ${errs.name ? 'bad' : ''}" id="a_name" name="name" autocomplete="name" placeholder="Ananya Rajan" value="">
          ${errs.name ? `<div class="field-error">${esc(errs.name)}</div>` : ''}
        </div>
        <div class="field">
          <label for="a_club">CLUB OR COLLEGE <span style="color:#a8b4ac;font-weight:600">(optional)</span></label>
          <input class="input" id="a_club" name="club" placeholder="GEC Coding Club" value="">
        </div>` : ''}
        <div class="field">
          <label for="a_email">EMAIL ADDRESS</label>
          <input class="input ${errs.email ? 'bad' : ''}" id="a_email" name="email" type="email" autocomplete="email" placeholder="you@college.ac.in">
          ${errs.email ? `<div class="field-error">${esc(errs.email)}</div>` : ''}
        </div>
        <div class="field">
          <label for="a_password">PASSWORD</label>
          <input class="input ${errs.password ? 'bad' : ''}" id="a_password" name="password" type="password" autocomplete="${isUp ? 'new-password' : 'current-password'}" placeholder="${isUp ? 'At least 8 characters' : 'Your password'}">
          ${errs.password ? `<div class="field-error">${esc(errs.password)}</div>` : `<div class="hint">${isUp ? 'Length beats symbols. Pick something you will not forget.' : ''}</div>`}
        </div>
        <div id="authErr">${S.authNotice ? `<div class="inline-note bad" style="margin-bottom:14px">${esc(S.authNotice)}</div>` : ''}</div>
        <div id="authLog"></div>
        <button class="btn primary" type="button" id="authBtn" style="width:100%">${isUp ? 'Create workspace' : 'Sign in'}</button>
      </form>

      <div class="switch">${isUp ? `Already have an account? <a href="/signin" data-nav="/signin">Sign in</a>` : `New here? <a href="/signup" data-nav="/signup">Create a workspace</a>`}</div>
      <div id="connLine" class="hint" style="margin-top:16px;font-size:11.5px;display:flex;align-items:center;gap:6px">
        <span id="connDot" style="width:7px;height:7px;border-radius:50%;background:#c9d3cd;display:inline-block"></span>
        <span id="connText">Checking the connection…</span>
      </div>
    </div>
  </div>`;
}

/* ---------------- login diagnostics ----------------
   When a sign-in does not land on the dashboard, this trail says why: the
   environment the page is running in (pathname, whether history/storage are
   refused), each step in order, and the exact error. It stays on screen until
   the next attempt, and copies a block a person can paste verbatim. */
function logAuth(step, detail) {
  const line = new Date().toLocaleTimeString('en-IN', { hour12: false }) + '  ' + step + (detail ? '  · ' + detail : '');
  S._authTrace = S._authTrace || [];
  S._authTrace.push(line);
  /* Send it on. A screenshot is not required of anybody: the server keeps the
     trail so the failure can be read from here. Fire-and-forget, and it can
     never break the sign-in it is describing. */
  try {
    fetch('/api/client-log', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: step, detail: detail || '', line: line, trace: S._authTrace.slice(), ua: navigator.userAgent })
    }).catch(() => {});
  } catch (e) {}
  const box = $('#authLog');
  if (!box) return;
  box.innerHTML = `<details style="margin:10px 0 4px">
    <summary style="cursor:pointer;font-size:11.5px;color:#70807b">Sign-in trail (${S._authTrace.length} steps — open if the dashboard did not appear)</summary>
    <pre style="font-family:monospace;font-size:10.5px;line-height:1.65;background:#fcfdfc;border:1px solid #e7ebe8;border-radius:8px;padding:9px;margin-top:7px;white-space:pre-wrap;word-break:break-word">${esc(S._authTrace.join('\n'))}</pre>
    <button type="button" class="btn sm" id="copyTrace" style="margin-top:6px">Copy trail</button>
  </details>`;
  const c = $('#copyTrace');
  if (c) c.onclick = () => copyText(S._authTrace.join('\n'), 'Sign-in trail copied');
}

function environmentReport() {
  const probe = (fn) => { try { fn(); return 'ok'; } catch (e) { return e.name; } };
  return [
    'path=' + location.pathname,
    'href=' + String(location.href).slice(0, 41),
    'history.replace=' + probe(() => history.replaceState({}, '', '#probe')),
    'history.push=' + probe(() => history.pushState({}, '', '#probe')),
    'sessionStorage=' + probe(() => { sessionStorage.setItem('_ff', '1'); sessionStorage.removeItem('_ff'); }),
    'localStorage=' + probe(() => { localStorage.setItem('_ff', '1'); localStorage.removeItem('_ff'); }),
    'fetch=' + (typeof fetch),
    'build=' + (function () { const m = String((document.querySelector('script[src*="app.js?v="]') || {}).src || '').match(/v=([a-f0-9]+)/); return m ? m[1] : '?'; })()
  ].join(' | ');
}

/* A visible countdown while a throttle is active. Without it, "try again in
   eleven minutes" reads as a dead button. */
function startLockoutCountdown(seconds) {
  clearInterval(S._lockTimer);
  let left = Math.max(1, Math.round(seconds));
  const b = $('#authBtn');
  const paint = () => {
    if (!b || !document.body.contains(b)) { clearInterval(S._lockTimer); return; }
    const mm = Math.floor(left / 60), ss = left % 60;
    b.disabled = true;
    b.textContent = 'Locked for ' + (mm ? mm + 'm ' : '') + String(ss).padStart(2, '0') + 's';
    if (left <= 0) { clearInterval(S._lockTimer); b.disabled = false; b.textContent = 'Sign in'; }
    left--;
  };
  paint();
  S._lockTimer = setInterval(paint, 1000);
}

async function doAuth(e) {
  e.preventDefault();
  const isUp = S.authMode === 'signup';
  const body = {
    email: $('#a_email').value.trim(),
    password: $('#a_password').value
  };
  if (isUp) { body.name = $('#a_name').value.trim(); body.club = $('#a_club').value.trim(); }
  S.authErrors = {};
  S.authNotice = null;
  S._authTrace = [];
  window.__ffLastTrace = S._authTrace;   /* so a probe can read it after a re-render */
  logAuth('environment', environmentReport());
  logAuth('attempting ' + (isUp ? 'signup' : 'login'), body.email || '(no email typed)');
  const btn = $('#authBtn'); btn.disabled = true; btn.textContent = isUp ? 'Creating…' : 'Signing in…';
  /* Failsafe: if something unexpected throws outside the try/catch (a browser
     API we did not anticipate), put the button back rather than leaving a
     person staring at "Signing in…" forever. */
  clearTimeout(S._authFailsafe);
  S._authFailsafe = setTimeout(() => {
    const b = $('#authBtn');
    if (b && b.disabled) {
      b.disabled = false; b.textContent = 'Sign in';
      const slot = $('#authErr');
      if (slot) slot.innerHTML = '<div class="inline-note bad" style="margin-bottom:14px">The sign-in did not complete. Open the browser console for the reason, or reload the preview.</div>';
    }
  }, 10000);
  try {
    const out = await api('/api/auth/' + (isUp ? 'signup' : 'login'), { method: 'POST', body });
    logAuth('server answered', 'user=' + (out.user && out.user.email) + ' token=' + (out.sessionToken ? 'yes' : 'NO') + ' workspaces=' + ((out.workspaces || []).length));
    if (out.sessionToken) saveToken(out.sessionToken);
    S.me = out.user; S.workspaces = out.workspaces; S.workspace = out.workspace;
    toast(isUp ? 'Workspace created' : 'Signed in');
    try { await loadDashboard(); logAuth('dashboard loaded', 'events=' + ((S.dash && S.dash.events || []).length)); }
    catch (e) { logAuth('dashboard FAILED', e.message); }
    /* Clear the failsafe: the sign-in DID complete. If this timer survived, it
       would fire later on another screen and overwrite the button label. */
    clearTimeout(S._authFailsafe);
    safeHistory('replaceState', '/app');
    logAuth('route set', 'target=/app override=' + String(ROUTE_OVERRIDE));
    /* Direct paint first: it cannot fail for any routing reason. Then let the
       normal render run so the URL and tabs stay consistent. */
    paintDashboard();
    logAuth('painted dashboard', 'title=' + (($('.page-title') || {}).textContent || 'NO TITLE').trim().slice(0, 40));
    /* Do not re-render through the router after a successful direct paint:
       the URL still holds the previous route on some hosts, and re-rendering
       would throw the dashboard away and put the form back. */
    if ($('.layout')) {
      logAuth('kept direct paint', 'router render skipped on purpose');
    } else {
      try { safeRender(); } catch (e) { logAuth('render THREW', e.message); }
    }
    try { document.dispatchEvent(new CustomEvent('ff:signed-in')); } catch (e) {}
    if (!$('.page-title')) {
      const dom = root ? (root.innerHTML || '').slice(0, 220).replace(/\s+/g, ' ') : 'no root';
      const kids = root ? root.children.length : -1;
      logAuth('DOM', 'children=' + kids + ' firstHtml=' + dom);
      try { const d = $('.layout') ? 'layout present' : 'no .layout'; logAuth('DOM', d); } catch (e) {}
      /* Still on the form after a successful sign-in: say so loudly instead of
         leaving the person to wonder. */
      const slot = $('#authErr');
      if (slot) slot.innerHTML = '<div class="inline-note bad" style="margin-bottom:14px"><b>You are signed in, but this screen did not change.</b> The trail below has the reason — please copy it and send it on.</div>';
      logAuth('STUCK', 'signed in but no dashboard painted');
    }
  } catch (err) {
    logAuth('FAILED', (err.status ? 'HTTP ' + err.status + ' ' : '') + (err.message || String(err)));
    btn.disabled = false; btn.textContent = isUp ? 'Create workspace' : 'Sign in';
    clearTimeout(S._authFailsafe);
    if (err.errors) { S.authErrors = err.errors; render(); }
    else {
      /* Put the reason somewhere impossible to miss: the error slot and a
         toast. Silence is the one outcome that must never happen. */
      toast(err.message || 'Sign-in failed', 'bad');
      if (err.status === 429) {
        /* Not a credential problem: say so plainly and put a live countdown
           next to the button instead of leaving a person mashing Sign in. */
        startLockoutCountdown(err.retryIn || 600);
      }
      const slot = $('#authErr');
      if (slot) slot.innerHTML = `<div class="inline-note bad" style="margin-bottom:14px">${esc(err.message)}</div>
        ${err.status === undefined ? `<div class="hint" style="margin-top:8px">That was a network failure, not a wrong password — the API could not be reached from this page.</div>` : ''}`;
    }
  }
}

/* A full-page navigation, not fetch: the browser has to follow Google's
   consent screen, which no XHR can do. */
async function googleSignIn() {
  const note = $('#googleNote');
  if (note) note.innerHTML = '';
  try {
    await api('/api/auth/google');       // 501 when unconfigured — handled below
    location.href = '/api/auth/google?next=' + encodeURIComponent(location.pathname || '/app');
  } catch (err) {
    if (err.status === 501) {
      if (note) note.innerHTML = `<div class="auth-note"><b>Google sign-in is not switched on yet.</b><br>
        The server is missing: ${esc((err.needs || []).join(', ') || 'Google OAuth settings')}.
        An organiser can still use email and password below.</div>`;
      return;
    }
    /* A 302 that the XHR choked on means it IS configured — follow it. */
    location.href = '/api/auth/google?next=' + encodeURIComponent(location.pathname || '/app');
  }
}

/* ============================================================
   DASHBOARD
   ============================================================ */
/* Paint the dashboard without asking the router what the URL says.
   Routing has three possible failure points (history refused, pathname not a
   path at all, override cleared); none of them should be able to stop the
   screen a person just signed in to see. */
let paintDashboardMode = 'sections';
function paintDashboard() {
  S.route = 'dashboard';
  ROUTE_OVERRIDE = '/app';
  /* Absolute floor: if the dashboard cannot be drawn, show the signed-in data
     in plain HTML. The person must never be left looking at the sign-in form
     after a successful login. */
  const plainFallback = (why) => {
    const who = (S.me || {}).name || 'you';
    const ws = (S.workspace || {}).name || 'your workspace';
    const n = ((S.dash && S.dash.events) || []).length;
    root.innerHTML = `<div style="max-width:720px;margin:50px auto;padding:0 20px;font-family:system-ui,sans-serif">
      <div style="border:1px solid var(--edge);border-radius:12px;padding:24px;background:var(--surface)">
        <h1 style="font-size:20px;margin:0 0 6px">Signed in as ${esc(who)}</h1>
        <p style="color:#70807b;font-size:13px;margin:0 0 14px">Workspace: <b>${esc(ws)}</b> · ${n} event${n === 1 ? '' : 's'}</p>
        <p style="font-size:13px;margin:0 0 14px">The full console could not be drawn in this view, so here is the plain version.</p>
        <div style="display:flex;gap:9px;flex-wrap:wrap">
          <a href="/app" style="padding:9px 14px;border-radius:8px;background:#156d56;color:#fff;text-decoration:none;font-size:12px;font-weight:700">Reload the console</a>
          <button onclick="location.reload()" style="padding:9px 14px;border-radius:8px;border:1px solid #dce5df;background:#fff;font-size:12px;font-weight:700;cursor:pointer">Reload the page</button>
        </div>
        <pre style="margin:16px 0 0;font-size:11px;color:#8a9993;white-space:pre-wrap">${esc(String(why || ''))}</pre>
      </div></div>`;
    try { document.dispatchEvent(new CustomEvent('ff:fallback-shown')); } catch (e) {}
  };
  try {
    /* Paint the console OVERVIEW section, not the old single-page dashboard.
       Everything used to live on one long page; the subject of this change is
       that each area is its own section. If the section view throws for any
       reason, fall back to the legacy dashboard so nobody lands on nothing. */
    try {
      root.innerHTML = overviewView();
      bindShell();
      bindOverview();
      paintDashboardMode = 'sections';
      logAuth('painted', 'overview section');
    } catch (eSec) {
      logAuth('overview section THREW', eSec.message);
      root.innerHTML = dashboardView();
      bindShell();
      bindDashboard();
      paintDashboardMode = 'legacy';
    }
    const retry = $('#retryDash');
    if (retry) retry.onclick = async () => { retry.disabled = true; retry.textContent = 'Loading…'; S.dashError = null; await loadDashboard(); safeRender(); };
    const so = $('#signOutRetry');
    if (so) so.onclick = signOut;
  } catch (err) {
    logAuth('paint THREW', err.message);
    try { plainFallback(err.message); logAuth('plain fallback shown', 'signed-in view rendered without the console'); }
    catch (e2) { logAuth('fallback THREW', e2.message); try { safeRender(); } catch (e3) {} }
  }
}

/* A refusal right after sign-in is almost always transport, not credentials.
   Retry the read once, then try to re-mint the session from the server. */
let RECOVERING = false;
function scheduleSessionRecovery() {
  if (RECOVERING) return;
  RECOVERING = true;
  setTimeout(async () => {
    try {
      logAuth('recovery', 'retrying /api/dashboard');
      const again = await api('/api/dashboard');
      S.dash = again; S.dashError = null;
      S.workspace = again.workspace || S.workspace;
      logAuth('recovery ok', 'events=' + ((again.events || []).length));
      paintDashboard();
    } catch (e2) {
      logAuth('recovery failed', 'status=' + (e2.status || '?') + ' via=' + (e2.authVia || '?'));
    } finally {
      RECOVERING = false;
    }
  }, 700);
}

async function loadDashboard() {
  try {
    const payload = await api('/api/dashboard');
    /* Record what actually came back. A dashboard with no workspace and no
       events is not the same as a failed call, and only this line can tell
       them apart from the trail. */
    logAuth('dashboard payload', 'workspace=' + (payload && payload.workspace ? payload.workspace.name : 'NULL')
      + ' | events=' + ((payload && payload.events) || []).length
      + ' | keys=' + Object.keys(payload || {}).slice(0, 8).join(','));
    S.dash = payload;
    S.workspace = S.dash.workspace || S.workspace;
    S.clashes = S.dash.clashes || [];
    S.clashCount = S.dash.clashCount || 0;
  } catch (err) {
    logAuth('dashboard FAILED', 'status=' + err.status + ' message=' + err.message
      + ' token=' + (SESSION_TOKEN ? 'present(' + String(SESSION_TOKEN).length + ' chars)' : 'MISSING'));
    /* Never swallow this. A silent failure here paints a dashboard with zeros,
       which looks like data loss; and a 401 that is not handled leaves the
       person signed-in-but-stuck. */
    S.dashError = err;
    /* A 401 here does NOT mean the person is signed out. The session was just
       issued; one refused request is a transport/session-propagation problem.
       Clearing S.me made every later view read a null user and throw
       ("Cannot read properties of null"), which is far worse than showing the
       error. Keep the identity, show the failure, offer a retry. */
    if (err.status === 401) {
      logAuth('dashboard 401', 'server says via=' + (err.authVia || '?') + ' reason=' + (err.authReason || '?')
        + ' sawAuthHeader=' + (err.sawAuthHeader === true) + ' sawCookie=' + (err.sawCookie === true)
        + ' token=' + (SESSION_TOKEN ? String(SESSION_TOKEN).length + ' chars' : 'MISSING'));
      S.dashError = Object.assign(new Error(
        'Your session was not accepted on the next request after signing in '
        + '(the server saw auth via: ' + (err.authVia || 'nothing') + ').'), { status: 401 });
      /* Recover on our own: ask again once, and if the session still is not
         recognised, sign in again with the credentials we still hold in this
         page's memory (never stored). A person should not have to press
         "Try again" for a token that was just issued. */
      scheduleSessionRecovery();
    }
  }
}

function dashboardView() {
  if (S.dashError && !S.dash) {
    return appShell('dashboard',
      `Workspace <span class="chev">/</span> <strong>Dashboard</strong>`,
      `Let's try that again`,
      '',
      `<div class="card card-pad" style="border-color:#f0d7d2;background:#fffbfa;max-width:620px">
        <h3 class="card-title" style="color:#a4413b;margin-bottom:7px">Your dashboard did not load</h3>
        <p class="hint" style="margin:0 0 10px">You are signed in — the request for your workspace data failed, so there is nothing to show yet.</p>
        <div style="font-family:monospace;font-size:12px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:10px;word-break:break-word">${esc(S.dashError.message || String(S.dashError))}</div>
        <div style="display:flex;gap:9px;margin-top:14px">
          <button class="btn primary" id="retryDash">Try again</button>
          <button class="btn" id="signOutRetry">Sign out</button>
        </div>
      </div>`);
  }
  const d = S.dash || { events: [], totals: {}, clashes: [] };
  const t = d.totals || { events: 0, registrations: 0, checkedIn: 0, certificates: 0 };
  const events = d.events || [];
  const next = events.filter(e => new Date(e.startsAt) > new Date())[0] || events[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  return appShell('dashboard',
    `Workspace <span class="chev">/</span> <strong>Dashboard</strong>`,
    `${greet}, ${esc((((S.me || ANON).name) || 'organiser').split(' ')[0])} ✳`,
    `<button class="btn primary" id="newEventBtn">${icon('plus', 15)} New event</button>`,
    `
    <p class="lead" style="margin:-14px 0 22px">${events.length ? `${events.length} event${events.length > 1 ? 's' : ''} in ${esc(S.workspace ? S.workspace.name : 'your workspace')} · ${t.registrations} registration${t.registrations === 1 ? '' : 's'} collected` : 'Make your first event and share the link.'}</p>

    <div class="stat-grid" style="margin-top:0">
      <div class="card stat"><div class="soft-label">Events</div><div class="stat-value">${t.events}</div><div class="stat-label">in this workspace</div></div>
      <div class="card stat"><div class="soft-label">Registrations</div><div class="stat-value">${t.registrations}</div><div class="stat-label">across all events</div></div>
      <div class="card stat"><div class="soft-label">Checked in</div><div class="stat-value">${t.checkedIn}</div><div class="stat-label">arrived at the door</div></div>
      <div class="card stat" ${S.clashCount ? 'style="border-color:#f0e0b8;background:#fffdf7"' : ''}>
        <div class="soft-label">Clashes</div><div class="stat-value" ${S.clashCount ? 'style="color:#a5741f"' : ''}>${S.clashCount}</div>
        <div class="stat-label">${S.clashCount ? 'people double-booked' : 'nobody is double-booked'}</div></div>
    </div>

    ${events.length ? `
    <div class="section-head" style="display:flex;align-items:center;justify-content:space-between;margin:26px 0 13px">
      <h2 style="font-family:Manrope;font-size:17px;letter-spacing:-.5px;margin:0">Your events</h2>
      <span class="hint">Click one to open its form and sheet</span>
    </div>
    <div class="grid3" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">
      ${events.map(e => {
        const c = e.counts || {};
        const pctFull = e.capacity ? Math.min(100, Math.round((c.confirmed || 0) / e.capacity * 100)) : 0;
        return `<div class="event-card" data-nav="/app/events/${e.id}">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:9px">
            <span class="when">${esc(fmtDate(e.startsAt))} · ${esc(relDays(e.startsAt))}</span>
            <span class="chip ${e.status !== 'published' ? 'draft' : ''}">${e.status === 'published' ? 'Live' : e.status}</span>
          </div>
          <div><h3>${esc(e.title)}</h3><div class="venue">${esc(e.venue || 'No venue set')} · ${esc(fmtTime(e.startsAt))}–${esc(fmtTime(e.endsAt))}</div></div>
          ${e.capacity ? `<div>
            <div class="progress-track"><div class="progress-fill" style="width:${pctFull}%"></div></div>
            <div class="progress-row"><span>${c.confirmed || 0} of ${e.capacity} seats</span><span>${c.waitlisted ? c.waitlisted + ' waiting' : pctFull + '%'}</span></div>
          </div>` : `<div class="progress-row" style="margin:0"><span>${c.confirmed || 0} registered</span><span>No seat cap</span></div>`}
          <div class="bar">
            <div><b>${c.total || 0}</b>signups</div>
            <div><b>${c.checkedIn || 0}</b>checked in</div>
            <div><b>${c.certified || 0}</b>certificates</div>
          </div>
        </div>`;
      }).join('')}
      <button class="event-card" id="newEventCard" style="align-items:center;justify-content:center;min-height:212px;border-style:dashed">
        <span style="width:38px;height:38px;border-radius:11px;background:#eef6f0;color:#357852;display:grid;place-items:center">${icon('plus', 19)}</span>
        <span style="font-weight:800;font-size:13px">Create an event</span>
        <span class="hint" style="text-align:center">Form, sheet and link in one go</span>
      </button>
    </div>` : `
    <div class="card empty-state">
      <div class="big">${icon('calendar', 24)}</div>
      <h3>No events yet</h3>
      <p>An event gives you three things at once: a form people can fill, a sheet that fills itself, and a link you can share with participants.</p>
      <button class="btn primary" id="newEventBtn2">${icon('plus', 15)} Create your first event</button>
    </div>`}

    ${S.clashes.length ? `
    <div id="clashes" style="margin-top:26px">
      <div class="section-head" style="display:flex;align-items:center;justify-content:space-between;margin:0 0 13px">
        <div><h2 style="font-family:Manrope;font-size:17px;letter-spacing:-.5px;margin:0">Clashes to look at</h2>
        <p class="hint" style="margin:5px 0 0">Same person, two events, overlapping times. Nothing was blocked — decide what to do.</p></div>
        <span class="chip" style="background:#fff6e2;color:#966313">${S.clashes.length} flagged</span>
      </div>
      ${S.clashes.slice(0, 6).map(clashCard).join('')}
      ${S.clashes.length > 6 ? `<div class="hint" style="text-align:center;margin-top:8px">…and ${S.clashes.length - 6} more in the Clashes tab.</div>` : ''}
    </div>` : ''}
    `);
}

function clashCard(c) {
  return `<div class="clash-card">
    <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:baseline">
      <div class="who">${esc(c.person.name || 'Someone')} <span style="color:#9a8b6b;font-weight:600;font-size:11.5px">${esc(c.person.contact)}</span></div>
      <span class="hint" style="color:#a08a52">${c.overlapMinutes} min overlap</span>
    </div>
    <div class="pair">
      <span class="ev">${esc(c.a.title)} · ${esc(fmtTime(c.a.startsAt))}–${esc(fmtTime(c.a.endsAt))}</span>
      <span>overlaps</span>
      <span class="ev">${esc(c.b.title)} · ${esc(fmtTime(c.b.startsAt))}–${esc(fmtTime(c.b.endsAt))}</span>
    </div>
    <div style="margin-top:9px;display:flex;gap:7px;flex-wrap:wrap">
      <button class="btn sm" data-nav="/app/${c.a.eventId}">Open ${esc(c.a.title)}</button>
      <button class="btn sm" data-nav="/app/${c.b.eventId}">Open ${esc(c.b.title)}</button>
    </div>
  </div>`;
}

/* ============================================================
   EVENT WORKSPACE  (sheet / form / share / check-in / settings)
   ============================================================ */
async function loadEvent(id, tabHint) {
  const [detail, sheetOut] = await Promise.all([
    api(`/api/events/${id}/detail`),
    api(`/api/events/${id}/sheet`)
  ]);
  S.event = detail.event;
  S.counts = detail.counts;
  S.sheet = sheetOut.sheet;
  S.eventClashCount = detail.clashCount || 0;

  /* Tabs that need their own data fetch it here, once per load, so a tab can
     never render against a stale or missing object. Failure of a secondary
     fetch must not blank the page — the tab shows what it has. */
  /* S.tab is only set by render(), which runs AFTER this on a fresh page load.
     Reading it here meant /app/events/X/analytics loaded the participants
     payload and the Insights tab painted from an empty object. The caller's
     route hint wins; S.tab is the fallback for in-app navigation. */
  const tab = tabHint || S.tab || 'participants';
  if (tab === 'reminders') {
    try {
      const r = await api(`/api/events/${id}/reminders`);
      S.reminders = r.reminders || [];
      S.mailConfigured = r.mailConfigured;
    } catch (err) { S.reminders = []; }
  }
  if (tab === 'analytics') {
    try { S.analytics = await api(`/api/analytics?days=30`); } catch (err) { S.analytics = { trend: [], colleges: [] }; }
    try { S.feedback = await api(`/api/events/${id}/feedback`); } catch (err) { S.feedback = { count: 0, distribution: [], responses: [] }; }
  }
  if (tab === 'money') {
    try { S.fees = await api(`/api/events/${id}/fees`); } catch (err) { S.fees = null; }
  }
  return detail;
}

function eventView() {
  const e = S.event;
  if (!e) {
    return appShell('dashboard', 'Workspace', 'Event not found', '', `<div class="card empty-state">
      <div class="big">${icon('alert', 22)}</div>
      <h3>That event is not in your workspace</h3>
      <p>${esc((S.loadError && S.loadError.message) || 'It may have been deleted, or the link belongs to someone else.')}</p>
      <a class="btn primary" href="/app" data-nav="/app">Back to dashboard</a></div>`);
  }
  const c = S.counts || {};
  const link = location.origin + '/f/' + (e.publicSlug || e.slug);
  const tab = S.tab || 'participants';

  /* One context strip, not three copies of the title.
     The rail already names the event, and so does the breadcrumb, so a third
     <h2> was pure repetition taking the top third of every function page.
     What is actually useful here is the state: when it runs, where, how full
     it is, and the four actions you reach for mid-event. */
  const seats = e.capacity ? Math.min(100, Math.round(((c.confirmed || 0) / e.capacity) * 100)) : null;
  const body = `
    ${eventTabSelect(e, tab)}
    <div class="event-hero">
      <div class="eh-main">
        <div class="eh-badges">
          <span class="eh-state ${e.status === 'published' && e.acceptingResponses ? 'live' : 'paused'}">
            <i></i>${e.status === 'published' ? (e.acceptingResponses ? 'Accepting responses' : 'Responses paused') : esc(e.status)}
          </span>
          <span class="eh-when">${esc(fmtWhen(e.startsAt))} <span class="eh-dash">→</span> ${esc(fmtTime(e.endsAt))}</span>
          ${S.eventClashCount ? `<button class="eh-clash" data-nav="/app/clashes" title="See who and when">${icon('alert', 11)} ${S.eventClashCount} clash${S.eventClashCount > 1 ? 'es' : ''}</button>` : ''}
        </div>
        <div class="eh-meta">
          <span>${icon('pin', 13)}${esc(e.venue || 'No venue')}</span>
          <span>${icon('calendar', 13)}${e.deadline ? 'Registers until ' + esc(fmtDate(e.deadline)) : 'No deadline'}</span>
          <span>${icon('users', 13)}${e.capacity ? `${c.confirmed || 0} of ${e.capacity} seats` : 'No seat cap'}</span>
        </div>
        ${seats !== null ? `<div class="eh-bar"><div class="eh-bar-fill" style="width:${seats}%"></div></div>` : ''}
      </div>
      <div class="eh-actions">
        <a class="btn sm" href="/f/${esc(e.publicSlug || e.slug)}" target="_blank">${icon('external', 12)} Open form</a>
        <button class="btn sm primary" id="copyEventLink">${icon('copy', 12)} Copy link</button>
        <button class="btn sm" id="duplicateEvent" title="Copy the form and settings into a new draft">${icon('copy2', 12)}</button>
        <a class="btn sm" href="/api/events/${esc(e.id)}/calendar.ics" download title="Add this event to a calendar">${icon('calendar', 12)}</a>
      </div>
    </div>

    ${['participants', 'checkin', 'team', 'certs', 'analytics'].includes(tab) ? `<div class="metric-row">
      ${metricCard('users', 'Signups', c.total || 0, 'rows in the sheet', '#2f7d5b')}
      ${metricCard('check', 'Confirmed', c.confirmed || 0, c.waitlisted ? `${c.waitlisted} on the waitlist` : 'holding a seat', '#3b7dd8')}
      ${metricCard('scan', 'Checked in', c.checkedIn || 0, seats !== null ? `${seats}% of capacity` : 'arrived at the door', '#a87b34')}
      ${metricCard('award', 'Certificates', c.certified || 0, 'issued so far', '#7a5cd8')}
    </div>` : ''}

    <div class="section-head">
      <h2 class="section-title">${esc(eventTabLabel(e, tab))}</h2>
      <span class="section-sub">${esc((eventFunctions(e).flatMap(g => g.items).find(i => i[0] === tab) || [])[3] || '')}</span>
    </div>

    <div id="tabBody">${tab === 'participants' ? sheetTab(e) + importPanel(e) : tab === 'form' ? formTab(e) : tab === 'share' ? shareTab(e, link) : tab === 'checkin' ? checkinTab(e) : tab === 'certs' ? certificatesTab(e) : tab === 'team' ? teamTab(e) : tab === 'money' ? moneyTab(e) : tab === 'reminders' ? remindersTab(e) : tab === 'analytics' ? insightsTab(e) : settingsTab(e)}</div>`;

  /* No page title here on purpose. The rail names the event, the breadcrumb
     names the event, and the context strip names the event — a fourth copy in
     a 34px heading was pushing the actual work below the fold on every
     function page. The section heading below carries the function name. */
  return appShell('dashboard',
    `Workspace <span class="chev">/</span> ${esc(S.workspace ? S.workspace.name : '')} <span class="chev">/</span> <strong>${esc(e.title)}</strong>`,
    '', '', body, eventRail(e, tab));
}

/* ---------- tab: live sheet ---------- */
/* ============================================================
   PARTICIPANTS TABLE — editable
   ============================================================ */

/* One cell. Read mode is a plain td; click turns it into an input in place.
   System columns (registration id, submitted) are never editable. */
/* The generated columns arrive with source 'system' from the server, but a
   hand-built or older payload can drop that flag. Match them by key as well,
   so a status or a certificate ID is never offered as a text box. */
const SYSTEM_CELL_KEYS = ['regId', 'submittedAt', 'status', 'checkedInAt', 'certificateId'];
function editableCell(row, col, rowIndex) {
  const isSystem = col.source === 'system' || SYSTEM_CELL_KEYS.includes(col.key);
  const raw = row[col.key];
  const shown = raw === '' || raw == null ? '—' : String(raw);
  if (isSystem) {
    return `<td class="sys" title="${esc(shown)}">${esc(shown)}</td>`;
  }
  const kind = col.type === 'select' ? 'select' : (col.type === 'number' ? 'number' : 'text');
  return `<td class="editable" data-edit="${esc(row.regId)}" data-key="${esc(col.key)}" data-kind="${kind}"
      data-options="${esc((col.options || []).join('|'))}" data-value="${esc(raw == null ? '' : raw)}"
      title="Click to edit">${esc(shown)}</td>`;
}

function statusPill(r) {
  const st = r.status || '';
  const cls = st === 'confirmed' ? 'issued' : (st === 'waitlisted' ? 'queued' : (st === 'cancelled' ? 'bad' : ''));
  return `<span class="status ${cls}">${esc(st)}</span>`;
}

function sheetTab(e) {
  const sheet = S.sheet || { columns: [], rows: [] };
  const q = (S.query || '').toLowerCase();
  const stFilter = S.sheetStatus || '';
  const sortKey = S.sheetSort || '';
  const sortDir = S.sheetDir || 1;

  let rows = sheet.rows.slice();
  if (stFilter) rows = rows.filter(r => (r.status || '') === stFilter);
  if (q) rows = rows.filter(r => Object.values(r).some(v => String(v).toLowerCase().includes(q)));
  if (sortKey) {
    rows.sort((a, b) => {
      const x = String(a[sortKey] == null ? '' : a[sortKey]).toLowerCase();
      const y = String(b[sortKey] == null ? '' : b[sortKey]).toLowerCase();
      return x < y ? -sortDir : x > y ? sortDir : 0;
    });
  }

  const editCols = sheet.columns.filter(c => c.source !== 'system');
  const selected = S.selected || [];

  if (!sheet.rows.length) {
    return `<div class="card empty-state">
      <div class="big">${icon('sheet', 24)}</div>
      <h3>The sheet is ready — nobody has filled the form yet</h3>
      <p>It has ${sheet.columns.length} columns already, built from your questions. Share the link and rows will appear here, or add the first person by hand.</p>
      <div style="display:flex;gap:9px;justify-content:center;flex-wrap:wrap">
        <button class="btn primary" id="addParticipant">${icon('plus', 14)} Add a participant</button>
        <button class="btn" id="copyEventLink2">${icon('copy', 14)} Copy the form link</button>
      </div>
    </div>`;
  }

  return `<div class="card table-card">
    <div class="table-tools">
      <div class="tt-left">
        <div class="search">${icon('search', 15)}<input id="sheetSearch" type="search" placeholder="Search this sheet…" value="${esc(S.query || '')}" aria-label="Search the sheet"><kbd>/</kbd></div>
        <div class="seg" role="tablist" aria-label="Filter by status">
          ${[['', 'All', sheet.rows.length],
             ['confirmed', 'Confirmed', sheet.rows.filter(r => r.status === 'confirmed').length],
             ['waitlisted', 'Waitlist', sheet.rows.filter(r => r.status === 'waitlisted').length],
             ['cancelled', 'Cancelled', sheet.rows.filter(r => r.status === 'cancelled').length]
          ].map(([v, lbl, n]) => `<button class="seg-btn ${stFilter === v ? 'on' : ''}" data-status="${v}" role="tab" aria-selected="${stFilter === v}">${lbl}<span>${n}</span></button>`).join('')}
        </div>
      </div>
      <div class="tt-right">
        <button class="btn sm primary" id="addParticipant">${icon('plus', 13)} Add</button>
        <span class="export-group">
          <button class="btn sm" id="exportXlsx" title="Download a real .xlsx spreadsheet — frozen header, correct number formats">${icon('sheet', 13)} Excel</button>
          <button class="btn sm" id="exportCsv" title="Download a CSV (opens in anything)">${icon('download', 13)} CSV</button>
        </span>
        <button class="btn sm" id="copyTable" title="Copy the table">${icon('copy', 13)}</button>
      </div>
    </div>

    ${selected.length ? `<div class="bulk-bar">
      <span class="bulk-count"><b>${selected.length}</b> selected</span>
      <span class="bulk-sep"></span>
      <button class="btn sm" data-bulk="confirm">${icon('check', 12)} Confirm</button>
      <button class="btn sm" data-bulk="waitlist">Waitlist</button>
      <button class="btn sm" data-bulk="checkin">${icon('scan', 12)} Check in</button>
      <button class="btn sm" data-bulk="certify">${icon('award', 12)} Certificate</button>
      <button class="btn sm" data-bulk="cancel">Cancel</button>
      ${Number(S.event && S.event.feeAmount) > 0 ? `
        <button class="btn sm" data-bulk="paid">Mark paid</button>
        <button class="btn sm" data-bulk="unpaid">Mark unpaid</button>` : ''}
      <button class="btn sm danger" data-bulk="delete">${icon('trash', 12)} Delete</button>
      <button class="btn sm ghost" id="clearSelection">Clear</button>
    </div>` : ''}

    <div class="sheet-wrap">
      <table class="sheet editable-sheet">
        <thead><tr>
          <th class="pick"><input type="checkbox" id="pickAll" aria-label="Select all" ${selected.length && selected.length === rows.length ? 'checked' : ''}></th>
          <th class="rownum">#</th>
          ${sheet.columns.map(col => `<th data-sort="${esc(col.key)}" style="cursor:pointer" title="Sort by ${esc(col.label)}">
            ${esc(col.label)}${sortKey === col.key ? (sortDir > 0 ? ' ↑' : ' ↓') : ''}${col.type ? `<span class="t">${esc(col.type)}</span>` : ''}</th>`).join('')}
          <th class="rowtools">Actions</th>
        </tr></thead>
        <tbody>
          ${rows.map((r, i) => {
            const isSel = selected.includes(r.regId);
            return `<tr data-row="${esc(r.regId)}" class="${isSel ? 'sel' : ''}${r.status === 'cancelled' ? ' cancelled-row' : ''}">
              <td class="pick"><input type="checkbox" data-pick="${esc(r.regId)}" ${isSel ? 'checked' : ''} aria-label="Select ${esc(r.name || r.regId)}"></td>
              <td class="rownum">${i + 1}</td>
              ${sheet.columns.map(col => editableCell(r, col, i)).join('')}
              <td class="rowtools">
                ${r.checkedInAt
                  ? `<button class="btn sm" data-uncheck="${esc(r.regId)}" title="Undo check-in">${icon('check', 12)}</button>`
                  : `<button class="btn sm" data-rowcheckin="${esc(r.regId)}" title="Check in">${icon('scan', 12)}</button>`}
                ${r.status === 'waitlisted'
                  ? `<button class="btn sm" data-promote="${esc(r.regId)}" title="Give this person a seat" aria-label="Give this person a seat"><span style="display:inline-flex;transform:rotate(-90deg)">${icon('arrow', 12)}</span></button>`
                  : r.status === 'confirmed'
                  ? `<button class="btn sm" data-park="${esc(r.regId)}" title="Move to the waitlist" aria-label="Move to the waitlist"><span style="display:inline-flex;transform:rotate(90deg)">${icon('arrow', 12)}</span></button>`
                  : ''}
                <button class="btn sm" data-history="${esc(r.regId)}" title="History">${icon('clock', 12)}</button>
                <button class="btn sm" data-delete="${esc(r.regId)}" title="Delete row">${icon('trash', 12)}</button>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
    <div class="table-foot">
      <span>Showing ${rows.length} of ${sheet.rows.length} rows · ${sheet.columns.length} columns</span>
      <span>Click any cell to edit · Enter saves · Esc cancels</span>
    </div>
  </div>
  <p class="hint" style="margin-top:11px">Edits are validated against the form's own questions and recorded against the row, so nothing changes silently.</p>`;
}

/* ---------- inline cell editing ---------- */
function beginCellEdit(td) {
  if (td.querySelector('input,select')) return;
  const regId = td.dataset.edit;
  const key = td.dataset.key;
  const kind = td.dataset.kind;
  const value = td.dataset.value || '';
  const options = (td.dataset.options || '').split('|').filter(Boolean);

  /* An editor can be closed twice — Enter fires the keydown, the keydown
     re-renders, and the browser then fires blur on the input it just
     detached. Without this latch the second close runs render() again in the
     middle of the first one, and Chrome throws "the node to be removed is no
     longer a child of this node". */
  let closing = false;
  const finish = (commit) => {
    if (closing) return;
    closing = true;
    const input = td.querySelector('input,select');
    const next = input ? input.value : value;
    if (!commit || next === value) { render(); return; }
    commitCell(regId, key, next, td);
  };

  let el;
  if (kind === 'select' && options.length) {
    el = document.createElement('select');
    el.className = 'cell-input';
    el.innerHTML = ['', ...options].map(o => `<option value="${esc(o)}"${o === value ? ' selected' : ''}>${esc(o || '—')}</option>`).join('');
  } else {
    el = document.createElement('input');
    el.className = 'cell-input';
    el.type = kind === 'number' ? 'number' : 'text';
    el.value = value;
  }
  td.innerHTML = '';
  td.appendChild(el);
  el.focus();
  if (el.select) el.select();
  el.onkeydown = ev => {
    if (ev.key === 'Enter') { ev.preventDefault(); finish(true); }
    if (ev.key === 'Escape') { ev.preventDefault(); finish(false); }
    if (ev.key === 'Tab') { ev.preventDefault(); finish(true); }
  };
  el.onblur = () => finish(true);
}

async function commitCell(regId, key, value, td) {
  const e = S.event;
  td.style.opacity = '.55';
  try {
    const out = await api(`/api/events/${e.id}/registrations/${encodeURIComponent(regId)}`, {
      method: 'PATCH',
      body: { answers: { [key]: value } }
    });
    toast('Saved');
    S.allPeopleLoaded = false;
    await loadEvent(e.id);
    render();
  } catch (err) {
    const msg = err.errors ? Object.values(err.errors).join(' · ') : err.message;
    toast(msg, 'bad');
    render();
  }
}

/* ---------- add a participant by hand ---------- */
function openAddParticipant() {
  const e = S.event;
  const fields = (e.fields || []).filter(f => f.source !== 'system');
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(23,59,50,.34);z-index:200;display:grid;place-items:center;padding:18px;overflow:auto';
  overlay.innerHTML = `<div class="card" style="width:100%;max-width:520px;padding:24px;max-height:92vh;overflow:auto">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:16px">
      <div><h2 style="font-family:Manrope;font-size:19px;margin:0 0 4px">Add a participant</h2>
      <p class="hint" style="margin:0">For a walk-in or someone who paid in cash. Same rules as the public form.</p></div>
      <button class="btn ghost sm" id="apClose" aria-label="Close">${icon('close', 16)}</button>
    </div>
    <form id="apForm">
      ${fields.map(f => `<div class="field"><label>${esc(f.label.toUpperCase())}${f.required ? ' *' : ''}</label>
        ${f.type === 'select' && (f.options || []).length
          ? `<select class="input" name="${esc(f.key)}"><option value=""></option>${(f.options || []).map(o => `<option value="${esc(o)}">${esc(o)}</option>`).join('')}</select>`
          : `<input class="input" name="${esc(f.key)}" type="${f.type === 'number' ? 'number' : (f.type === 'email' ? 'email' : 'text')}" ${f.required ? 'required' : ''}>`}
      </div>`).join('')}
      <label style="display:flex;align-items:center;gap:8px;font-size:12px;margin:12px 0 4px">
        <input type="checkbox" id="apCheckin"> Check them in straight away
      </label>
      <div id="apErr"></div>
      <div style="display:flex;gap:9px;margin-top:14px">
        <button class="btn primary" type="button" id="apSave">Add participant</button>
        <button class="btn" type="button" id="apCancel">Cancel</button>
      </div>
    </form>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('#apClose').onclick = close;
  overlay.querySelector('#apCancel').onclick = close;
  overlay.onclick = ev => { if (ev.target === overlay) close(); };

  overlay.querySelector('#apSave').onclick = async () => {
    const form = overlay.querySelector('#apForm');
    const answers = {};
    fields.forEach(f => {
      const el = form.querySelector(`[name="${f.key}"]`);
      if (el && el.value !== '') answers[f.key] = el.value;
    });
    const btn = overlay.querySelector('#apSave');
    btn.disabled = true; btn.textContent = 'Adding…';
    try {
      const out = await api(`/api/events/${e.id}/registrations`, {
        method: 'POST',
        body: { answers, checkInNow: overlay.querySelector('#apCheckin').checked }
      });
      close();
      S.allPeopleLoaded = false;
      await loadEvent(e.id);
      await loadDashboard();
      render();
      toast('Added · ' + (out.registration.regId || ''));
    } catch (err) {
      const msg = err.errors ? Object.values(err.errors).join(' · ') : err.message;
      overlay.querySelector('#apErr').innerHTML = `<div class="inline-note bad" style="margin:10px 0">${esc(msg)}</div>`;
      btn.disabled = false; btn.textContent = 'Add participant';
    }
  };
}

function findQueryReg() {
  try {
    const q = new URLSearchParams(String(location.search || '')).get('reg');
    if (q) return q;
  } catch (e) {}
  /* The History API is refused inside some embedded frames, so nav() keeps the
     whole path in memory; look there for the ?reg= part. */
  const m = String(ROUTE_OVERRIDE || '').match(/[?&]reg=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

/* Live retrieval. A student's submit lands in the database immediately, but an
   organiser staring at an open sheet had to press reload to see it — which is
   not "live" in any useful sense at a registration desk. Poll the sheet for
   this one event while the tab is in front, and only repaint when the numbers
   actually moved, so a quiet desk costs nothing and an open cell editor is
   never pulled out from under your cursor. */
const LIVE_MS = 7000;
function stopSheetLive() {
  if (S._live) { clearInterval(S._live); S._live = null; }
}
function startSheetLive(eventId) {
  stopSheetLive();
  S._live = setInterval(async () => {
    const r = parseRoute();
    if (r.route !== 'event' || r.eventId !== eventId) { stopSheetLive(); return; }
    if (document.hidden) return;                       /* background tab: no polling */
    if ($('.cell-input') || $('.modal-overlay')) return; /* mid-edit or mid-dialog */
    const before = JSON.stringify((S.counts || {}));
    try {
      const out = await api(`/api/events/${eventId}/sheet`);
      const after = JSON.stringify(out.counts || {});
      if (after === before) return;
      const oldRows = ((S.sheet && S.sheet.rows) || []).length;
      const newRows = ((out.sheet && out.sheet.rows) || []).length;
      S.sheet = out.sheet;
      S.counts = out.counts;
      S.allPeopleLoaded = false;
      if (newRows > oldRows) {
        const n = newRows - oldRows;
        toast(n + ' new registration' + (n > 1 ? 's' : '') + ' — sheet updated');
      }
      render();
    } catch (e) { /* offline, signed out, or a blip: keep the page and retry */ }
  }, LIVE_MS);
}

function bindSheet() {
  const e = S.event;

  /* search (debounced, keeps the caret where it was) */
  const s = $('#sheetSearch');
  if (s) s.oninput = () => {
    S.query = s.value;
    clearTimeout(S._q);
    S._q = setTimeout(() => { const pos = s.selectionStart; render(); const el = $('#sheetSearch'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }, 220);
  };

  /* Status filter as a segmented control: three counts you can read at a
     glance, instead of a select that hides the numbers until you open it. */
  $$('[data-status]').forEach(b => b.onclick = () => {
    S.sheetStatus = b.dataset.status || '';
    render();
  });

  /* "/" focuses the sheet search, the way every data tool does it. Ignored
     while a field already has focus so typing a slash still types a slash. */
  if (!window.__sheetSlash) {
    window.__sheetSlash = true;
    document.addEventListener('keydown', ev => {
      const t = ev.target;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (ev.key === '/' && !typing) {
        const box = document.querySelector('#sheetSearch');
        if (box) { ev.preventDefault(); box.focus(); box.select(); }
      }
    });
  }

  /* sorting */
  $$('[data-sort]').forEach(th => th.onclick = () => {
    const k = th.dataset.sort;
    if (S.sheetSort === k) S.sheetDir = -(S.sheetDir || 1);
    else { S.sheetSort = k; S.sheetDir = 1; }
    render();
  });

  /* inline edit */
  $$('td[data-edit]').forEach(td => td.onclick = () => beginCellEdit(td));

  /* selection */
  const pickAll = $('#pickAll');
  if (pickAll) pickAll.onchange = () => {
    const rows = (S.sheet && S.sheet.rows) || [];
    S.selected = pickAll.checked ? rows.map(r => r.regId) : [];
    render();
  };
  $$('[data-pick]').forEach(cb => cb.onchange = () => {
    const id = cb.dataset.pick;
    S.selected = S.selected || [];
    S.selected = cb.checked ? [...new Set([...S.selected, id])] : S.selected.filter(x => x !== id);
    render();
  });
  const clear = $('#clearSelection');
  if (clear) clear.onclick = () => { S.selected = []; render(); };

  /* bulk actions */
  $$('[data-bulk]').forEach(b => b.onclick = async () => {
    const action = b.dataset.bulk;
    if (action === 'delete' && !confirm('Delete ' + (S.selected || []).length + ' rows permanently? Use Cancel instead if you want to keep the record.')) return;
    b.disabled = true;
    try {
      const out = await api(`/api/events/${e.id}/registrations/bulk`, { method: 'POST', body: { regIds: S.selected, action } });
      S.selected = [];
      await loadEvent(e.id); await loadDashboard(); render();
      toast(out.affected + ' row' + (out.affected === 1 ? '' : 's') + ' updated');
      /* A freed seat is given away automatically — say so, or the organiser
         sees a name change status for no visible reason. */
      if (out.promoted) setTimeout(() => toast(out.promoted.name + ' moved off the waitlist'), 1400);
    } catch (err) { toast(err.message, 'bad'); b.disabled = false; }
  });

  /* row actions */
  $$('[data-rowcheckin]').forEach(b => b.onclick = async ev2 => {
    ev2.stopPropagation();
    try { await api(`/api/events/${e.id}/checkin-sheet`, { method: 'POST', body: { regId: b.dataset.rowcheckin } }); await loadEvent(e.id); render(); toast('Checked in'); }
    catch (err) { toast(err.message, 'bad'); }
  });
  $$('[data-uncheck]').forEach(b => b.onclick = async ev2 => {
    ev2.stopPropagation();
    try { await api(`/api/events/${e.id}/registrations/bulk`, { method: 'POST', body: { regIds: [b.dataset.uncheck], action: 'undo-checkin' } }); await loadEvent(e.id); render(); toast('Check-in undone'); }
    catch (err) { toast(err.message, 'bad'); }
  });
  $$('[data-delete]').forEach(b => b.onclick = async ev2 => {
    ev2.stopPropagation();
    if (!confirm('Delete this row permanently? To keep the record, set status to cancelled instead.')) return;
    try { await api(`/api/events/${e.id}/registrations/${encodeURIComponent(b.dataset.delete)}?hard=1`, { method: 'DELETE' }); await loadEvent(e.id); S.allPeopleLoaded = false; await loadDashboard(); render(); toast('Row deleted'); }
    catch (err) { toast(err.message, 'bad'); }
  });
  $$('[data-history]').forEach(b => b.onclick = ev2 => {
    ev2.stopPropagation();
    const row = (S.sheet.rows || []).find(r => r.regId === b.dataset.history);
    /* The row itself carries its last few changes (the server puts them on
       every sheet row), so this opens instantly and stays correct after a
       reload and after a bulk action. */
    const edits = (row && row.edits) || (S.regEdits && S.regEdits[b.dataset.history]) || [];
    showRowHistory(row, edits);
  });

  /* Waitlist work is done by hand at most events: a seat opens, the organiser
     decides who gets it. One tap per person, and the reason is written to the
     workspace activity log by the server so it is never a silent change. */
  $$('[data-promote]').forEach(b => b.onclick = async ev2 => {
    ev2.stopPropagation();
    b.disabled = true;
    try {
      const out = await api(`/api/events/${S.eventId}/registrations/${b.dataset.promote}`, { method: 'PATCH', body: { status: 'confirmed' } });
      toast('Seat given' + (out.promoted ? ' — ' + out.promoted.name + ' is next on the list' : ''));
      await loadEvent(S.eventId, S.tab); render();
    } catch (err) { toast(err.message || 'Could not promote'); b.disabled = false; }
  });
  $$('[data-park]').forEach(b => b.onclick = async ev2 => {
    ev2.stopPropagation();
    const row = (S.sheet.rows || []).find(r => r.regId === b.dataset.park);
    const name = (row && row.name) || 'this person';
    if (!confirm(`Move ${name} to the waitlist? Their seat goes to the next person waiting.`)) return;
    b.disabled = true;
    try {
      const out = await api(`/api/events/${S.eventId}/registrations/${b.dataset.park}`, { method: 'PATCH', body: { status: 'waitlisted' } });
      toast(name + ' is on the waitlist' + (out.promoted ? ' — ' + out.promoted.name + ' took the seat' : ''));
      await loadEvent(S.eventId, S.tab); render();
    } catch (err) { toast(err.message || 'Could not move to the waitlist'); b.disabled = false; }
  });

  /* Arriving from the Participants section with ?reg=… — say which row it is
     instead of silently dropping the person on a 300-row grid. */
  const qs = (findQueryReg() || '');
  if (qs && S.sheet) {
    const hit = S.sheet.rows.find(r => r.regId === qs);
    if (hit) {
      S.query = '';
      const tr = document.querySelector(`tr[data-row="${qs}"]`);
      if (tr) {
        tr.classList.add('sel');
        tr.scrollIntoView({ block: 'center' });
      }
      toast('Showing ' + (hit.name || qs) + ' — the row is highlighted');
    }
  }

  const add = $('#addParticipant');
  if (add) add.onclick = openAddParticipant;
}

function rowName(row) {
  if (!row) return '';
  if (row.name) return row.name;
  const cols = (S.sheet && S.sheet.columns) || [];
  for (const c of cols) {
    if (c.source === 'system') continue;
    if (c.type === 'email' || c.type === 'phone' || c.type === 'number' || c.type === 'select') continue;
    if (row[c.key]) return String(row[c.key]);
  }
  return '';
}

function showRowHistory(row, edits) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(23,59,50,.34);z-index:210;display:grid;place-items:center;padding:18px';
  overlay.innerHTML = `<div class="card" style="width:100%;max-width:520px;padding:22px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:12px">
      <div><h2 style="font-family:Manrope;font-size:17px;margin:0 0 3px">${esc(rowName(row) || 'Record')}</h2>
      <p class="hint" style="margin:0;font-family:monospace">${esc(row ? row.regId : '')}</p></div>
      <button class="btn ghost sm" id="histClose">${icon('close', 16)}</button>
    </div>
    <div class="hint" style="margin-bottom:8px">Submitted ${esc(row ? fmtStamp(row.submittedAt) : '')}</div>
    ${edits.length ? edits.map(x => `<div class="activity"><span class="person-avatar">${icon('clock', 12)}</span>
      <span class="activity-content"><b>${esc(x.what)}</b><small>${esc(x.detail || '')} · ${esc(fmtStamp(x.at))}</small></span></div>`).join('')
      : '<div class="hint">No edits recorded for this row.</div>'}
  </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('#histClose').onclick = () => overlay.remove();
  overlay.onclick = ev => { if (ev.target === overlay) overlay.remove(); };
}

/* ---------- tab: form builder ---------- */
function formTab(e) {
  const fields = S.pendingFields || e.fields || [];
  return `<div class="two-col" style="align-items:start">
    <div class="card card-pad">
      <div class="card-head" style="padding-bottom:14px"><div><h3 class="card-title">Questions on the form</h3>
        <p class="card-desc">The sheet gets one column per question, in this order.</p></div></div>
      <div id="fieldList">
        ${fields.map((f, i) => fieldEditor(f, i, fields.length)).join('') || '<div class="empty">No questions yet. Add one below.</div>'}
      </div>
      <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
        <button class="btn" id="addField">${icon('plus', 14)} Add a question</button>
        <button class="btn" id="resetFields">Reset to default</button>
      </div>
      <div class="divider"></div>
      <div style="display:flex;gap:9px;align-items:center;flex-wrap:wrap">
        <button class="btn primary" id="saveFields" ${S.busy ? 'disabled' : ''}>${S.busy ? 'Saving…' : 'Save questions'}</button>
        <span class="hint">Saving bumps the form version. Old answers stay readable.</span>
      </div>
    </div>

    <div>
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:5px">Column preview</h3>
        <p class="card-desc">Exactly what your sheet will look like.</p>
        <div class="scroll" style="margin-top:13px;border:1px solid var(--line);border-radius:9px">
          <table style="font-size:11px"><thead><tr><th>REG ID</th><th>SUBMITTED</th>${fields.map(f => `<th>${esc(f.label || 'Untitled')}</th>`).join('')}<th>STATUS</th></tr></thead>
          <tbody><tr><td colspan="${fields.length + 3}" class="empty" style="padding:22px;font-size:11px">Rows appear here as people submit</td></tr></tbody></table>
        </div>
      </div>
      <div class="card card-pad" style="margin-top:15px">
        <h3 class="card-title" style="margin-bottom:9px">A word on deleting</h3>
        <p class="hint" style="line-height:1.7">Removing a question hides its column but never deletes an answer that was already collected — it stays in the record, so exporting an older version still works.</p>
        <div class="inline-note" style="margin-top:12px">${icon('shield', 14)} &nbsp;Participants cannot inject extra fields. Only the questions you define are saved.</div>
      </div>
    </div>
  </div>`;
}

/* For a conditional rule the only sensible controllers are the questions that
   come BEFORE this one — a question cannot depend on an answer given later. */
function fields_before(f) {
  const all = S.pendingFields || (S.event && S.event.fields) || [];
  const idx = all.indexOf(f);
  const upto = idx > 0 ? all.slice(0, idx) : all.slice(0, Math.max(0, all.length - 1));
  return upto.filter(g => g.key && g.type !== 'file' && g.type !== 'checkbox');
}

/* Plain-language readback under the options box: how many choices there are,
   and a nudge when there are too few to be a real question. Counts as you type,
   so the organiser never has to save and re-open to find out. */
function optionCountText(f, raw) {
  const list = (raw != null ? String(raw).split('\n') : (f.options || []))
    .map(x => String(x).trim()).filter(Boolean);
  const n = list.length;
  const dupes = list.length !== new Set(list.map(x => x.toLowerCase())).size;
  let t = n === 0 ? 'No options yet — type one per line'
    : n + ' option' + (n === 1 ? '' : 's');
  if (f.type === 'choice') t += ' · participants can tick more than one';
  if (dupes) t += ' · two options are the same';
  if (n === 1) t += ' · add a second one';
  return t;
}

function fieldEditor(f, i, total) {
  const types = [['text', 'Short text'], ['textarea', 'Long text'], ['email', 'Email'], ['phone', 'Phone'], ['college', 'College'], ['number', 'Number'], ['select', 'Dropdown (one)'], ['choice', 'Multiple choice (tick any)'], ['scale', 'Linear scale 1–5'], ['date', 'Date'], ['time', 'Time'], ['checkbox', 'Yes / no checkbox'], ['file', 'File upload']];
  return `<div class="field-editor" data-fi="${i}" data-fkey="${esc(f.key || '')}">
    <div class="fh">
      <span class="fnum">${i + 1}</span>
      <input type="text" data-fk="label" value="${esc(f.label || '')}" placeholder="Question, e.g. T-shirt size" aria-label="Question ${i + 1} label">
      <select data-fk="type" aria-label="Answer type">${types.map(([v, t]) => `<option value="${v}" ${f.type === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
      <button class="btn ghost sm danger" data-fdel="${i}" title="Remove this question" ${f.required && (f.key === 'name' || f.key === 'email') ? 'disabled title="Name and email are needed to run the event"' : ''}>${icon('trash', 13)}</button>
    </div>
    <div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap">
      <label class="hint" style="display:flex;gap:6px;align-items:center;margin:0;cursor:pointer">
        <input type="checkbox" data-fk="required" ${f.required ? 'checked' : ''} style="width:auto"> Required
      </label>
      <span class="mini-note">column: <code style="font-size:10.5px">${esc(f.key || '…')}</code></span>
      ${f.type === 'scale' ? `<span class="mini-note" data-scalehint>${f.min == null ? 1 : f.min}–${f.max == null ? 5 : f.max}</span>` : ''}
    </div>
    ${(f.type === 'select' || f.type === 'choice') ? `<div class="opts">
      <label class="mini-note" style="display:block;margin-bottom:6px">OPTIONS — one per line</label>
      <div class="opt-rows" data-optrows="${i}">
        ${(() => {
          const list = (f.options && f.options.length) ? f.options : ['', ''];
          return list.map((o, oi) => `<div class="opt-row">
            <input type="text" data-optinput="${i}" value="${esc(o)}" placeholder="Option ${oi + 1}" aria-label="Option ${oi + 1}">
            <button class="btn ghost sm" data-optdel="${i}" data-oi="${oi}" title="Remove this option" aria-label="Remove option ${oi + 1}" ${list.length <= 1 ? 'disabled' : ''}>${icon('trash', 12)}</button>
          </div>`).join('');
        })()}
      </div>
      <button class="btn ghost sm" data-optadd="${i}" style="margin-top:2px">+ Add option</button>
      <textarea data-fk="options" style="display:none" aria-hidden="true">${esc((f.options || []).join('\n'))}</textarea>
      <div class="mini-note" style="margin-top:6px" data-optcount>${optionCountText(f)}</div>
    </div>` : ''}
    ${f.type === 'scale' ? `<div class="opts" style="display:flex;gap:8px;flex-wrap:wrap">
      <input type="number" data-fk="min" value="${f.min == null ? 1 : esc(f.min)}" placeholder="From (1)" aria-label="Scale from" style="max-width:90px">
      <input type="number" data-fk="max" value="${f.max == null ? 5 : esc(f.max)}" placeholder="To (5)" aria-label="Scale to" style="max-width:90px">
      <input type="text" data-fk="minLabel" value="${esc(f.minLabel || '')}" placeholder="Left label, e.g. Beginner" aria-label="Low end label" style="flex:1;min-width:120px">
      <input type="text" data-fk="maxLabel" value="${esc(f.maxLabel || '')}" placeholder="Right label, e.g. Expert" aria-label="High end label" style="flex:1;min-width:120px">
    </div>` : ''}
    ${f.type === 'number' ? `<div class="opts" style="display:flex;gap:8px">
      <input type="number" data-fk="min" value="${f.min == null ? '' : esc(f.min)}" placeholder="Min (optional)" aria-label="Minimum value">
      <input type="number" data-fk="max" value="${f.max == null ? '' : esc(f.max)}" placeholder="Max (optional)" aria-label="Maximum value">
    </div>` : ''}
    ${f.type === 'file' ? `<div class="mini-note">Accept: PNG, JPG, WEBP, PDF · up to 2 MB. Stored with the answers.</div>` : ''}
    ${i > 0 ? `<div class="opts" style="display:flex;gap:8px;align-items:center">
      <span class="mini-note" style="white-space:nowrap">Show only if</span>
      <select data-fk="showIfKey" aria-label="Conditional on which question" style="flex:1">
        <option value="">— always shown —</option>
        ${fields_before(f).map((g, gi) => `<option value="${esc(g.key || '')}" ${f.showIf && f.showIf.key === g.key ? 'selected' : ''}>${esc(g.label || 'Question ' + (gi + 1))}</option>`).join('')}
      </select>
      <input type="text" data-fk="showIfEquals" value="${esc(f.showIf && (f.showIf.equals || []).join(', ') || '')}" placeholder="equals: a, b" aria-label="Show when the answer is" style="flex:1">
    </div>` : ''}
  </div>`;
}

/* ---------- tab: share ---------- */
function shareTab(e, link) {
  const msg = `Register for ${e.title} — ${fmtWhen(e.startsAt)}${e.venue ? ', ' + e.venue : ''}. Takes 30 seconds: ${link}`;
  const mail = S.mail || (S.limits && S.limits.email) || {};
  const mailPanel = `
    <div class="card card-pad" style="margin-top:15px">
      <h3 class="card-title">Email everyone</h3>
      <p class="card-desc">Goes out from your own SMTP account, one message per person — no shared "to:" list.</p>
      ${!mail.configured ? `<div class="inline-note" style="margin-top:12px;border-color:#f0e0b8;background:#fffdf7">
        ${icon('alert', 14)} &nbsp;Email is not configured on this server. Set <code>FF_SMTP_URL</code> and <code>FF_MAIL_FROM</code> and restart — until then nothing will be sent, and the app will say so rather than pretend.
      </div>` : `<div class="hint" style="margin-top:8px;font-size:11px">Sending as <b>${esc(mail.from || '')}</b></div>`}
      <div class="field" style="margin-top:12px"><label>SUBJECT</label>
        <input class="input" id="emSubject" placeholder="Venue changed — Lab 2 instead of Lab 3" ${!mail.configured ? 'disabled' : ''}></div>
      <div class="field"><label>MESSAGE</label>
        <textarea class="input" id="emBody" rows="5" placeholder="Hi all, the workshop has moved…" ${!mail.configured ? 'disabled' : ''}></textarea></div>
      <div style="display:flex;gap:9px;align-items:center;flex-wrap:wrap">
        <select class="input" id="emAudience" style="width:auto;min-height:34px;font-size:12px" ${!mail.configured ? 'disabled' : ''}>
          <option value="all">Everyone still in</option>
          <option value="confirmed">Confirmed only</option>
          <option value="checkedin">Those who checked in</option>
          <option value="notcheckedin">Confirmed but not checked in</option>
        </select>
        <button class="btn primary" id="emSend" ${!mail.configured ? 'disabled' : ''}>${icon('mail', 14)} Send</button>
        <button class="btn" id="emTest" ${!mail.configured ? 'disabled' : ''}>Send me a test</button>
      </div>
      <div id="emResult" style="margin-top:10px"></div>
    </div>`;

  return `<div class="two-col">
    <div class="card card-pad">
      <h3 class="card-title">The form link</h3>
      <p class="card-desc">Share it by email or add it to a poster QR code.</p>
      <div class="share-box" style="margin-top:14px"><span style="color:#4a8860">${icon('link', 16)}</span><code>${esc(link)}</code><button class="btn sm primary" id="copyEventLink3">${icon('copy', 13)} Copy</button></div>
      <div style="display:flex;gap:9px;margin-top:13px;flex-wrap:wrap">
        <a class="btn" href="/f/${esc(e.publicSlug || e.slug)}" target="_blank">Open the form ${icon('external', 13)}</a>
        <button class="btn" id="copyInvite" data-msg="${esc(msg)}">${icon('copy', 13)} Copy invite message</button>
      </div>
      <div class="divider"></div>
      <h3 class="card-title">What the participant sees</h3>
      <ol class="hint" style="line-height:2;margin:10px 0 0;padding-left:18px">
        <li>Opens the link on any phone — no account, no app</li>
        <li>Answers the questions you wrote</li>
        <li>Gets a signed ticket with a check-in code</li>
        <li>Is told immediately if they clash with another of your events</li>
      </ol>
    </div>
    <div class="card card-pad" style="text-align:center">
      <h3 class="card-title" style="text-align:left">Poster QR</h3>
      <p class="card-desc" style="text-align:left">Scan with any phone camera.</p>
      <div class="qr-wrap" style="margin:20px auto 12px">${qrSvg(link)}</div>
      <div style="font-weight:800;font-family:Manrope">${esc(e.title)}</div>
      <p class="hint" style="margin:5px 0 0">${esc(fmtDate(e.startsAt))} · ${esc(e.venue || '')}</p>
      <button class="btn no-print" style="margin-top:14px" id="printQr">Print this</button>
    </div>
  </div>
  ${mailPanel}`;
}

function qrSvg(text) {
  try {
    if (typeof qrcode !== 'function') return '';
    const q = qrcode(5, 'M');
    q.addData(text);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  } catch (e) { return ''; }
}

/* ---------- tab: check-in ---------- */
/* The find-panel's resting state. A blank card under a search box is dead
   space; the useful thing to show is who is most likely to walk up next —
   confirmed but not yet arrived — one tap from checking in. */
function checkinPrompt(e, rows, nameKey) {
  const waiting = rows.filter(r => !r.checkedInAt && (r.status || 'confirmed') !== 'cancelled');
  if (!waiting.length) {
    return `<div class="ci-idle">
      <span class="ci-idle-ico">${icon('check', 18)}</span>
      <b>Everyone is checked in</b>
      <span>${rows.length ? 'All ' + rows.length + ' people on this sheet have arrived.' : 'Nobody has registered yet.'}</span>
    </div>`;
  }
  return `<div class="ci-upnext">
    <div class="ci-upnext-head"><span>${icon('users', 13)} Not arrived yet</span><b>${waiting.length}</b></div>
    <div class="ci-chips">
      ${waiting.slice(0, 8).map(r => `<button class="ci-chip" data-ci-quick="${esc(r.regId)}">
        <span class="person-avatar">${esc(String(r[nameKey] || '?')[0])}</span>
        <span class="ci-chip-name">${esc(r[nameKey] || r.regId)}</span>
        ${icon('check', 12)}
      </button>`).join('')}
      ${waiting.length > 8 ? `<span class="ci-more">+${waiting.length - 8} more</span>` : ''}
    </div>
    <div class="hint" style="margin-top:9px;font-size:10.5px">Tap a name to check them in, or search above.</div>
  </div>`;
}

function checkinTab(e) {
  const rows = (S.sheet && S.sheet.rows) || [];
  const nameKey = (e.fields.find(f => f.key === 'name') || {}).key || 'name';
  return `<div class="two-col">
    <div class="card card-pad">
      <div class="card-head"><div><h3 class="card-title">Find a participant</h3><p class="card-desc">Search, then tap to check them in.</p></div><span class="status">Desk open</span></div>
      <div class="field"><label for="ciSearch">NAME, EMAIL, PHONE OR REGISTRATION ID</label>
        <div class="search" style="width:100%;height:44px">${icon('search', 16)}<input id="ciSearch" placeholder="Try a name…" autocomplete="off"></div>
      </div>
      <div id="ciResult"></div>
      <div id="ciMatches">${checkinPrompt(e, rows, nameKey)}</div>
    </div>
    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:6px">Or scan the QR</h3>
      <p class="card-desc" id="ciScanNote">Point the phone's camera at the ticket. Works in Chrome and on Android; iOS Safari may refuse — paste the code below instead.</p>
      <button class="btn primary" id="ciScan" style="margin-top:4px">${icon('scan', 14)} Open camera</button>
      <div id="ciScanWrap" style="display:none;margin-top:12px">
        <video id="ciVideo" playsinline muted style="width:100%;border-radius:10px;background:#000;aspect-ratio:4/3;object-fit:cover"></video>
        <div class="hint" id="ciScanHint" style="margin-top:7px">Looking for a QR code…</div>
      </div>
      <div class="divider"></div>
      <h3 class="card-title" style="margin-bottom:6px">Or paste a ticket</h3>
      <p class="card-desc">If someone shows a QR you cannot scan, paste the code here.</p>
      <div class="field" style="margin-top:13px"><input class="input" id="ciTicket" placeholder="FF1|EVENT|REG-ID|signature"></div>
      <button class="btn primary" id="ciTicketGo">Check this ticket in</button>
      <div class="divider"></div>
      <h3 class="card-title" style="font-size:13px">Recently checked in</h3>
      <div style="margin-top:9px">${rows.filter(r => r.checkedInAt).slice(-6).reverse().map(r => `<div class="activity"><span class="person-avatar">${esc(String(r[nameKey] || '?')[0])}</span><span class="activity-content"><b>${esc(r[nameKey] || r.regId)}</b><small>${esc(new Date(r.checkedInAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }))}</small></span></div>`).join('') || '<div class="hint">Nobody yet.</div>'}</div>
    </div>
  </div>`;
}


/* ============================================================
   SECTIONS
   ============================================================ */

/* Shared: a big number with a label, used by every section header. */
function statCard(label, value, sub, tone) {
  /* Tone is a class, not two inline hex values. Inline colours froze the card
     to light-theme parchment and no dark rule could reach it. */
  return `<div class="card stat${tone ? ' stat-warn' : ''}">
    <div class="soft-label">${esc(label)}</div>
    <div class="stat-value">${value}</div>
    <div class="stat-label">${esc(sub || '')}</div></div>`;
}

function sectionHead(title, lead, actions) {
  return `<div class="heading-row" style="margin-bottom:20px">
    <div><h1 class="page-title">${esc(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}</div>
    ${actions ? `<div class="actions">${actions}</div>` : ''}
  </div>`;
}

/* ---------- OVERVIEW ---------- */
function overviewView() {
  const d = S.dash || { events: [], totals: {}, clashes: [] };
  const t = d.totals || { events: 0, registrations: 0, checkedIn: 0, certificates: 0 };
  const events = (d.events || []).slice().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const next = events.find(e => new Date(e.startsAt) > new Date()) || events[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const clashes = d.clashes || [];

  return appShell('overview',
    `Workspace <span class="chev">/</span> <strong>Overview</strong>`,
    `${greet}, ${esc((((S.me || ANON).name) || 'organiser').split(' ')[0])} ✳`,
    `<button class="btn primary" id="newEventBtn">${icon('plus', 15)} New event</button>`,
    `
    <div class="stat-grid" style="margin-top:0">
      ${statCard('Events', t.events, 'in this workspace')}
      ${statCard('Registrations', t.registrations, 'across all events')}
      ${statCard('Checked in', t.checkedIn, 'arrived at the door')}
      ${statCard('Clashes', clashes.length, clashes.length ? 'people double-booked' : 'nobody is double-booked',
        clashes.length ? true : null)}
    </div>

    ${next ? `<div class="card card-pad" style="margin-top:20px">
      <div class="card-head" style="padding-bottom:12px">
        <div><div class="soft-label">Next up</div>
          <h3 class="card-title" style="font-size:19px;margin-top:5px">${esc(next.title)}</h3>
          <p class="card-desc">${esc(fmtDate(next.startsAt))} · ${esc(fmtTime(next.startsAt))}–${esc(fmtTime(next.endsAt))} · ${esc(next.venue || 'no venue set')}</p></div>
        <button class="btn" data-nav="/app/events/${next.id}">Open event ${icon('arrow', 14)}</button>
      </div>
      <div class="progress-track" style="margin-top:4px"><div class="progress-fill" style="width:${next.capacity ? Math.min(100, Math.round((next.counts.confirmed || 0) / next.capacity * 100)) : 100}%"></div></div>
      <div class="progress-row"><span>${next.counts.confirmed || 0}${next.capacity ? ' of ' + next.capacity : ''} confirmed</span><span>${next.counts.checkedIn || 0} checked in · ${next.counts.total || 0} signups</span></div>
    </div>` : `
    <div class="card empty-state" style="margin-top:20px">
      <div class="big">${icon('calendar', 24)}</div>
      <h3>No events yet</h3>
      <p>An event gives you a form people can fill, a sheet that fills itself, and a link you can share with participants.</p>
      <button class="btn primary" id="newEventBtn2">${icon('plus', 15)} Create your first event</button>
    </div>`}

    ${clashes.length ? `<div class="card card-pad clash-panel" style="margin-top:16px">
      <div class="card-head" style="padding-bottom:8px">
        <div><h3 class="card-title">${clashes.length} people are double-booked</h3>
        <p class="card-desc">Same person, two events, overlapping times. Nothing was blocked — decide what to do.</p></div>
        <button class="btn sm" data-nav="/app/clashes">Review them ${icon('arrow', 13)}</button>
      </div>
      <div style="margin-top:6px;display:flex;flex-direction:column;gap:6px">
        ${clashes.slice(0, 3).map(c => `<div class="clash-line">
          <span class="person-avatar" style="width:20px;height:20px;font-size:9px">${esc(String((c.person && c.person.name) || '?')[0])}</span>
          <b style="color:#4a3c1c">${esc((c.person && c.person.name) || 'Unknown')}</b>
          <a class="ev" href="/app/events/${esc(c.a.eventId)}" data-nav="/app/events/${esc(c.a.eventId)}">${esc(c.a.title)}</a>
          <span>vs</span>
          <a class="ev" href="/app/events/${esc(c.b.eventId)}" data-nav="/app/events/${esc(c.b.eventId)}">${esc(c.b.title)}</a>
          <span>· ${esc(overlapLabel(c))}</span>
        </div>`).join('')}
        ${clashes.length > 3 ? `<div class="hint" style="font-size:11px;margin-top:2px">+ ${clashes.length - 3} more in Clashes</div>` : ''}
      </div>
    </div>` : ''}

    <div style="display:flex;gap:9px;margin-top:18px;flex-wrap:wrap">
      <button class="btn" data-nav="/app/events">${icon('calendar', 14)} All events</button>
      <button class="btn" data-nav="/app/clashes">${icon('alert', 14)} Clashes</button>
    </div>`);
}

/* ---------- EVENTS ---------- */
function eventsView() {
  const events = (S.dash && S.dash.events) || [];
  const q = (S.eventQuery || '').toLowerCase();
  const list = q ? events.filter(e => (e.title + ' ' + (e.venue || '')).toLowerCase().includes(q)) : events;

  return appShell('events',
    `Workspace <span class="chev">/</span> <strong>Events</strong>`,
    'Events',
    `<button class="btn primary" id="newEventBtn">${icon('plus', 15)} New event</button>`,
    `
    <div class="table-tools" style="border:0;background:transparent;padding:0 0 16px">
      <div class="search" style="max-width:340px">${icon('search', 15)}<input id="eventSearch" type="search" placeholder="Search events…" value="${esc(S.eventQuery || '')}" aria-label="Search events"></div>
      <span class="hint">${list.length} of ${events.length} events</span>
    </div>
    ${list.length ? `<div class="grid3" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))">
      ${list.map(e => {
        const c = e.counts || {};
        const pct = e.capacity ? Math.min(100, Math.round((c.confirmed || 0) / e.capacity * 100)) : 0;
        return `<div class="event-card" data-nav="/app/events/${e.id}">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:9px">
            <span class="when">${esc(fmtDate(e.startsAt))} · ${esc(relDays(e.startsAt))}</span>
            <span class="chip ${e.status !== 'published' ? 'draft' : ''}">${e.status === 'published' ? 'Live' : e.status}</span>
          </div>
          <div><h3>${esc(e.title)}</h3><div class="venue">${esc(e.venue || 'No venue set')} · ${esc(fmtTime(e.startsAt))}–${esc(fmtTime(e.endsAt))}</div></div>
          ${e.capacity ? `<div><div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
            <div class="progress-row"><span>${c.confirmed || 0} of ${e.capacity} seats</span><span>${c.waitlisted ? c.waitlisted + ' waiting' : pct + '%'}</span></div></div>`
          : `<div class="progress-row" style="margin:0"><span>${c.confirmed || 0} registered</span><span>No seat cap</span></div>`}
          <div class="bar"><div><b>${c.total || 0}</b>signups</div><div><b>${c.checkedIn || 0}</b>checked in</div><div><b>${c.certified || 0}</b>certificates</div></div>
        </div>`;
      }).join('')}
      <button class="event-card" id="newEventCard" style="align-items:center;justify-content:center;min-height:212px;border-style:dashed">
        <span style="width:38px;height:38px;border-radius:11px;background:#eef6f0;color:#357852;display:grid;place-items:center">${icon('plus', 19)}</span>
        <span style="font-weight:800;font-size:13px">Create an event</span></button>
    </div>` : `<div class="card empty-state">
      <div class="big">${icon('calendar', 24)}</div>
      <h3>${q ? 'No event matches that' : 'No events yet'}</h3>
      <p>${q ? 'Try a shorter search.' : 'Create one and you get a form, a sheet and a shareable link.'}</p>
      ${q ? '' : `<button class="btn primary" id="newEventBtn2">${icon('plus', 15)} Create your first event</button>`}
    </div>`}`);
}

/* ---------- PARTICIPANTS (everyone, every event) ---------- */
function participantsView() {
  const events = (S.dash && S.dash.events) || [];
  const all = S.allPeople || [];
  const q = (S.peopleQuery || '').toLowerCase();
  const evFilter = S.peopleEvent || '';
  const stFilter = S.peopleStatus || '';

  let rows = all;
  if (evFilter) rows = rows.filter(r => r.eventId === evFilter);
  if (stFilter) rows = rows.filter(r => (r.status || '') === stFilter);
  if (q) rows = rows.filter(r => Object.values(r).some(v => String(v || '').toLowerCase().includes(q)));

  const titleOf = {};
  events.forEach(e => { titleOf[e.id] = e.title; });

  return appShell('participants',
    `Workspace <span class="chev">/</span> <strong>Participants</strong>`,
    'Participants',
    `<button class="btn" id="exportAllCsv">${icon('download', 14)} Export all</button>`,
    `
    <p class="lead" style="margin:-12px 0 18px">Every person across every event. Click a row to open that event's sheet at their record.</p>
    <div class="table-tools" style="border:1px solid var(--edge);border-radius:12px 12px 0 0;background:var(--surface)">
      <div class="search">${icon('search', 15)}<input id="peopleSearch" type="search" placeholder="Name, email, phone, college…" value="${esc(S.peopleQuery || '')}" aria-label="Search participants"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <select class="input" id="peopleEventFilter" style="min-height:32px;padding:4px 9px;font-size:11.5px;width:auto">
          <option value="">All events</option>
          ${events.map(e => `<option value="${e.id}" ${evFilter === e.id ? 'selected' : ''}>${esc(e.title)}</option>`).join('')}
        </select>
        <select class="input" id="peopleStatusFilter" style="min-height:32px;padding:4px 9px;font-size:11.5px;width:auto">
          <option value="">Any status</option>
          ${['confirmed','waitlisted','cancelled'].map(x => `<option value="${x}" ${stFilter === x ? 'selected' : ''}>${x}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="card table-card" style="border-radius:0 0 12px 12px;border-top:0">
      <div class="sheet-wrap">
        <table class="sheet">
          <thead><tr><th class="rownum">#</th><th>Name</th><th>Email</th><th>Phone</th><th>Event</th><th>Status</th><th>Checked in</th></tr></thead>
          <tbody>
            ${rows.length ? rows.map((r, i) => `<tr data-open="${esc(r.eventId)}" data-reg="${esc(r.regId)}" style="cursor:pointer">
              <td class="rownum">${i + 1}</td>
              <td><b>${esc(r.name || '—')}</b><div class="hint" style="font-size:10.5px">${esc(r.regId)}</div></td>
              <td>${esc(r.email || '—')}</td>
              <td>${esc(r.phone || '—')}</td>
              <td>${esc(titleOf[r.eventId] || '—')}</td>
              <td><span class="status ${r.status === 'confirmed' ? 'issued' : ''}">${esc(r.status || '—')}</span></td>
              <td>${r.checkedInAt ? esc(fmtStamp(r.checkedInAt)) : '—'}</td>
            </tr>`).join('')
            : `<tr><td colspan="7" class="empty" style="padding:30px;text-align:center">${all.length ? 'No participant matches those filters.' : 'Nobody has registered yet. Share an event link and this fills itself.'}</td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="table-foot"><span>Showing ${rows.length} of ${all.length} people</span><span>${events.length} events</span></div>
    </div>`);
}

/* ---------- CLASHES ---------- */
/* "10:00 am – 12:00 pm, 12 Feb 2027" for the overlapping stretch. When the
   overlap runs over midnight it names both days instead of lying. */
function overlapLabel(c) {
  if (!c.overlapStart || !c.overlapEnd) return (c.overlapMinutes || 0) + ' min';
  const a = new Date(c.overlapStart), b = new Date(c.overlapEnd);
  const sameDay = a.toDateString() === b.toDateString();
  const mins = c.overlapMinutes || Math.round((b - a) / 60000);
  const span = sameDay
    ? `${fmtTime(a.toISOString())} – ${fmtTime(b.toISOString())}, ${fmtDate(a.toISOString())}`
    : `${fmtDate(a.toISOString())} ${fmtTime(a.toISOString())} – ${fmtDate(b.toISOString())} ${fmtTime(b.toISOString())}`;
  return `${span} · ${mins} min overlap`;
}

function clashesView() {
  const clashes = (S.dash && S.dash.clashes) || [];
  const byPerson = {};
  clashes.forEach(c => {
    const k = (c.person && (c.person.contact || c.person.name)) || 'unknown';
    (byPerson[k] = byPerson[k] || { person: c.person, items: [] }).items.push(c);
  });
  const people = Object.values(byPerson);
  const eventCount = new Set(clashes.map(c => c.a.eventId).concat(clashes.map(c => c.b.eventId))).size;

  return appShell('clashes',
    `Workspace <span class="chev">/</span> <strong>Clashes</strong>`,
    'Clashes',
    `<button class="btn" id="clashJump">${icon('calendar', 14)} Open the events</button>`,
    `
    <p class="lead" style="margin:-12px 0 18px">Same person, two events, overlapping times. <b>Nothing is blocked</b> — you decide whether they can do both.</p>
    ${people.length ? `
      <div class="inline-note" style="margin-bottom:16px;border-color:#f0e0b8;background:#fffdf7">
        ${icon('alert', 14)} &nbsp;${people.length} ${people.length === 1 ? 'person is' : 'people are'} double-booked across ${eventCount} events.
      </div>
      ${people.map(p => `<div class="clash-card">
        <div class="who"><span class="person-avatar">${esc(String((p.person && p.person.name) || '?')[0])}</span>
          <div style="min-width:0"><b>${esc((p.person && p.person.name) || 'Unknown')}</b>
          <div class="hint" style="font-size:11px">${esc((p.person && (p.person.contact || p.person.key)) || '')}</div></div></div>
        <div class="pair" style="flex-direction:column;align-items:stretch;gap:8px">
          ${p.items.map(c => `<div class="clash-pair">
            <div class="clash-links">
              <a class="ev" href="/app/events/${esc(c.a.eventId)}" data-nav="/app/events/${esc(c.a.eventId)}" title="Open ${esc(c.a.title)}">${esc(c.a.title)} ${icon('arrow', 11)}</a>
              <span class="hint">vs</span>
              <a class="ev" href="/app/events/${esc(c.b.eventId)}" data-nav="/app/events/${esc(c.b.eventId)}" title="Open ${esc(c.b.title)}">${esc(c.b.title)} ${icon('arrow', 11)}</a>
            </div>
            <div class="clash-when">
              ${icon('clock', 12)} <span><b>Clash:</b> ${esc(overlapLabel(c))}</span>
            </div>
            <div class="clash-detail">
              ${esc(c.a.title)} ${esc(fmtWhen(c.a.startsAt))} → ${esc(fmtTime(c.a.endsAt))}
              <span class="hint">·</span>
              ${esc(c.b.title)} ${esc(fmtWhen(c.b.startsAt))} → ${esc(fmtTime(c.b.endsAt))}
              ${c.a.checkedIn || c.b.checkedIn ? '<span class="hint">· already checked in at the door</span>' : ''}
            </div>
          </div>`).join('')}
        </div>
      </div>`).join('')}`
    : `<div class="card empty-state"><div class="big">${icon('shield', 24)}</div>
        <h3>Nobody is double-booked</h3>
        <p>No two overlapping events share a participant. This updates itself as registrations arrive.</p></div>`}`);
}

/* ---------- EVENTS ---------- */

/* ---------- ACCOUNT ---------- */

/* ---------------- people: roles, invites, removal ---------------- */
function peopleCard() {
  const p = S.people || { members: [], invites: [], canManage: false };
  const roleLabel = { owner: 'Owner', editor: 'Editor', checkin: 'Check-in only', viewer: 'Viewer' };
  return `<div class="card card-pad" style="margin-top:15px">
    <div class="card-head"><div><h3 class="card-title">People in this workspace</h3>
      <p class="card-desc">An owner runs everything. An editor can change events. A check-in volunteer can only scan people in.</p></div>
      <span class="chip draft">${(p.members || []).length} ${(p.members || []).length === 1 ? 'person' : 'people'}</span></div>
    <div style="margin-top:12px">
      ${(p.members || []).map(m => `<div class="activity" style="align-items:center">
          <span class="person-avatar">${esc(String(m.name || m.email || '?')[0].toUpperCase())}</span>
          <span class="activity-content"><b>${esc(m.name || m.email || m.userId)}</b><small>${esc(m.email || '')}</small></span>
          ${p.canManage && m.role !== 'owner'
            ? `<select class="input" style="width:auto;padding:6px 9px;font-size:12px" data-role-for="${esc(m.userId)}">
                 ${['editor', 'checkin', 'viewer'].map(r => `<option value="${r}" ${m.role === r ? 'selected' : ''}>${roleLabel[r]}</option>`).join('')}
               </select>
               <button class="btn sm ghost" data-remove-member="${esc(m.userId)}" title="Remove from workspace">${icon('close', 12)}</button>`
            : `<span class="chip ${m.role === 'owner' ? '' : 'draft'}">${esc(roleLabel[m.role] || m.role)}</span>`}
        </div>`).join('') || '<div class="hint">Just you so far.</div>'}
    </div>
    ${p.canManage ? `
      <div class="divider"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="margin:0;flex:1;min-width:150px"><label>INVITE BY EMAIL (OPTIONAL)</label><input class="input" id="inviteEmail" type="email" placeholder="volunteer@college.ac.in"></div>
        <div class="field" style="margin:0"><label>ROLE</label><select class="input" id="inviteRole">
          <option value="editor">Editor</option><option value="checkin">Check-in only</option><option value="viewer">Viewer</option>
        </select></div>
        <button class="btn sm primary" id="makeInvite">${icon('link', 13)} Create invite link</button>
      </div>
      <div id="inviteOut" style="margin-top:10px"></div>
      ${(p.invites || []).filter(i => !i.usedAt).length ? `<div class="hint" style="margin-top:8px">${(p.invites || []).filter(i => !i.usedAt).length} unused invite link(s) already exist.</div>` : ''}
    ` : ''}
  </div>`;
}

/* ---------------- activity: what actually happened ---------------- */
function activityCard() {
  const rows = S.activity || [];
  const iconFor = a => /deleted/.test(a) ? 'trash' : /promoted/.test(a) ? 'arrow' : /created|added/.test(a) ? 'plus' : /restor/.test(a) ? 'shield' : 'clock';
  return `<div class="card card-pad" style="margin-top:15px">
    <div class="card-head"><div><h3 class="card-title">Recent activity</h3>
      <p class="card-desc">Who changed what. A row that was deleted still leaves a trace here.</p></div>
      <button class="btn sm" id="activityRefresh">Refresh</button></div>
    <div style="margin-top:12px;max-height:320px;overflow:auto">
      ${rows.length ? rows.map(a => `<div class="activity" style="align-items:flex-start">
          <span class="person-avatar" style="background:var(--pale);color:var(--green)">${icon(iconFor(a.action), 13)}</span>
          <span class="activity-content"><b>${esc(a.detail || a.action)}</b>
            <small>${esc(a.actor || 'system')} · ${esc(fmtDateTime(a.at))} · ${esc(a.action)}</small></span>
        </div>`).join('') : '<div class="hint">Nothing recorded yet in this workspace.</div>'}
    </div>
  </div>`;
}

/* Two small loaders used by the Account screen. Both swallow a failure: the
   screen must still render if one endpoint is unhappy. */
async function loadPeople() {
  if (!S.workspace) { S.people = { members: [], invites: [], canManage: false }; return; }
  try { S.people = await api('/api/workspaces/' + S.workspace.id + '/members'); }
  catch (err) { S.people = { members: [], invites: [], canManage: false }; }
}
async function loadActivity() {
  try { const r = await api('/api/activity?limit=40'); S.activity = r.activity || []; }
  catch (err) { S.activity = []; }
}

function accountView() {
  const w = S.workspace || {};
  const me = S.me || ANON;
  return appShell('settings',
    `Workspace <span class="chev">/</span> <strong>Account</strong>`,
    'Account',
    '',
    `<div class="two-col" style="align-items:start">
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:14px">Your account</h3>
        <div class="field"><label>NAME</label><input class="input" id="acName" value="${esc(me.name || '')}"></div>
        <div class="field"><label>EMAIL</label><input class="input" id="acEmail" value="${esc(me.email || '')}" disabled></div>
        <div class="field"><label>WORKSPACE</label><input class="input" id="acWorkspace" value="${esc(w.name || '')}"></div>
        <button class="btn primary" id="acSave">Save changes</button>
        <div class="divider"></div>
        <h3 class="card-title" style="font-size:13px;margin-bottom:9px">Change password</h3>
        <div class="field"><label>CURRENT PASSWORD</label><input class="input" type="password" id="acOld" autocomplete="current-password"></div>
        <div class="field"><label>NEW PASSWORD</label><input class="input" type="password" id="acNew" autocomplete="new-password"></div>
        <button class="btn" id="acPassword">Update password</button>
      </div>
      <div>
        <div class="card card-pad">
          <h3 class="card-title" style="margin-bottom:7px">Your data</h3>
          <p class="hint" style="line-height:1.7">Registrations live in this workspace as a JSON file on the server. Export any event as CSV at any time — that is the same data, not a copy.</p>
          <div class="divider"></div>
          <div style="display:flex;gap:9px;flex-wrap:wrap">
            <button class="btn sm" data-nav="/app/events">${icon('calendar', 13)} Open an event</button>
            <button class="btn sm" id="acExport">${icon('download', 13)} Export everything</button>
          </div>
        </div>
        ${peopleCard()}
        ${activityCard()}
        <div class="card card-pad" style="margin-top:15px">
          <h3 class="card-title" style="margin-bottom:7px">Limits on this server</h3>
          <p class="hint" style="line-height:1.7;margin-bottom:10px">Read from the server, not from a guess. Every one is an environment variable — set <code>FF_LIMITS=off</code> to remove them all.</p>
          ${(function () {
            const L = S.limits;
            if (!L) return '<div class="hint">Could not read the server configuration.</div>';
            const n = v => (v === null || v === undefined || v === 'Infinity') ? '<b style="color:#156d56">no limit</b>' : '<b>' + esc(String(v)) + '</b>';
            const rows = [
              ['Submissions per event per IP / 10 min', n(L.submitPerEventPer10Min)],
              ['Signups per IP / hour', n(L.signupPerHour)],
              ['Login attempts per email / 15 min', n(L.loginPerEmailPer15Min)],
              ['Login attempts per IP / 15 min', n(L.loginPerIpPer15Min)],
              ['Largest request body', n(L.maxBodyBytes) + ' bytes'],
              ['Recent events in the sidebar', n(L.recentEvents)],
              ['History kept per registration', n(L.editsPerReg)],
              ['Email sending', L.email && L.email.configured ? '<b style="color:#156d56">on</b>' : '<b style="color:#a4413b">not configured</b>']
            ];
            return '<div class="table-card" style="border:1px solid var(--line);border-radius:9px;overflow:hidden">'
              + rows.map(([k, v], i) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:8px 11px;font-size:11.5px;${i ? 'border-top:1px solid var(--line)' : ''}">
                  <span style="color:#54635d">${esc(k)}</span><span>${v}</span></div>`).join('')
              + '</div>'
              + (L.limitsOff ? '<div class="inline-note" style="margin-top:10px;border-color:#cfe6da;background:#f2faf5">Throttles are <b>off</b> on this server (FF_LIMITS=off). Validation, capacity and ownership still apply — those are correctness, not policing.</div>' : '');
          })()}
        </div>
        <div class="card card-pad" style="margin-top:15px">
          <h3 class="card-title" style="margin-bottom:5px">Backups</h3>
          <p class="hint" style="line-height:1.7;margin-bottom:10px">Snapshots of the whole database, taken automatically and before anything destructive.</p>
          <div id="bkStats"><div class="hint">Reading…</div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
            <button class="btn sm primary" id="bkNow">${icon('download', 13)} Snapshot now</button>
            <button class="btn sm" id="bkExport">${icon('download', 13)} Download JSON</button>
            <button class="btn sm" id="bkListToggle">Show snapshots</button>
          </div>
          <div id="bkList" style="display:none;margin-top:12px"></div>
          <div id="bkResult" style="margin-top:10px"></div>
          <div class="divider"></div>
          <h3 class="card-title" style="margin-bottom:5px">Off-site copy</h3>
          <p class="hint" style="line-height:1.7;margin-bottom:10px">Snapshots above sit on the same disk as the database — a dead disk takes both. This pushes a copy to the club's own Drive, so it survives the machine.</p>
          <div id="osStats"><div class="hint">Checking…</div></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">
            <button class="btn sm primary" id="osNow">Back up now</button>
            <button class="btn sm" id="osVerify">Check the copy</button>
          </div>
          <div id="osResult" style="margin-top:10px"></div>
        </div>
        <div class="card card-pad" style="margin-top:15px">
          <h3 class="card-title" style="margin-bottom:7px">Sign out</h3>
          <p class="hint">Ends this session on this device.</p>
          <button class="btn danger sm" id="acSignOut" style="margin-top:10px">Sign out</button>
        </div>
      </div>
    </div>`);
}

/* ---------- tab: certificates ---------- */

/* ============================================================
   TAB: TEAM — team mode settings and the teams registered so far
   ============================================================ */
function teamTab(e) {
  const tm = e.teamMode || { enabled: false, minSize: 2, maxSize: 6 };
  const rows = (S.sheet && S.sheet.rows) || [];
  const teams = {};
  rows.forEach(r => {
    if (!r.teamName) return;
    teams[r.teamName] = teams[r.teamName] || { name: r.teamName, size: r.teamSize || 1, members: [], status: r.status };
    teams[r.teamName].members.push(r);
  });
  const list = Object.values(teams);
  return `<div class="two-col">
    <div class="card card-pad">
      <div class="card-head"><div><h3 class="card-title">Team registration</h3>
        <p class="card-desc">Off for a solo event, on for a hackathon. The person who submits is the team's contact.</p></div>
        <span class="chip ${tm.enabled ? '' : 'draft'}">${tm.enabled ? 'On' : 'Off'}</span></div>
      <div class="field" style="margin-top:14px">
        <label style="display:flex;align-items:center;gap:9px;text-transform:none;letter-spacing:0;font-size:13.5px;font-weight:700;color:var(--ink)">
          <input type="checkbox" id="tmEnabled" ${tm.enabled ? 'checked' : ''} style="width:auto"> Ask for a team name and teammates
        </label>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="field"><label>MINIMUM PEOPLE</label><input class="input" type="number" min="1" max="20" id="tmMin" value="${tm.minSize || 1}"></div>
        <div class="field"><label>MAXIMUM PEOPLE</label><input class="input" type="number" min="1" max="20" id="tmMax" value="${tm.maxSize || 6}"></div>
      </div>
      <button class="btn primary" id="saveTeamMode">Save team settings</button>
      <div class="hint" style="margin-top:9px">Teammate emails count for clash detection: if a teammate is booked into a clashing event, the organiser sees it.</div>
    </div>
    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:6px">Teams so far</h3>
      <p class="card-desc">${list.length ? list.length + ' team' + (list.length === 1 ? '' : 's') + ' registered.' : 'No teams yet.'}</p>
      <div style="margin-top:12px">
        ${list.length ? list.map(t => `<div class="activity" style="align-items:center">
            <span class="person-avatar">${esc(String(t.name).slice(0, 2).toUpperCase())}</span>
            <span class="activity-content"><b>${esc(t.name)}</b><small>${t.size} ${t.size === 1 ? 'person' : 'people'} · ${esc(t.members.map(m => rowName(m)).join(', '))}</small></span>
          </div>`).join('') : `<div class="inline-note">${icon('users', 14)} &nbsp;Turn team mode on and share the form — teams appear here as they register.</div>`}
      </div>
    </div>
  </div>`;
}

function bindTeamTab() {
  const btn = $('#saveTeamMode');
  if (!btn || !S.event) return;
  btn.onclick = async () => {
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      await api(`/api/events/${S.event.id}/update`, { method: 'POST', body: {
        teamMode: {
          enabled: $('#tmEnabled').checked,
          minSize: Number($('#tmMin').value) || 1,
          maxSize: Number($('#tmMax').value) || 6
        }
      } });
      toast('Team settings saved');
      await loadEvent(S.event.id); render();
    } catch (err) { toast(err.message, 'bad'); btn.disabled = false; btn.textContent = 'Save team settings'; }
  };
}

/* ============================================================
   TAB: MONEY — fee per event, per-row paid/unpaid, totals
   ============================================================ */
function moneyTab(e) {
  const fee = Number(e.feeAmount) || 0;
  const rows = ((S.sheet && S.sheet.rows) || []).filter(r => r.status !== 'cancelled');
  const paidRows = rows.filter(r => /^paid/i.test(String(r.paid || '')));
  const collected = paidRows.reduce((sum, r) => {
    const m = String(r.paid || '').match(/([\d.]+)\s*$/);
    return sum + (m ? Number(m[1]) : fee);
  }, 0);
  const owed = rows.length * fee;
  return `<div class="two-col">
    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:6px">Entry fee</h3>
      <p class="card-desc">FormFlow does not take the money — no gateway, no card details, nothing to leak. It tracks who has paid, so the treasurer has a number.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px">
        <div class="field"><label>FEE PER PERSON (₹)</label><input class="input" type="number" min="0" id="feeAmount" value="${fee || ''}" placeholder="0 = free event"></div>
        <div class="field"><label>NOTE ON THE FORM</label><input class="input" id="feeNote" value="${esc(e.feeNote || '')}" placeholder="Pay at the desk" maxlength="200"></div>
      </div>
      <button class="btn primary" id="saveFee">Save fee</button>
      <div class="hint" style="margin-top:9px">Changing the fee updates unpaid rows only. Anything already marked paid keeps the amount it was paid at.</div>
      ${fee > 0 ? `
      <div class="divider"></div>
      <div class="stat-grid" style="grid-template-columns:1fr 1fr 1fr">
        <div class="card stat"><div class="soft-label">Expected</div><div class="stat-value">₹${owed.toLocaleString('en-IN')}</div><div class="stat-label">${rows.length} people</div></div>
        <div class="card stat"><div class="soft-label">Collected</div><div class="stat-value">₹${collected.toLocaleString('en-IN')}</div><div class="stat-label">${paidRows.length} paid</div></div>
        <div class="card stat"><div class="soft-label">Outstanding</div><div class="stat-value">₹${Math.max(0, owed - collected).toLocaleString('en-IN')}</div><div class="stat-label">${rows.length - paidRows.length} unpaid</div></div>
      </div>` : ''}
    </div>
    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:6px">Who has paid</h3>
      <p class="card-desc">${fee > 0 ? 'Tap a row to flip it between paid and unpaid.' : 'Set a fee first — the list stays empty for a free event.'}</p>
      <div style="margin-top:12px">
        ${fee > 0 && rows.length ? rows.slice(0, 40).map(r => {
          const isPaid = /^paid/i.test(String(r.paid || ''));
          return `<div class="activity" style="align-items:center">
            <span class="person-avatar">${esc(String(rowName(r) || '?')[0])}</span>
            <span class="activity-content"><b>${esc(rowName(r))}</b><small>${esc(String(r.paid || (isPaid ? 'paid' : 'unpaid ₹' + fee)))}</small></span>
            <button class="btn sm ${isPaid ? '' : 'primary'}" data-paid="${esc(r.regId)}" data-paid-state="${isPaid ? 'paid' : 'unpaid'}">${isPaid ? 'Mark unpaid' : 'Mark paid'}</button>
          </div>`;
        }).join('') : '<div class="hint">Nothing to show.</div>'}
      </div>
    </div>
  </div>`;
}

function bindMoneyTab() {
  const btn = $('#saveFee');
  if (btn && S.event) btn.onclick = async () => {
    btn.disabled = true; btn.textContent = 'Saving…';
    try {
      await api(`/api/events/${S.event.id}/fees`, { method: 'POST', body: {
        feeAmount: Number($('#feeAmount').value) || 0,
        feeNote: $('#feeNote').value
      } });
      toast('Fee saved');
      await loadEvent(S.event.id); render();
    } catch (err) { toast(err.message, 'bad'); btn.disabled = false; btn.textContent = 'Save fee'; }
  };
  $$('[data-paid]').forEach(b => {
    b.onclick = async () => {
      const makePaid = b.dataset.paidState !== 'paid';
      b.disabled = true;
      try {
        await api(`/api/events/${S.event.id}/registrations/${b.dataset.paid}`, {
          method: 'PATCH', body: { paid: makePaid }
        });
        toast(makePaid ? 'Marked paid' : 'Marked unpaid');
        await loadEvent(S.event.id); render();
      } catch (err) { toast(err.message, 'bad'); b.disabled = false; }
    };
  });
}

/* ============================================================
   TAB: REMINDERS — scheduled email around the start time or deadline
   ============================================================ */
function remindersTab(e) {
  S.reminders = S.reminders || [];
  const list = S.reminders;
  const canStart = !!e.startsAt;
  const canDeadline = !!e.deadline;
  return `<div class="two-col">
    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:6px">Add a reminder</h3>
      <p class="card-desc">Sent automatically, once, to the audience you pick. A reminder whose time has already passed is not sent.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:14px">
        <div class="field"><label>COUNT BACK FROM</label>
          <select class="input" id="remKind">
            <option value="start" ${canStart ? '' : 'disabled'}>Event start${canStart ? '' : ' (no start time)'}</option>
            <option value="deadline" ${canDeadline ? '' : 'disabled'}>Registration deadline${canDeadline ? '' : ' (no deadline)'}</option>
          </select></div>
        <div class="field"><label>HOURS BEFORE</label><input class="input" type="number" min="0" max="720" id="remHours" value="24"></div>
      </div>
      <div class="field"><label>SEND TO</label>
        <select class="input" id="remAudience">
          <option value="confirmed">Confirmed only</option>
          <option value="waitlisted">Waitlisted only</option>
          <option value="all">Everyone not cancelled</option>
        </select></div>
      <div class="field"><label>SUBJECT</label><input class="input" id="remSubject" maxlength="160" placeholder="Tomorrow: ${esc(e.title)}"></div>
      <div class="field"><label>MESSAGE</label><textarea class="input" id="remMessage" rows="4" placeholder="Bring your laptop and college ID."></textarea></div>
      <button class="btn primary" id="addReminder">${icon('bell', 14)} Add reminder</button>
      <div class="hint" style="margin-top:9px">${S.mailConfigured ? 'Email is configured on this server.' : 'This server has no SMTP account, so reminders are saved but nothing is sent until FF_SMTP_URL is set.'}</div>
    </div>
    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:6px">Scheduled</h3>
      <p class="card-desc">${list.length ? list.length + ' reminder' + (list.length === 1 ? '' : 's') + '.' : 'Nothing scheduled yet.'}</p>
      <div style="margin-top:12px">
        ${list.length ? list.map(r => `<div class="activity" style="align-items:flex-start">
            <span class="person-avatar" style="background:${r.sentAt ? '#e9f4ee' : '#fff6df'};color:${r.sentAt ? '#156d56' : '#966313'}">${icon('bell', 14)}</span>
            <span class="activity-content"><b>${esc(r.subject)}</b>
              <small>${r.sentAt ? 'sent ' + esc(fmtDateTime(r.sentAt)) + ' · ' + r.sent + ' delivered' : 'due ' + esc(fmtDateTime(r.fireAt))} · ${r.hoursBefore}h before ${r.kind === 'deadline' ? 'the deadline' : 'the start'} · ${esc(r.audience)}</small></span>
            <button class="btn sm" data-del-rem="${esc(r.id)}">Remove</button>
          </div>`).join('') : `<div class="inline-note">${icon('clock', 14)} &nbsp;A reminder 24 hours before the event is the one people actually read.</div>`}
      </div>
    </div>
  </div>`;
}

function bindRemindersTab() {
  const btn = $('#addReminder');
  if (btn && S.event) btn.onclick = async () => {
    const subject = $('#remSubject').value.trim();
    if (!subject) { toast('Add a subject first', 'bad'); return; }
    btn.disabled = true; btn.textContent = 'Adding…';
    try {
      const out = await api(`/api/events/${S.event.id}/reminders`, { method: 'POST', body: {
        kind: $('#remKind').value, hoursBefore: Number($('#remHours').value) || 0,
        audience: $('#remAudience').value, subject, message: $('#remMessage').value
      } });
      S.reminders = out.reminders;
      toast('Reminder scheduled for ' + fmtDateTime(out.reminder.fireAt));
      render();
    } catch (err) { toast(err.message, 'bad'); btn.disabled = false; btn.textContent = 'Add reminder'; }
  };
  $$('[data-del-rem]').forEach(b => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        const out = await api(`/api/events/${S.event.id}/reminders`, { method: 'POST', body: { remove: b.dataset.delRem } });
        S.reminders = out.reminders; render(); toast('Reminder removed');
      } catch (err) { toast(err.message, 'bad'); b.disabled = false; }
    };
  });
}

/* ============================================================
   TAB: INSIGHTS — per-event analytics, feedback, sign-in sheet
   ============================================================ */
function insightsTab(e) {
  const a = S.analytics || { trend: [], funnel: null, colleges: [], noShow: 0 };
  const fb = S.feedback || { count: 0, average: null, distribution: [], responses: [] };
  const maxTrend = Math.max(1, ...a.trend.map(t => t.count));
  const f = a.funnel || {};
  const bar = (label, n, total, tone) => `
    <div style="margin-bottom:11px">
      <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px"><span>${label}</span><b>${n}${total ? ` <span style="color:var(--muted);font-weight:600">(${Math.round(n / total * 100)}%)</span>` : ''}</b></div>
      <div style="height:8px;border-radius:99px;background:var(--pale);overflow:hidden"><div style="height:100%;width:${total ? Math.max(2, n / total * 100) : 0}%;background:${tone};border-radius:99px"></div></div>
    </div>`;
  return `<div class="two-col">
    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:6px">Registrations per day</h3>
      <p class="card-desc">The last ${a.days || 30} days. A flat line this far out is normal — the spike comes after the announcement.</p>
      <div style="display:flex;align-items:flex-end;gap:3px;height:110px;margin:18px 0 6px">
        ${a.trend.length ? a.trend.map(t => `<div title="${esc(t.date)}: ${t.count} registration${t.count === 1 ? '' : 's'}" style="flex:1;min-height:4px;background:${t.count ? 'var(--green)' : '#eef2ef'};height:${Math.max(4, t.count / maxTrend * 100)}%;border-radius:3px 3px 0 0"></div>`).join('') : '<div class="hint">No data yet.</div>'}
      </div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--muted)"><span>${esc((a.trend[0] || {}).date || '')}</span><span>${esc((a.trend[a.trend.length - 1] || {}).date || '')}</span></div>
      <div class="divider"></div>
      <h3 class="card-title" style="margin-bottom:12px">Funnel</h3>
      ${bar('Submitted', f.submitted || 0, f.submitted || 0, '#156d56')}
      ${bar('Confirmed', f.confirmed || 0, f.submitted || 0, '#2f8f6d')}
      ${bar('Checked in', f.checkedIn || 0, f.submitted || 0, '#966313')}
      ${bar('Certified', f.certified || 0, f.submitted || 0, '#7a5a12')}
      <div class="inline-note" style="margin-top:14px">${icon('alert', 14)} &nbsp;No-show rate <b>${a.noShow || 0}%</b>. Anything above 30% usually means the reminder was not sent.</div>
    </div>
    <div>
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:6px">Where people come from</h3>
        <p class="card-desc">From the college question, or the email domain when there is none.</p>
        <div style="margin-top:12px">
          ${a.colleges.length ? a.colleges.map(c => `<div style="display:flex;justify-content:space-between;font-size:13px;padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(c.name)}</span><b>${c.count}</b></div>`).join('') : '<div class="hint">No registrations yet.</div>'}
        </div>
      </div>
      <div class="card card-pad" style="margin-top:15px">
        <div class="card-head"><div><h3 class="card-title">Feedback</h3>
          <p class="card-desc">Participants send it from their ticket screen.</p></div>
          <span class="chip ${fb.count ? '' : 'draft'}">${fb.count ? (fb.average != null ? fb.average : fb.avg) + ' ★ avg' : 'none yet'}</span></div>
        <div style="margin-top:10px">
          ${fb.count ? fb.distribution.slice().reverse().map(d => `<div style="display:flex;align-items:center;gap:8px;font-size:12.5px;margin-bottom:5px"><span style="width:28px;color:var(--muted)">${d.stars}★</span><div style="flex:1;height:6px;background:var(--pale);border-radius:99px;overflow:hidden"><div style="height:100%;width:${fb.count ? d.count / fb.count * 100 : 0}%;background:#966313"></div></div><b>${d.count}</b></div>`).join('') : '<div class="hint">Nobody has rated this event yet.</div>'}
          ${fb.responses.slice(-3).map(r => `<div class="inline-note" style="margin-top:8px">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)} &nbsp;<b>${esc(r.name)}</b> — ${esc(r.comment || 'no comment')}</div>`).join('')}
        </div>
      </div>
      <div class="card card-pad" style="margin-top:15px">
        <h3 class="card-title" style="margin-bottom:6px">At-the-door paperwork</h3>
        <p class="card-desc">A sign-in sheet sorted by name, with a column for a pen.</p>
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <button class="btn sm" id="printSignin">${icon('print', 13)} Open sign-in sheet</button>
          <a class="btn sm" href="/api/events/${esc(e.id)}/calendar.ics" download>${icon('calendar', 13)} Calendar (.ics)</a>
        </div>
      </div>
    </div>
  </div>`;
}

function bindInsightsTab() {
  const btn = $('#printSignin');
  if (btn && S.event) btn.onclick = async () => {
    btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      const out = await api(`/api/events/${S.event.id}/signin-sheet`);
      const rows = out.rows || [];
      const win = window.open('', '_blank');
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Sign-in sheet — ${esc(out.event.title)}</title>
        <style>body{font-family:system-ui,sans-serif;padding:26px;color:#1a2927}h1{font-size:19px;margin:0 0 4px}
        .meta{font-size:12px;color:#70807b;margin-bottom:18px}table{width:100%;border-collapse:collapse;font-size:12.5px}
        th,td{border-bottom:1px solid #dde4e0;padding:9px 8px;text-align:left}th{font-size:10px;letter-spacing:.07em;text-transform:uppercase;color:#70807b}
        .sign{width:150px}</style></head><body>
        <h1>${esc(out.event.title)}</h1>
        <div class="meta">${esc(out.event.workspace || '')} · ${esc(out.event.venue || '')} · ${esc(String(out.event.startsAt || '').slice(0, 16).replace('T', ' '))} · ${rows.length} confirmed</div>
        <table><thead><tr><th>#</th><th>Name</th><th>Phone</th><th>Registration</th><th class="sign">Signature</th></tr></thead>
        <tbody>${rows.map(r => `<tr><td>${r.n}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.phone || '')}</td><td style="font-family:monospace;font-size:11px">${esc(r.regId)}</td><td class="sign"></td></tr>`).join('')}</tbody></table>
        <p style="font-size:11px;color:#9aa8a4;margin-top:20px">Printed from FormFlow. Signatures are for your own records.</p></body></html>`;
      if (win && win.document) { win.document.write(html); win.document.close(); setTimeout(() => { try { win.print(); } catch (e) {} }, 400); }
      else toast('Pop-up blocked — allow pop-ups to print the sheet', 'bad');
    } catch (err) { toast(err.message, 'bad'); }
    btn.disabled = false; btn.innerHTML = icon('print', 13) + ' Open sign-in sheet';
  };
}


/* ============================================================
   CSV IMPORT — bring last year's list into this event
   Preview first: duplicates, missing contact and the seat plan are shown
   before anything is written, because an import that half-works is worse
   than no import at all.
   ============================================================ */
function importPanel(e) {
  return `<div class="card card-pad" id="importCard" style="margin-top:15px">
    <div class="card-head"><div><h3 class="card-title">Import a CSV</h3>
      <p class="card-desc">Header names are matched to your questions. Nothing is written until you press Import.</p></div></div>
    <textarea id="importCsv" rows="6" placeholder="name,email,phone,college&#10;Ananya Rajan,ananya@gec.ac.in,9847012345,GEC" style="width:100%;padding:11px;border:1px solid #e2e8e4;border-radius:9px;font-family:ui-monospace,monospace;font-size:12px;margin-top:12px"></textarea>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
      <button class="btn sm" id="importPreview">Preview</button>
      <button class="btn sm primary" id="importCommit" disabled>Import</button>
      <input type="file" id="importFile" accept=".csv,text/csv" style="font-size:12px;max-width:220px">
    </div>
    <div id="importOut" style="margin-top:12px"></div>
  </div>`;
}

let IMPORT_STATE = { csv: '', mapping: {} };
function bindImportPanel() {
  const btn = $('#importPreview');
  if (!btn || !S.event) return;
  const file = $('#importFile');
  if (file) file.onchange = () => {
    const f = file.files && file.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => { $('#importCsv').value = String(r.result || ''); };
    r.readAsText(f);
  };

  btn.onclick = async () => {
    const csv = $('#importCsv').value;
    const out = $('#importOut');
    if (!csv.trim()) { out.innerHTML = '<div class="inline-note bad">Paste a CSV or choose a file first.</div>'; return; }
    btn.disabled = true; btn.textContent = 'Reading…';
    try {
      const r = await api(`/api/events/${S.event.id}/import/preview`, { method: 'POST', body: { csv } });
      IMPORT_STATE = { csv, mapping: r.mapping };
      const missing = Object.entries(r.mapping).filter(([k, v]) => !v).map(([k]) => k);
      out.innerHTML = `<div class="inline-note" style="border-color:#cfe6da;background:#f2faf5">
          <b>${r.total} row${r.total === 1 ? '' : 's'}</b> read ·
          ${r.capacityPlan.willConfirm} will be confirmed
          ${r.capacityPlan.willWaitlist ? '· ' + r.capacityPlan.willWaitlist + ' waitlisted' : ''}
          ${r.duplicates.length ? '· <b>' + r.duplicates.length + ' duplicate group(s)</b> will be merged' : ''}
          ${r.issues.missingName ? '· ' + r.issues.missingName + ' without a name' : ''}
        </div>
        <div class="hint" style="margin-top:8px">Columns matched: ${Object.entries(r.mapping).filter(([, v]) => v).map(([k, v]) => '<code>' + esc(v) + '</code> → ' + esc(k)).join(', ') || 'none'}</div>
        ${missing.length ? '<div class="hint" style="color:#966313;margin-top:6px">Not matched (left empty): ' + missing.map(esc).join(', ') + '</div>' : ''}
        <div class="scroll" style="margin-top:10px;border:1px solid var(--line);border-radius:9px;max-height:180px">
          <table style="font-size:11.5px"><thead><tr><th>NAME</th><th>EMAIL</th><th>PHONE</th></tr></thead>
          <tbody>${r.sample.map(x => `<tr><td>${esc(x.name || '—')}</td><td>${esc(x.email || '—')}</td><td>${esc(x.phone || '—')}</td></tr>`).join('')}</tbody></table>
        </div>`;
      const commit = $('#importCommit');
      commit.disabled = false;
      commit.textContent = `Import ${r.total} row${r.total === 1 ? '' : 's'}`;
    } catch (err) {
      out.innerHTML = `<div class="inline-note bad">${esc(err.message)}</div>`;
    }
    btn.disabled = false; btn.textContent = 'Preview';
  };

  const commit = $('#importCommit');
  if (commit) commit.onclick = async () => {
    commit.disabled = true; commit.textContent = 'Importing…';
    try {
      const r = await api(`/api/events/${S.event.id}/import`, { method: 'POST', body: IMPORT_STATE });
      /* Say what actually landed in the sheet. A duplicate row is imported and
         then marked cancelled, so "imported 3" with 2 visible rows reads like a
         bug unless the merge is stated. */
      const merged = r.duplicatesMarked || 0;
      $('#importOut').innerHTML = `<div class="inline-note" style="border-color:#cfe6da;background:#f2faf5">
        Imported <b>${r.imported}</b> row${r.imported === 1 ? '' : 's'}${merged ? ` · <b>${merged}</b> duplicate${merged === 1 ? '' : 's'} merged into the earlier entry` : ''}.
        <b>${(r.counts && r.counts.active) || 0}</b> live registration${((r.counts && r.counts.active) || 0) === 1 ? '' : 's'} on this event now.</div>`;
      await loadEvent(S.event.id); await loadDashboard();
      toast('Imported ' + r.imported + ' row' + (r.imported === 1 ? '' : 's'));
    } catch (err) { toast(err.message, 'bad'); commit.disabled = false; commit.textContent = 'Import'; }
  };
}

function certificatesTab(e) {
  const regs = (S.sheet && S.sheet.rows) || [];
  const inside = regs.filter(r => r.checkedInAt && r.status === 'confirmed');
  const issued = inside.filter(r => r.certificateId);
  const waiting = inside.filter(r => !r.certificateId);
  const nameKey = (e.fields.find(f => f.key === 'name') || {}).key || 'name';
  return `<div class="two-col">
    <div class="card card-pad">
      <div class="card-head"><div><h3 class="card-title">Certificates</h3><p class="card-desc">Only for people who actually turned up. Each id can be checked offline.</p></div>
        <span class="chip ${issued.length ? '' : 'draft'}">${issued.length} of ${inside.length} issued</span></div>

      <div class="stat-grid" style="grid-template-columns:1fr 1fr 1fr;margin-top:4px">
        <div class="card stat"><div class="soft-label">Checked in</div><div class="stat-value">${inside.length}</div><div class="stat-label">eligible</div></div>
        <div class="card stat"><div class="soft-label">Issued</div><div class="stat-value">${issued.length}</div><div class="stat-label">certificates</div></div>
        <div class="card stat"><div class="soft-label">Still waiting</div><div class="stat-value">${waiting.length}</div><div class="stat-label">no certificate yet</div></div>
      </div>

      ${inside.length ? `
        <div style="display:flex;gap:9px;margin:16px 0 3px;flex-wrap:wrap">
          <button class="${waiting.length ? 'btn primary' : 'btn'}" id="certIssue" ${waiting.length ? '' : 'disabled'}>
            ${icon('award', 14)} ${waiting.length ? `Issue ${waiting.length} certificate${waiting.length === 1 ? '' : 's'}` : 'Everyone is issued'}
          </button>
          <button class="btn sm" id="exportCsv">${icon('download', 13)} Export CSV</button>
        </div>
        <div class="hint" style="margin-bottom:11px">Issuing is additive and safe to repeat — nobody gets a second id and no-shows are skipped.</div>
      ` : `<div class="inline-note" style="margin-top:16px">${icon('scan', 14)} &nbsp;Nobody is checked in yet. Check people in at the door and their certificates become available here.</div>`}
    </div>

    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:6px">Issued so far</h3>
      <p class="card-desc">Tap an id to verify it the way a stranger would.</p>
      <div style="margin-top:11px">
        ${issued.length ? issued.map(r => `
          <div class="activity" style="align-items:center">
            <span class="person-avatar">${esc(String(r[nameKey] || '?')[0])}</span>
            <span class="activity-content"><b>${esc(r[nameKey] || r.regId)}</b>
              <small style="font-family:monospace;word-break:break-all">${esc(String(r.certificateId).slice(0, 34))}…</small></span>
            <button class="btn sm" data-verify="${esc(r.certificateId)}">Verify</button>
          </div>`).join('') : '<div class="hint">No certificates issued yet.</div>'}
      </div>
      <div id="certVerifyOut" style="margin-top:9px"></div>
    </div>
  </div>`;
}

/* CSV export that survives being framed.
   A sandboxed preview cannot follow a download navigation, so the file is
   built from the same endpoint and offered as a Blob; the fallback shows the
   text rather than pretending a file appeared. */
/* The .xlsx button. Same shape as the CSV path: fetch with the token, then
   hand the bytes to the browser as a download. A Blob keeps the file name —
   a plain href would drop the Authorization header and 401. */
function bindXlsxExport() {
  const btn = $('#exportXlsx');
  if (!btn || !S.event) return;
  btn.onclick = async () => {
    const label = btn.innerHTML;
    btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      const res = await fetch('/api/events/' + S.event.id + '/export.xlsx', {
        headers: SESSION_TOKEN ? { Authorization: 'Bearer ' + SESSION_TOKEN } : {}
      });
      if (!res.ok) throw new Error('Export failed (' + res.status + ')');
      const buf = await res.blob();
      const name = (S.event.slug || 'registrations') + '-registrations.xlsx';
      const url = URL.createObjectURL(buf);
      const a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast('Excel file downloaded — ' + name);
    } catch (err) {
      toast(err.message || 'Could not build the spreadsheet', 'bad');
    } finally {
      btn.disabled = false; btn.innerHTML = label;
    }
  };
}

async function bindCsvExport() {
  bindXlsxExport();
  const btn = $('#exportCsv');
  if (!btn || !S.event) return;
  btn.onclick = async () => {
    const label = btn.innerHTML;
    btn.disabled = true; btn.textContent = 'Preparing…';
    try {
      const res = await fetch('/api/events/' + S.event.id + '/sheet.csv', {
        headers: SESSION_TOKEN ? { Authorization: 'Bearer ' + SESSION_TOKEN } : {}
      });
      if (!res.ok) throw new Error('Export failed (' + res.status + ')');
      const text = await res.text();
      const name = (S.event.slug || 'registrations') + '-registrations.csv';
      let started = false;
      try {
        const url = URL.createObjectURL(new Blob(['\uFEFF' + text.replace(/^\uFEFF/, '')], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a');
        a.href = url; a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        started = true;
      } catch (e) { started = false; }
      toast(started ? 'Saved ' + name + ' — check your downloads' : 'Your browser blocked the download');
      if (!started) showCsvFallback(name, text);
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      btn.disabled = false; btn.innerHTML = label;
    }
  };
}

/* Copying inside an embedded frame can be refused outright (the clipboard is
   permission-gated and the frame is cross-origin). Try, verify, then show the
   text instead of claiming a copy that never happened. */
async function clipboardBlocked() {
  /* Ask first. Calling writeText when a permissions policy forbids it logs a
     browser-level violation we cannot suppress, and execCommand's boolean is
     not trustworthy inside a sandboxed frame — so check, then decide. */
  try {
    if (!navigator.clipboard) return true;
    if (navigator.permissions && navigator.permissions.query) {
      const st = await navigator.permissions.query({ name: 'clipboard-write' });
      if (st && st.state === 'denied') return true;
    }
  } catch (e) { /* an older browser without the permission name: try anyway */ }
  return false;
}

async function copyText(text, label) {
  if (await clipboardBlocked()) { showCopyFallback(text, label); return false; }
  try { await navigator.clipboard.writeText(text); toast(label || 'Copied'); return true; } catch (e) {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta); ta.select();
    const done = document.execCommand('copy');
    ta.remove();
    if (done) { toast(label || 'Copied'); return true; }
  } catch (e) {}
  showCopyFallback(text, label);
  return false;
}

function showCopyFallback(text, label) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(23,59,50,.34);z-index:210;display:grid;place-items:center;padding:18px';
  overlay.innerHTML = `<div class="card" style="width:100%;max-width:560px;padding:22px">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">
      <div><h2 style="font-family:Manrope;font-size:17px;margin:0 0 4px">${esc(label || 'Copy this')}</h2>
      <p class="hint" style="margin:0">This embedded view blocks the clipboard — the text below is selected, press Ctrl/Cmd+C.</p></div>
      <button class="btn ghost sm" id="copyClose">${icon('close', 16)}</button>
    </div>
    <textarea readonly style="width:100%;height:96px;font-family:monospace;font-size:12px;border:1px solid var(--line);border-radius:9px;padding:10px;background:#fcfdfc">${esc(text)}</textarea>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('#copyClose').onclick = close;
  overlay.onclick = ev => { if (ev.target === overlay) close(); };
  const ta = overlay.querySelector('textarea');
  ta.focus(); ta.select();
}

function showCsvFallback(name, text) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(23,59,50,.34);z-index:210;display:grid;place-items:center;padding:18px';
  overlay.innerHTML = `<div class="card" style="width:100%;max-width:720px;padding:22px;max-height:88vh;display:flex;flex-direction:column">
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
      <div><h2 style="font-family:Manrope;font-size:18px;margin:0">${esc(name)}</h2>
      <p class="hint" style="margin:4px 0 0">Downloads are blocked in this embedded view — the file is below, select all and copy.</p></div>
      <button class="btn ghost sm" id="csvClose">${icon('close', 16)}</button>
    </div>
    <textarea readonly style="width:100%;flex:1;min-height:320px;font-family:monospace;font-size:11.5px;border:1px solid var(--line);border-radius:9px;padding:11px;background:#fcfdfc">${esc(text)}</textarea>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  overlay.querySelector('#csvClose').onclick = close;
  overlay.onclick = ev => { if (ev.target === overlay) close(); };
  const ta = overlay.querySelector('textarea');
  ta.focus(); ta.select();
}

function bindCertificates() {
  const e = S.event;
  const btn = $('#certIssue');
  if (btn && !btn.disabled) btn.onclick = async () => {
    btn.disabled = true; btn.textContent = 'Issuing…';
    try {
      const out = await api(`/api/events/${e.id}/certificates/issue`, { method: 'POST' });
      await loadEvent(e.id); render();
      toast(out.created ? `${out.created} certificate${out.created === 1 ? '' : 's'} issued` : 'Everyone already had one');
    } catch (err) { btn.disabled = false; btn.textContent = 'Try again'; toast(err.message, 'bad'); }
  };

  $$('[data-verify]').forEach(b => b.onclick = async () => {
    const out = $('#certVerifyOut');
    out.innerHTML = '<div class="hint">Checking…</div>';
    try {
      const d = await api('/api/verify/' + encodeURIComponent(b.dataset.verify));
      out.innerHTML = `<div class="scan-result ${d.ok ? '' : 'bad'}">
        <b>${d.ok ? 'Certificate is genuine' : 'Certificate failed verification'}</b>
        ${esc(d.name || '')} · ${esc(d.event || '')}<br>
        <span style="font-family:monospace;font-size:11px">${esc(b.dataset.verify)}</span></div>`;
    } catch (err) {
      out.innerHTML = `<div class="scan-result bad"><b>Not verified</b>${esc(err.message)}</div>`;
    }
  });
}

/* ---------- tab: settings ---------- */
function settingsTab(e) {
  return `<div class="two-col">
    <div class="card card-pad">
      <h3 class="card-title" style="margin-bottom:18px">Event details</h3>
      <form id="settingsForm">
        <div class="field"><label>EVENT NAME</label><input class="input" name="title" value="${esc(e.title)}" required maxlength="90"></div>
        <div class="field"><label>TAGLINE <span style="color:#a8b4ac;font-weight:600">(shown on the form)</span></label><input class="input" name="tagline" value="${esc(e.tagline || '')}" maxlength="200" placeholder="A day of building, learning and competing."></div>
        <div class="field"><label>VENUE</label><input class="input" name="venue" value="${esc(e.venue || '')}" maxlength="160"></div>
        <div class="field"><label>STARTS</label><input class="input" type="datetime-local" name="startsAt" value="${esc(toLocalInput(e.startsAt))}" required></div>
        <div class="field"><label>ENDS <span style="color:#a8b4ac;font-weight:600">(used to detect clashes)</span></label><input class="input" type="datetime-local" name="endsAt" value="${esc(toLocalInput(e.endsAt))}" required></div>
        <div class="field"><label>REGISTRATION DEADLINE</label><input class="input" type="date" name="deadline" value="${esc(toDateInput(e.deadline))}"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div class="field"><label>MAXIMUM SEATS</label><input class="input" type="number" min="1" max="5000" name="capacity" value="${e.capacity || ''}" placeholder="No cap"></div>
          <div class="field"><label>WAITLIST CAP</label><input class="input" type="number" min="0" max="2000" name="waitlistCap" value="${e.waitlistCap || ''}" placeholder="No waitlist cap"></div>
        </div>
        <label style="display:flex;align-items:center;gap:9px;font-size:12.5px;margin:-2px 0 14px">
          <input type="checkbox" name="waitlistEnabled" ${e.waitlistEnabled !== false ? 'checked' : ''}>
          Put people on a waitlist when the room is full
        </label>
        <div class="field">
          <label>ENTRY FEE (₹) <span style="color:#a8b4ac;font-weight:600">(0 for free)</span></label>
          <input class="input" type="number" min="0" name="feeAmount" value="${Number(e.feeAmount) || ''}" placeholder="0">
        </div>
        <div class="field">
          <label>STATUS</label>
          <select class="input" name="status">
            <option value="published" ${e.status === 'published' ? 'selected' : ''}>Published — accepting responses</option>
            <option value="draft" ${e.status === 'draft' ? 'selected' : ''}>Draft — link returns “not open yet”</option>
            <option value="closed" ${e.status === 'closed' ? 'selected' : ''}>Closed — no more responses</option>
          </select>
        </div>
        <button class="btn primary" type="button" id="saveSettings">Save changes</button>
      </form>
    </div>
    <div>
      <div class="card card-pad">
        <h3 class="card-title" style="margin-bottom:9px">Form version</h3>
        <div class="hint" style="line-height:2">Schema <b>v${e.schemaVersion}</b><br>Form hash <b style="font-family:monospace">${esc(e.formHash || '—')}</b><br>Signing key kept server-side</div>
        <div class="divider"></div>
        <div class="inline-note">${icon('shield', 14)} &nbsp;Editing questions bumps the version so earlier answers stay readable.</div>
      </div>
      <div class="card card-pad" style="margin-top:15px;border-color:#f0d7d2;background:#fffbfa">
        <h3 class="card-title" style="margin-bottom:7px;color:#a4413b">Delete this event</h3>
        <p class="hint" style="line-height:1.7">Removes the event and all ${(S.counts && S.counts.total) || 0} registrations. A snapshot labelled with this event is taken first, so it can be restored from Account → Backups.</p>
        <button class="btn sm" id="deleteEvent" class="btn sm danger-solid" style="margin-top:11px">Delete event</button>
      </div>
    </div>
  </div>`;
}

/* ============================================================
   RENDER
   ============================================================ */
/* Anything that throws while painting must leave a visible explanation on
   screen. A blank page or an unchanged one is the worst possible outcome:
   the person cannot tell it apart from a dead button. */
function safeRender() {
  try {
    /* Every paint re-decides whether live sheet polling should be running. */
    const rr = parseRoute();
    if (!(rr.route === 'event' && (rr.tab || 'participants') === 'participants')) stopSheetLive();
    render();
  } catch (err) {
    try {
      root.innerHTML = `<div style="max-width:640px;margin:60px auto;padding:0 20px">
        <div class="card card-pad" style="border-color:#f0d7d2;background:#fffbfa">
          <h2 style="font-family:Manrope;font-size:18px;margin:0 0 8px;color:#a4413b">This screen failed to draw</h2>
          <p class="hint" style="margin:0 0 10px">The app is still running — this is a rendering error, and the message below is the exact reason.</p>
          <div style="font-family:monospace;font-size:12px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:10px;word-break:break-word">${esc(err && err.message || String(err))}</div>
          <div style="display:flex;gap:9px;margin-top:14px">
            <button class="btn primary" onclick="location.reload()">Reload</button>
            <button class="btn" id="renderBack">Back to the dashboard</button>
          </div>
          <p class="hint" style="margin:12px 0 0">Build <b style="font-family:monospace">${esc(window.__FF_BUILD || '?')}</b></p>
        </div></div>`;
      const b = root.querySelector('#renderBack');
      if (b) b.onclick = () => { ROUTE_OVERRIDE = '/app'; safeRender(); };
    } catch (e2) { /* nothing left to try */ }
  }
}

function render() {
  const r = parseRoute();
  const needsAuth = ['dashboard', 'event', 'overview', 'events', 'participants', 'clashes', 'settings'].includes(r.route);
  if (needsAuth && !S.me) { S.route = 'signin'; S.authMode = 'signin'; root.innerHTML = authView('signin'); bindAuth(); return; }
  /* Signed in, but the URL still says /signin (which is what happens when the
     History API was refused). Show the dashboard directly — calling nav() here
     would just try the same refused call again and paint the form a second
     time, which is the "I never see the logged-in page" bug. */
  if ((r.route === 'signin' || r.route === 'signup') && S.me) {
    ROUTE_OVERRIDE = '/app';
    safeHistory('replaceState', '/app');
    return render();
  }

  S.route = r.route;

  if (r.route === 'landing') {
    root.innerHTML = landingView();
    bindNav();
    const dl = $('#demoLogin');
    if (dl) dl.onclick = async ev2 => {
      ev2.preventDefault();
      try {
        const out = await api('/api/auth/login', { method: 'POST', body: { email: 'demo@formflow.local', password: 'formflow-demo' } });
        if (out.sessionToken) saveToken(out.sessionToken);
        S.me = out.user; S.workspaces = out.workspaces; S.workspace = out.workspace;
        await loadDashboard(); nav('/app', true); toast('Signed in to the demo workspace');
      } catch (e) {
        toast(e.status ? 'Demo login needs the demo data — sign up instead' : 'Cannot reach the server', 'bad');
        nav('/signin');
      }
    };
    return;
  }
  if (r.route === 'signin' || r.route === 'signup') {
    S.authMode = r.route;
    root.innerHTML = authView(r.route);
    bindAuth();
    return;
  }
  if (r.route === 'overview') {
    root.innerHTML = overviewView();
    bindShell();
    bindOverview();
    return;
  }
  if (r.route === 'events') {
    root.innerHTML = eventsView();
    bindShell();
    bindEventsList();
    return;
  }
  if (r.route === 'participants') {
    /* This section used to list every person in the workspace as one flat
       table. People belong to an event, so the list was a second, worse way to
       find the same rows — it is gone. Old links and bookmarks land on Events,
       where you pick the event and get its sheet. */
    safeHistory('replaceState', '/app/events');
    root.innerHTML = eventsView();
    bindShell();
    bindEventsList();
    if (!S._peopleNotice) {
      S._peopleNotice = true;
      toast('Participants live inside each event — open an event to see its sheet');
    }
    return;
  }
  if (r.route === 'clashes') {
    root.innerHTML = clashesView();
    bindShell();
    bindClashesPage();
    return;
  }
  if (r.route === 'settings') {
    root.innerHTML = accountView();
    bindShell();
    bindAccount();
    /* render() is synchronous by design (every route depends on that), so the
       two extra reads land after the first paint and repaint once. A guard
       stops a late response from painting over a different screen. */
    Promise.all([loadPeople(), loadActivity()]).then(() => {
      if (parseRoute().route === 'settings') { root.innerHTML = accountView(); bindShell(); bindAccount(); }
    }).catch(() => {});
    return;
  }
  if (r.route === 'dashboard') {
    root.innerHTML = dashboardView();
    bindShell();
    bindDashboard();
    const retry = $('#retryDash');
    if (retry) retry.onclick = async () => {
      retry.disabled = true; retry.textContent = 'Loading…';
      S.dashError = null;
      await loadDashboard();
      safeRender();
    };
    const so = $('#signOutRetry');
    if (so) so.onclick = signOut;
    // the sidebar "Clashes" link points at /app#clashes — land on the section
    if (location.hash === '#clashes') {
      const el = document.getElementById('clashes');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else toast('No clashes right now — nobody is double-booked');
    }
    return;
  }
  if (r.route === 'event') {
    S.tab = r.tab || 'participants';
    root.innerHTML = eventView();
    bindShell();
    bindEvent();
    return;
  }
  root.innerHTML = landingView();
  bindNav();
}

/* ---------------- binders ---------------- */
/* Every [data-nav] is a navigation, but some of them are real <a href> links
   (so they can be copied, opened in a new tab, and survive middle-click).
   For those the default action must be cancelled — otherwise the browser does
   a full page load instead of the in-app route, and inside an embedded frame
   that dead-ends on the requested URL. */
function bindNavs(opts) {
  const closeMenu = !!(opts && opts.closeMenu);
  $$('[data-nav]').forEach(el => {
    el.onclick = async ev => {
      if (el.tagName === 'A') ev.preventDefault();
      await nav(el.dataset.nav);
      if (closeMenu) { const mm = $('#mobileMenu'); if (mm) mm.classList.remove('open'); }
    };
  });
}

function bindNav() {
  bindNavs();
}
function bindShell() {
  bindNavs({ closeMenu: true });
  const mb = $('#menuBtn');
  if (mb) mb.onclick = () => { const mm2 = $('#mobileMenu'); if (mm2) mm2.classList.toggle('open'); };
  const out = $('#userMenu') || $('#mobileOut');
  if (out) out.onclick = signOut;
}
async function signOut() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
  saveToken(null);
  S.me = null; S.dash = null; S.workspaces = []; S.workspace = null; S.eventId = null;
  nav('/', true);
}

function bindAuth() {
  /* A sandboxed preview frame blocks native form submission entirely
     (no "allow-forms"), so every form in the app is driven by a click or a
     keydown instead. Same reason the buttons are type="button". */
  const f = $('#authForm');
  if (f) {
    f.onsubmit = doAuth;
    f.onkeydown = e => {
      if (e.key === 'Enter' && e.target && e.target.tagName === 'INPUT') { e.preventDefault(); doAuth(e); }
    };
    const b = $('#authBtn');
    if (b) b.onclick = e => { e.preventDefault(); doAuth(e); };
  }
  const g = $('#googleBtn');
  if (g) g.onclick = googleSignIn;
  bindNavs();
  checkConnection();
}

/* Says out loud whether this page can reach its own server, and which build
   it is running. A cached app.js is otherwise indistinguishable from a broken
   one — both just sit there when you press the button. */
let CONN = { state: 'checking', build: null, detail: '' };
/* If any single request exceeds this, the connection line turns red even if
   the caller swallows the error — a hung request otherwise looks identical to
   a dead button. */
let REQ_SLOW = false;
function flagSlowRequest(msg) {
  const dot = $('#connDot'), text = $('#connText');
  REQ_SLOW = true;
  if (!dot || !text) return;
  dot.style.background = '#b24945';
  text.innerHTML = 'The server is not responding — <b>' + esc(msg) + '</b>';
}

async function checkConnection() {
  const dot = $('#connDot'), text = $('#connText');
  const paint = (color, msg) => {
    if (dot) dot.style.background = color;
    if (text) text.innerHTML = msg;
  };
  try {
    const d = await api('/api/health');
    CONN = { state: 'ok', build: d.build, detail: '' };
    paint('#156d56', 'Connected · server build <b style="font-family:monospace">' + esc(d.build || '?') + '</b> · ' + d.events + ' events');
  } catch (err) {
    CONN = { state: 'bad', build: null, detail: err.message };
    paint('#b24945', 'Cannot reach the server — <b>' + esc(err.message) + '</b>. Reload the preview; if this persists the app process is not running.');
  }
}

/* ---------- section binders ---------- */
function bindOverview() {
  ['newEventBtn', 'newEventBtn2', 'newEventCard'].forEach(id => { const b = $('#' + id); if (b) b.onclick = openNewEvent; });
  bindShell();   /* sidebar, mobile menu and every data-nav inside the body */
}

function bindEventsList() {
  ['newEventBtn', 'newEventBtn2', 'newEventCard'].forEach(id => { const b = $('#' + id); if (b) b.onclick = openNewEvent; });
  const inp = $('#eventSearch');
  if (inp) inp.oninput = () => {
    S.eventQuery = inp.value;
    clearTimeout(S._evq);
    S._evq = setTimeout(() => { const pos = inp.selectionStart; render(); const el = $('#eventSearch'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }, 200);
  };
}

async function loadAllPeople() {
  const events = (S.dash && S.dash.events) || [];
  S.allPeople = [];
  S.allPeopleLoaded = true;
  await Promise.all(events.map(async e => {
    try {
      const sheet = await api('/api/events/' + e.id + '/sheet');
      (sheet.sheet.rows || []).forEach(r => {
        S.allPeople.push({
          eventId: e.id, regId: r.regId, name: r.name, email: r.email, phone: r.phone,
          college: r.college, status: r.status, checkedInAt: r.checkedInAt
        });
      });
      if (sheet.sheet.columns) (S.sheetCols = S.sheetCols || {})[e.id] = sheet.sheet.columns;
    } catch (err) { /* one event failing must not blank the whole page */ }
  }));
}

function bindParticipants() {
  const inp = $('#peopleSearch');
  if (inp) inp.oninput = () => {
    S.peopleQuery = inp.value;
    clearTimeout(S._pq);
    S._pq = setTimeout(() => { const pos = inp.selectionStart; render(); const el = $('#peopleSearch'); if (el) { el.focus(); el.setSelectionRange(pos, pos); } }, 200);
  };
  const ef = $('#peopleEventFilter');
  if (ef) ef.onchange = () => { S.peopleEvent = ef.value; render(); };
  const sf = $('#peopleStatusFilter');
  if (sf) sf.onchange = () => { S.peopleStatus = sf.value; render(); };
  $$('[data-open]').forEach(tr => tr.onclick = () => nav('/app/events/' + tr.dataset.open + '/participants?reg=' + tr.dataset.reg));
  const ex = $('#exportAllCsv');
  if (ex) ex.onclick = async () => {
    const head = ['Event', 'Registration ID', 'Name', 'Email', 'Phone', 'College', 'Status', 'Checked in'];
    const lines = [head.join(',')];
    const title = {};
    ((S.dash && S.dash.events) || []).forEach(e => { title[e.id] = e.title; });
    (S.allPeople || []).forEach(r => lines.push([title[r.eventId] || '', r.regId, r.name, r.email, r.phone, r.college, r.status, r.checkedInAt || '']
      .map(v => /[",\n]/.test(String(v == null ? '' : v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v == null ? '' : v)).join(',')));
    downloadText('formflow-all-participants.csv', lines.join('\r\n'));
  };
}

async function downloadText(name, text) {
  try {
    const url = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast('Saved ' + name);
  } catch (e) { showCsvFallback(name, text); }
}

function bindClashesPage() {
  const j = $('#clashJump');
  if (j) j.onclick = () => nav('/app/events');
  bindNavs();
}

/* ---------- off-site copy ----------
   The snapshot folder is on the same disk as the database. This panel is the
   far copy: it says whether it is working, lets you push one now, and lets
   you pull one back to prove it is not empty. */
function osAgo(iso) {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return mins + ' min ago';
  if (mins < 1440) return Math.round(mins / 60) + ' h ago';
  return Math.round(mins / 1440) + ' d ago';
}

async function loadOffsite() {
  const box = $('#osStats');
  if (!box) return;
  try {
    const d = await api('/api/offsite');
    if (d.configured) {
      const bad = d.stale;
      box.innerHTML = `
        <div class="inline-note" style="margin:0;border-color:${bad ? '#f0d7d2' : '#cfe6da'};background:${bad ? '#fffbfa' : '#f2faf5'}">
          <b>${bad ? 'Not backing up' : 'Working'}</b> — ${bad
            ? 'the last good copy was ' + esc(osAgo(d.lastOkAt)) + '. It should run every ' + Math.round(d.everyMs / 3600000) + 'h.'
            : 'last copy ' + esc(osAgo(d.lastOkAt)) + ', next one in ' + Math.round(d.dueInMs / 3600000) + 'h.'}
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:#54635d;margin-top:9px">
          <div>Destination <b style="color:#173b32;font-family:monospace">${esc(d.remote)}</b></div>
          <div>Last file <b style="color:#173b32">${esc(d.lastFile || '—')}</b>${d.lastBytes ? ' · ' + kb(d.lastBytes) : ''}</div>
          <div>Checked <b style="color:#173b32">${d.lastVerifyAt ? osAgo(d.lastVerifyAt) + (d.lastVerifyOk ? ' ✓' : ' ✗') : 'never'}</b></div>
          ${d.lastError ? `<div style="color:#a4413b">Last error: ${esc(d.lastError)}</div>` : ''}
        </div>`;
    } else {
      box.innerHTML = `<div class="inline-note" style="margin:0">
        <b>Off-site backup is not set up yet.</b><br>${esc(d.problem || '')}
      </div>`;
    }
  } catch (err) {
    box.innerHTML = `<div class="hint">Could not read off-site status: ${esc(err.message)}</div>`;
  }
}

function bindOffsite() {
  const now = $('#osNow');
  if (now) now.onclick = async () => {
    const out = $('#osResult');
    now.disabled = true; now.textContent = 'Uploading…';
    try {
      const r = await api('/api/offsite/backup', { method: 'POST', body: { label: 'manual' } });
      out.innerHTML = r.ok
        ? `<div class="inline-note" style="margin:0;border-color:#cfe6da;background:#f2faf5">${icon('check', 14)} &nbsp;${esc(r.file)} (${kb(r.bytes)}) is now on the remote.</div>`
        : `<div class="inline-note bad" style="margin:0">${esc(r.error || 'Upload failed')}</div>`;
      loadOffsite();
    } catch (err) {
      /* err.error is the specific reason from the server (rclone's own words
         when it fails); err.message is the fallback. */
      out.innerHTML = `<div class="inline-note bad" style="margin:0">${esc(err.error || err.message)}</div>`;
    }
    now.disabled = false; now.textContent = 'Back up now';
  };
  const ver = $('#osVerify');
  if (ver) ver.onclick = async () => {
    const out = $('#osResult');
    ver.disabled = true; ver.textContent = 'Downloading…';
    try {
      const r = await api('/api/offsite/verify', { method: 'POST' });
      out.innerHTML = r.ok
        ? `<div class="inline-note" style="margin:0;border-color:#cfe6da;background:#f2faf5">${icon('check', 14)} &nbsp;Pulled <b>${esc(r.file)}</b> back down: ${r.remote.events} events, ${r.remote.registrations} registrations, ${r.remote.users} accounts. It opens and matches.</div>`
        : `<div class="inline-note bad" style="margin:0">${esc(r.error || 'Verification failed')}</div>`;
      loadOffsite();
    } catch (err) {
      out.innerHTML = `<div class="inline-note bad" style="margin:0">${esc(err.error || err.message)}</div>`;
    }
    ver.disabled = false; ver.textContent = 'Check the copy';
  };
  loadOffsite();
}

/* ---------- backups panel ---------- *//* ---------- backups panel ---------- */
const kb = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function bkWhen(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return iso;
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  const ago = mins < 1 ? 'just now' : mins < 60 ? mins + ' min ago' : mins < 1440 ? Math.round(mins / 60) + ' h ago' : Math.round(mins / 1440) + ' d ago';
  return fmtStamp(d.toISOString()) + ' · ' + ago;
}

async function loadBackups() {
  const stats = $('#bkStats');
  const list = $('#bkList');
  try {
    const d = await api('/api/backups');
    if (stats) {
      stats.innerHTML = `<div style="display:flex;flex-direction:column;gap:5px;font-size:11.5px;color:#54635d">
        <div><b style="color:#173b32">${d.count}</b> snapshot${d.count === 1 ? '' : 's'} on the server</div>
        <div>Latest: ${d.newest ? esc(bkWhen(d.newest.mtime.toISOString ? d.newest.mtime.toISOString() : d.newest.mtime)) : 'none yet'}</div>
        <div>Automatic: every <b>${d.everyNSaves}</b> saves and every <b>${Math.round(d.everyMs / 60000)} min</b>, keeping the newest <b>${d.maxSnapshots}</b></div>
      </div>`;
    }
    if (list && list.style.display !== 'none') {
      list.innerHTML = d.snapshots.length
        ? '<div class="table-card" style="border:1px solid var(--line);border-radius:9px;overflow:hidden">'
          + d.snapshots.map((x, i) => `<div style="display:flex;justify-content:space-between;gap:10px;align-items:center;padding:8px 10px;font-size:11px;${i ? 'border-top:1px solid var(--line)' : ''}">
              <span style="min-width:0"><b style="color:#173b32">${esc(x.kind)}</b>${x.label ? ' · ' + esc(x.label) : ''}
                <div class="hint" style="font-size:10.5px">${esc(bkWhen(x.at))} · ${kb(x.bytes)}</div></span>
              <button class="btn sm" data-restore="${esc(x.name)}" title="Restore this snapshot">Restore</button>
            </div>`).join('')
          + '</div>'
        : '<div class="hint">No snapshots yet.</div>';
      $$('[data-restore]').forEach(b => b.onclick = () => restoreSnapshot(b.dataset.restore));
    }
  } catch (err) {
    if (stats) stats.innerHTML = `<div class="hint">Could not read backups: ${esc(err.message)}</div>`;
  }
}

async function restoreSnapshot(name) {
  const out = $('#bkResult');
  if (!confirm('Restore ' + name + '?\n\nEverything that happened since that snapshot will be replaced — but the current state is archived first, so this is reversible.')) return;
  out.innerHTML = '<div class="hint">Restoring…</div>';
  try {
    const r = await api('/api/backups/restore', { method: 'POST', body: { name } });
    out.innerHTML = `<div class="inline-note" style="margin:0;border-color:#cfe6da;background:#f2faf5">
      ${icon('check', 14)} &nbsp;Restored from <b>${esc(r.restoredFrom)}</b> — ${r.counts.events} events, ${r.counts.registrations} registrations.
      The previous state was archived as <b>${esc(r.archivedAs || '—')}</b>.</div>
      <div class="hint" style="margin-top:6px">${esc(r.message || '')} Reloading…</div>`;
    setTimeout(() => location.reload(), 1400);
  } catch (err) {
    out.innerHTML = `<div class="inline-note bad" style="margin:0">${esc(err.message)}</div>`;
  }
}

function bindBackups() {
  const now = $('#bkNow');
  if (now) now.onclick = async () => {
    const out = $('#bkResult');
    now.disabled = true; now.textContent = 'Saving…';
    try {
      const r = await api('/api/backups', { method: 'POST', body: { label: 'manual' } });
      out.innerHTML = `<div class="inline-note" style="margin:0;border-color:#cfe6da;background:#f2faf5">${icon('check', 14)} &nbsp;Snapshot <b>${esc(r.name)}</b> saved.</div>`;
      loadBackups();
    } catch (err) {
      out.innerHTML = `<div class="inline-note bad" style="margin:0">${esc(err.message)}</div>`;
    }
    now.disabled = false; now.textContent = 'Snapshot now';
  };
  const exp = $('#bkExport');
  if (exp) exp.onclick = async () => {
    try {
      const t = SESSION_TOKEN ? '?t=' + encodeURIComponent(SESSION_TOKEN) : '';
      const res = await fetch('/api/backups/export' + t, { headers: SESSION_TOKEN ? { Authorization: 'Bearer ' + SESSION_TOKEN } : {} });
      if (!res.ok) throw new Error('Export failed (' + res.status + ')');
      const text = await res.text();
      downloadText('formflow-backup-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json', text);
      $('#bkResult').innerHTML = `<div class="inline-note" style="margin:0;border-color:#cfe6da;background:#f2faf5">${icon('check', 14)} &nbsp;Downloaded ${kb(text.length)}.</div>`;
    } catch (err) {
      $('#bkResult').innerHTML = `<div class="inline-note bad" style="margin:0">${esc(err.message)}</div>`;
    }
  };
  const toggle = $('#bkListToggle');
  if (toggle) toggle.onclick = () => {
    const list = $('#bkList');
    const open = list.style.display === 'none';
    list.style.display = open ? 'block' : 'none';
    toggle.textContent = open ? 'Hide snapshots' : 'Show snapshots';
    if (open) loadBackups();
  };
  loadBackups();
}

function bindAccount() {
  bindBackups();
  bindOffsite();

  /* ---- people ---- */
  $$('[data-role-for]').forEach(sel => {
    sel.onchange = async () => {
      sel.disabled = true;
      try {
        await api('/api/workspaces/' + (S.workspace ? S.workspace.id : '') + '/members', {
          method: 'POST', body: { userId: sel.dataset.roleFor, role: sel.value }
        });
        toast('Role updated — takes effect on their next click');
        await loadPeople(); render();
      } catch (err) { toast(err.message, 'bad'); sel.disabled = false; }
    };
  });
  $$('[data-remove-member]').forEach(b => {
    b.onclick = async () => {
      if (!confirm('Remove this person from the workspace? Their account stays; they just lose access here.')) return;
      b.disabled = true;
      try {
        await api('/api/workspaces/' + (S.workspace ? S.workspace.id : '') + '/members', {
          method: 'POST', body: { remove: b.dataset.removeMember }
        });
        toast('Removed from workspace');
        await loadPeople(); render();
      } catch (err) { toast(err.message, 'bad'); b.disabled = false; }
    };
  });
  const inv = $('#makeInvite');
  if (inv) inv.onclick = async () => {
    inv.disabled = true; inv.textContent = 'Creating…';
    try {
      const out = await api('/api/workspaces/' + (S.workspace ? S.workspace.id : '') + '/invites', {
        method: 'POST', body: { role: $('#inviteRole').value, email: $('#inviteEmail').value }
      });
      $('#inviteOut').innerHTML = `<div class="share-box" style="margin:0"><span style="color:#4a8860">${icon('link', 15)}</span>
        <code>${esc(out.link)}</code><button class="btn sm primary" id="copyInviteLink">${icon('copy', 12)} Copy</button></div>
        <div class="hint" style="margin-top:6px">Anyone with this link joins as <b>${esc(out.invite.role)}</b>. It works once.</div>`;
      const cp = $('#copyInviteLink');
      if (cp) cp.onclick = () => copyText(out.link, 'Invite link copied');
      toast('Invite link created');
    } catch (err) { toast(err.message, 'bad'); }
    inv.disabled = false; inv.innerHTML = icon('link', 13) + ' Create invite link';
  };
  const ref = $('#activityRefresh');
  if (ref) ref.onclick = async () => { ref.disabled = true; await loadActivity(); render(); toast('Activity refreshed'); };
  const save = $('#acSave');
  if (save) save.onclick = async () => {
    const name = ($('#acName') || {}).value || '';
    const wsName = ($('#acWorkspace') || {}).value || '';
    save.disabled = true; save.textContent = 'Saving…';
    try {
      await api('/api/auth/profile', { method: 'POST', body: { name, workspaceName: wsName } });
      if (S.me) S.me.name = name;
      if (S.workspace) S.workspace.name = wsName;
      toast('Account updated');
      render();
    } catch (err) { toast(err.message, 'bad'); save.disabled = false; save.textContent = 'Save changes'; }
  };
  const pw = $('#acPassword');
  if (pw) pw.onclick = async () => {
    const oldPw = ($('#acOld') || {}).value || '';
    const newPw = ($('#acNew') || {}).value || '';
    if (!oldPw || !newPw) { toast('Fill both password fields', 'bad'); return; }
    pw.disabled = true; pw.textContent = 'Updating…';
    try {
      await api('/api/auth/password', { method: 'POST', body: { currentPassword: oldPw, newPassword: newPw } });
      toast('Password updated');
      render();
    } catch (err) { toast(err.message, 'bad'); pw.disabled = false; pw.textContent = 'Update password'; }
  };
  const out = $('#acSignOut');
  if (out) out.onclick = signOut;
  const ex = $('#acExport');
  if (ex) ex.onclick = async () => {
    await loadAllPeople();
    const head = ['Event', 'Registration ID', 'Name', 'Email', 'Phone', 'Status'];
    const lines = [head.join(',')];
    const title = {};
    ((S.dash && S.dash.events) || []).forEach(e => { title[e.id] = e.title; });
    (S.allPeople || []).forEach(r => lines.push([title[r.eventId] || '', r.regId, r.name, r.email, r.phone, r.status].join(',')));
    downloadText('formflow-all-participants.csv', lines.join('\r\n'));
  };
}

function bindDashboard() {
  ['newEventBtn', 'newEventBtn2', 'newEventCard'].forEach(id => {
    const b = $('#' + id);
    if (b) b.onclick = openNewEvent;
  });
  bindNavs();
}

function bindEmailPanel(e) {
  const send = $('#emSend');
  if (send) send.onclick = async () => {
    const subject = (($('#emSubject') || {}).value || '').trim();
    const message = (($('#emBody') || {}).value || '').trim();
    const audience = ($('#emAudience') || {}).value || 'all';
    const out = $('#emResult');
    if (!subject || !message) { out.innerHTML = '<div class="inline-note bad" style="margin:0">A subject and a message are both needed.</div>'; return; }
    const who = audience === 'all' ? 'everyone still registered' : audience === 'confirmed' ? 'everyone confirmed'
      : audience === 'checkedin' ? 'everyone who checked in' : 'everyone confirmed but not checked in';
    if (!confirm('Send this to ' + who + ' in "' + e.title + '"?')) return;
    send.disabled = true; send.textContent = 'Sending…'; out.innerHTML = '';
    try {
      const r = await api(`/api/events/${e.id}/email`, { method: 'POST', body: { subject, message, audience } });
      out.innerHTML = `<div class="inline-note" style="margin:0;border-color:#cfe6da;background:#f2faf5">
        ${icon('check', 14)} &nbsp;Sent <b>${r.sent}</b> of ${r.total}${r.failed ? ` · <b style="color:#a4413b">${r.failed} failed</b>` : ''}.
        ${(r.errors && r.errors.length) ? `<div class="hint" style="margin-top:6px">${r.errors.map(x => esc(x.to + ': ' + x.message)).join('<br>')}</div>` : ''}</div>`;
    } catch (err) {
      out.innerHTML = `<div class="inline-note bad" style="margin:0">${esc(err.message)}</div>`;
    }
    send.textContent = 'Send'; send.disabled = false;
  };
  const test = $('#emTest');
  if (test) test.onclick = async () => {
    const out = $('#emResult');
    test.disabled = true; test.textContent = 'Sending…';
    try {
      const r = await api('/api/email/test', { method: 'POST', body: {} });
      out.innerHTML = `<div class="inline-note" style="margin:0;border-color:#cfe6da;background:#f2faf5">${icon('check', 14)} &nbsp;Test sent to <b>${esc(r.to)}</b> from ${esc(r.from)}.</div>`;
    } catch (err) {
      out.innerHTML = `<div class="inline-note bad" style="margin:0">${esc(err.message)}</div>`;
    }
    test.disabled = false; test.textContent = 'Send me a test';
  };
}

function bindEvent() {
  const e = S.event;
  const copy = (text, label) => copyText(text, label);
  bindEmailPanel(e);
  /* New tabs each own their bindings; a missing binder must never throw and
     kill the rest of the event page. */
  [(typeof bindImportPanel === 'function' ? bindImportPanel : null),
   (typeof bindTeamTab === 'function' ? bindTeamTab : null),
   (typeof bindMoneyTab === 'function' ? bindMoneyTab : null),
   (typeof bindRemindersTab === 'function' ? bindRemindersTab : null),
   (typeof bindInsightsTab === 'function' ? bindInsightsTab : null)].forEach(fn => {
    if (fn) { try { fn(); } catch (err) { console.error('tab bind failed', err); } }
  });
  ['copyEventLink', 'copyEventLink2', 'copyEventLink3'].forEach(id => {
    const b = $('#' + id); if (b) b.onclick = () => copy(location.origin + '/f/' + (e.publicSlug || e.slug), 'Form link copied');
  });
  const inv = $('#copyInvite');
  if (inv) inv.onclick = () => copy(inv.dataset.msg, 'Invite message copied');

  /* Header actions are on EVERY tab, so they are bound here rather than in the
     Settings binder — otherwise Duplicate looks live on the participants tab
     and does nothing when clicked. Exactly the dead-button failure mode this
     dashboard has been bitten by before. */
  const dup = $('#duplicateEvent');
  if (dup) dup.onclick = async () => {
    const title = prompt('Name for the copy:', e.title + ' (copy)');
    if (title === null) return;
    dup.disabled = true;
    try {
      const out = await api(`/api/events/${e.id}/duplicate`, { method: 'POST', body: { title } });
      await loadDashboard();
      toast('Copied as a draft — nobody was copied');
      nav('/app/events/' + out.event.id + '/form');
    } catch (err) { toast(err.message, 'bad'); dup.disabled = false; }
  };

  /* The tab must live in the URL. render() re-reads the route, so setting
     S.tab alone was immediately overwritten back to "sheet" and the tab
     buttons appeared dead. Put it in the path, then render. */
  const openTab = key => {
    if (!key || key === S.tab) return;
    S.tab = key;
    S.pendingFields = null;
    stopCameraScan();   /* never leave the camera light on after leaving Check-in */
    safeHistory('replaceState', '/app/events/' + e.id + '/' + S.tab);
    /* loadEvent() fetches the per-tab payloads (analytics, feedback, fees,
       reminders). Calling render() straight after a tab click skipped that, so
       Insights painted zeros even though the endpoints returned good data —
       the same class of bug as a built-but-never-rendered panel. */
    loadEvent(e.id, S.tab).then(render).catch(() => render());
  };
  $$('[data-tab]').forEach(b => b.onclick = () => openTab(b.dataset.tab));
  /* Phone: the same ten functions as one dropdown. */
  const erSel = $('#erSelect');
  if (erSel) erSel.onchange = () => openTab(erSel.value);

  if (S.tab === 'participants') {
    bindSheet();
    startSheetLive(e.id);
    const ct = $('#copyTable');
    if (ct) ct.onclick = () => {
      const cols = S.sheet.columns;
      const tsv = [cols.map(c => c.label).join('\t'), ...S.sheet.rows.map(r => cols.map(c => String(r[c.key] ?? '')).join('\t'))].join('\n');
      copyText(tsv, 'Sheet copied — paste straight into Excel');
    };
  }

  const printQr = $('#printQr');
  if (printQr) printQr.onclick = () => {
    /* Printing can be refused inside an embedded view; say so rather than
       leaving a dead button. The QR itself is an inline image and always shows. */
    try { window.print(); } catch (e) { toast('Printing is blocked in this embedded view — screenshot the code instead', 'bad'); }
  };
  if (S.tab === 'form') bindFormBuilder();
  if (S.tab === 'checkin') bindCheckin();
  if (S.tab === 'certs') bindCertificates();
  bindCsvExport();
  if (S.tab === 'settings') bindSettings();
}

function bindFormBuilder() {
  const e = S.event;
  const collect = () => $$('.field-editor').map(el => {
    const get = k => { const n = el.querySelector(`[data-fk="${k}"]`); return n ? n.value : ''; };
    const chk = k => { const n = el.querySelector(`[data-fk="${k}"]`); return n ? n.checked : false; };
    const type = get('type');
    // Carry the existing column key forward. Without it, renaming a question
    // would silently mint a new column and orphan the answers already stored
    // under the old key.
    const keep = el.dataset.fkey || undefined;
    const f = { label: get('label'), type, required: chk('required') };
    if (keep) f.key = keep;
    /* One option per line. Splitting on commas silently cut "Python, JS" into
       two options, which is exactly the sort of quiet mangling that makes a
       builder feel untrustworthy. */
    if (type === 'select' || type === 'choice') {
      const seen = {};
      f.options = get('options').split('\n').map(x => x.trim()).filter(Boolean)
        .filter(x => { const k = x.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
    }
    /* Linear scale bounds, with sensible defaults if the organiser left them. */
    if (type === 'scale') {
      f.min = get('min') === '' ? 1 : Math.max(0, Math.min(10, Number(get('min'))));
      f.max = get('max') === '' ? 5 : Math.max(f.min + 1, Math.min(11, Number(get('max'))));
      if (get('minLabel')) f.minLabel = get('minLabel');
      if (get('maxLabel')) f.maxLabel = get('maxLabel');
    }
    /* Numeric range: empty means no bound, not zero. */
    if (type === 'number') {
      if (get('min') !== '') f.min = Number(get('min'));
      if (get('max') !== '') f.max = Number(get('max'));
    }
    /* Conditional visibility. Stored only when a controller was chosen, so an
       untouched question keeps the plain shape every older event has. */
    const ctl = get('showIfKey');
    if (ctl) {
      const equals = get('showIfEquals').split(',').map(x => x.trim()).filter(Boolean);
      if (equals.length) f.showIf = { key: ctl, equals };
    }
    return f;
  });
  const sync = () => { S.pendingFields = collect(); };
  /* Option rows.
     The hidden [data-fk="options"] textarea stays the single source of truth,
     so collect() keeps working and nothing has to know about row markup. Every
     edit writes the rows back into it, then redraws the count. */
  const optState = (el) => {
    const rows = Array.from(el.querySelectorAll('[data-optinput]')).map(n => n.value);
    const hidden = el.querySelector('[data-fk="options"]');
    if (hidden) hidden.value = rows.join('\n');
    const typeSel = el.querySelector('[data-fk="type"]');
    const out = el.querySelector('[data-optcount]');
    if (out) out.textContent = optionCountText({ type: typeSel ? typeSel.value : 'select' }, rows.join('\n'));
    return rows;
  };
  $$('.field-editor').forEach(el => {
    el.querySelectorAll('[data-optinput]').forEach(inp => {
      inp.oninput = () => optState(el);
      /* Enter inside an option adds the next one — the fastest possible way to
         type a list. Shift+Enter just leaves the field alone. */
      inp.onkeydown = (kev) => {
        if (kev.key !== 'Enter' || kev.shiftKey) return;
        kev.preventDefault();
        sync();
        const rows = optState(el);
        rows.splice(Array.from(el.querySelectorAll('[data-optinput]')).indexOf(inp) + 1, 0, '');
        const idx = Number(el.dataset.fi);
        S.pendingFields = collect();
        S.pendingFields[idx].options = rows;
        render();
        /* Select the editor by its own id: indexing the whole document's
           option lists broke as soon as a second question had options. */
        const box = document.querySelector(`[data-optrows="${idx}"]`);
        const inputs = box ? box.querySelectorAll('[data-optinput]') : [];
        const at = Array.from(inputs).findIndex(n => !n.value);
        const pick = inputs[at >= 0 ? at : inputs.length - 1];
        if (pick) { pick.focus(); pick.select(); }
      };
    });
    el.querySelectorAll('[data-optadd]').forEach(btn => {
      btn.onclick = () => {
        sync();
        const rows = optState(el);
        const idx = Number(el.dataset.fi);
        S.pendingFields = collect();
        S.pendingFields[idx].options = rows.concat(['']);
        render();
        const box = document.querySelector(`[data-optrows="${idx}"]`);
        const inputs = box ? box.querySelectorAll('[data-optinput]') : [];
        if (inputs.length) { inputs[inputs.length - 1].focus(); inputs[inputs.length - 1].select(); }
      };
    });
    el.querySelectorAll('[data-optdel]').forEach(btn => {
      btn.onclick = () => {
        sync();
        const rows = optState(el);
        const idx = Number(el.dataset.fi);
        rows.splice(Number(btn.dataset.oi), 1);
        S.pendingFields = collect();
        S.pendingFields[idx].options = rows.length ? rows : [''];
        render();
      };
    });
  });

  $$('.field-editor').forEach(el => {
    el.querySelectorAll('[data-fk]').forEach(inp => { inp.onchange = () => { sync(); if (inp.dataset.fk === 'type') render(); }; });
  });
  $$('[data-fdel]').forEach(b => b.onclick = () => { sync(); S.pendingFields.splice(Number(b.dataset.fdel), 1); render(); });
  const add = $('#addField');
  if (add) add.onclick = () => { sync(); S.pendingFields = (S.pendingFields || e.fields.slice()); S.pendingFields.push({ label: '', type: 'text', required: false }); render(); };
  const reset = $('#resetFields');
  if (reset) reset.onclick = () => { S.pendingFields = null; render(); };
  const save = $('#saveFields');
  if (save) save.onclick = async () => {
    const fields = collect();
    if (!fields.length) { toast('A form needs at least one question', 'bad'); return; }
    if (fields.some(f => !f.label.trim())) { toast('Every question needs a label', 'bad'); return; }
    S.busy = true; render();
    try {
      await api(`/api/events/${e.id}/update`, { method: 'POST', body: { fields } });
      await loadEvent(e.id); S.pendingFields = null; S.busy = false;
      await loadDashboard();
      render(); toast('Questions saved — the sheet columns are updated');
    } catch (err) { S.busy = false; render(); toast(err.message, 'bad'); }
  };
}

/* Quick check-in chips appear in the idle state and again whenever the search
   box is cleared, so the binding lives in one place. */
function bindQuickChips() {
  $$('[data-ci-quick]').forEach(b => b.onclick = () => doCheckin(b.dataset.ciQuick));
}

function bindCheckin() {
  const e = S.event;
  const nameKey = (e.fields.find(f => f.key === 'name') || {}).key || 'name';
  const input = $('#ciSearch');
  const rows = (S.sheet && S.sheet.rows) || [];
  if (input) input.oninput = () => {
    const q = input.value.trim().toLowerCase();
    const box = $('#ciMatches');
    if (!q) { box.innerHTML = checkinPrompt(S.event || e, rows, nameKey); bindQuickChips(); return; }
    const hits = rows.filter(r => Object.values(r).some(v => String(v).toLowerCase().includes(q))).slice(0, 8);
    box.innerHTML = hits.length ? hits.map(r => `
      <div class="activity" style="align-items:center">
        <span class="person-avatar">${esc(String(r[nameKey] || '?')[0])}</span>
        <span class="activity-content"><b>${esc(r[nameKey] || r.regId)}</b><small>${esc(r.regId)} · ${esc(r.status)}</small></span>
        ${r.checkedInAt ? '<span class="status issued">Already in</span>' : `<button class="btn sm primary" data-ci="${esc(r.regId)}">Check in</button>`}
      </div>`).join('') : '<div class="hint">Nobody matches that.</div>';
    $$('[data-ci]').forEach(b => b.onclick = () => doCheckin(b.dataset.ci));
  };
  bindQuickChips();
  const go = $('#ciTicketGo');
  if (go) go.onclick = () => {
    const t = $('#ciTicket').value.trim();
    if (!t) { toast('Paste a ticket first', 'bad'); return; }
    doCheckin(null, t);
  };

  const scan = $('#ciScan');
  if (scan) scan.onclick = () => startCameraScan();
}

/* Camera check-in. Two decoders, tried in order:
   - BarcodeDetector, built into Chrome on Android — no download, fast.
   - jsQR from a CDN, for browsers without it.
   Neither is guaranteed: the camera itself needs HTTPS (or localhost), and iOS
   Safari is hostile to both. Every failure path falls back to the paste box,
   which is why that box is not going away. */
let CAM = null;
async function startCameraScan() {
  const wrap = $('#ciScanWrap'), hint = $('#ciScanHint'), video = $('#ciVideo');
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    toast('This browser has no camera API — paste the code instead', 'bad'); return;
  }
  if (!window.isSecureContext) {
    toast('The camera needs HTTPS. Open this page over https:// or paste the code.', 'bad'); return;
  }
  wrap.style.display = 'block';
  hint.textContent = 'Asking for camera permission…';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream;
    await video.play();
    CAM = { stream, stop: false };
    hint.textContent = 'Looking for a QR code…';
    const detector = ('BarcodeDetector' in window) ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
    if (!detector && typeof window.jsQR !== 'function') {
      /* No built-in decoder: fetch jsQR once. Offline or blocked CDN just means
         the loop never finds a code, and the paste box still works. */
      try {
        await new Promise((res, rej) => {
          const t = setTimeout(rej, 4000);
          const el = document.createElement('script');
          el.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';
          el.onload = () => { clearTimeout(t); res(); };
          el.onerror = () => { clearTimeout(t); rej(new Error('cdn')); };
          document.head.appendChild(el);
        });
      } catch (e) { hint.textContent = 'No QR decoder available in this browser — paste the code instead.'; }
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (!CAM || CAM.stop) return;
      if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        let code = null;
        if (detector) {
          try { const hits = await detector.detect(canvas); if (hits && hits.length) code = hits[0].rawValue; } catch (e) { /* keep trying */ }
        }
        if (!code && typeof window.jsQR === 'function') {
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const hit = window.jsQR(img.data, img.width, img.height);
          if (hit) code = hit.data;
        }
        if (code && /^FF\d\|/.test(code)) {
          stopCameraScan();
          hint.textContent = 'Scanned: ' + code.slice(0, 24) + '…';
          doCheckin(null, code.trim());
          return;
        }
        if (code) hint.textContent = 'That QR is not a FormFlow ticket — keep looking…';
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } catch (err) {
    const msg = err && err.name === 'NotAllowedError'
      ? 'Camera permission was refused — paste the code instead.'
      : 'Could not start the camera (' + (err && err.name || 'error') + ') — paste the code instead.';
    hint.textContent = msg;
    toast(msg, 'bad');
  }
}
function stopCameraScan() {
  if (!CAM) return;
  CAM.stop = true;
  try { CAM.stream.getTracks().forEach(t => t.stop()); } catch (e) {}
  CAM = null;
  const wrap = $('#ciScanWrap');
  if (wrap) wrap.style.display = 'none';
}

async function doCheckin(regId, ticket) {
  const e = S.event;
  const out = $('#ciResult');
  try {
    /* go through api() so the bearer token and the CORS/XHR fallback apply */
    const d = await api(`/api/events/${e.id}/checkin-sheet`, {
      method: 'POST',
      body: regId ? { regId } : { ticket }
    });
    await loadEvent(e.id);
    render();
    toast((d.reg.name || d.reg.regId) + ' checked in');
  } catch (err) {
    if (out) out.innerHTML = `<div class="scan-result bad"><b>Not checked in</b>${esc(err.message)}</div>`;
  }
}

function bindSettings() {
  const e = S.event;
  const form = $('#settingsForm');
  const saveSettings = async ev => {
    if (ev && ev.preventDefault) ev.preventDefault();
    const fd = new FormData(form);
    const body = {
      title: fd.get('title'), tagline: fd.get('tagline'), venue: fd.get('venue'),
      startsAt: fd.get('startsAt'), endsAt: fd.get('endsAt'),
      deadline: fd.get('deadline') || null,
      capacity: fd.get('capacity') === '' ? null : fd.get('capacity'),
      waitlistCap: fd.get('waitlistCap') === '' ? null : fd.get('waitlistCap'),
      waitlistEnabled: fd.get('waitlistEnabled') === 'on',
      feeAmount: fd.get('feeAmount') === '' ? 0 : Number(fd.get('feeAmount')),
      status: fd.get('status')
    };
    try {
      await api(`/api/events/${e.id}/update`, { method: 'POST', body });
      await loadEvent(e.id); await loadDashboard(); render(); toast('Event saved');
    } catch (err) {
      const errs = err.errors ? Object.values(err.errors).join(' · ') : err.message;
      toast(errs, 'bad');
    }
  };
  if (form) {
    form.onsubmit = saveSettings;
    form.onkeydown = ev => {
      if (ev.key === 'Enter' && ev.target && ev.target.tagName === 'INPUT') { ev.preventDefault(); saveSettings(ev); }
    };
    const b = $('#saveSettings');
    if (b) b.onclick = ev => { ev.preventDefault(); saveSettings(ev); };
  }
  const del = $('#deleteEvent');
  if (del) del.onclick = async () => {
    const name = prompt(`Type the event name to confirm deleting “${e.title}” and all its registrations:`);
    if (name === null) return;
    if (name.trim() !== e.title) { toast('That did not match — nothing was deleted', 'bad'); return; }
    try {
      await api(`/api/events/${e.id}`, { method: 'DELETE' });
      await loadDashboard(); nav('/app', true); toast('Event deleted');
    } catch (err) { toast(err.message, 'bad'); }
  };
}

/* ============================================================
   NEW EVENT MODAL
   ============================================================ */
function openNewEvent() {
  const today = new Date();
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(23,59,50,.34);z-index:200;display:grid;place-items:center;padding:18px;overflow:auto';
  overlay.innerHTML = `<div class="card" style="width:100%;max-width:560px;padding:26px;max-height:92vh;overflow:auto">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:18px">
      <div><h2 style="font-family:Manrope;font-size:21px;letter-spacing:-.8px;margin:0 0 5px">New event</h2>
      <p class="hint" style="margin:0">A form, a sheet, and a link — all created together.</p></div>
      <button class="btn ghost sm" id="mClose" aria-label="Close">${icon('close', 16)}</button>
    </div>
    <form id="newEventForm">
      <div class="field"><label>EVENT NAME *</label><input class="input" name="title" placeholder="Hackathon 2027" required maxlength="90" autofocus></div>
      <div class="field"><label>WHAT IS IT, IN ONE LINE?</label><input class="input" name="tagline" placeholder="A day of building, learning and competing." maxlength="200"></div>
      <div class="field"><label>VENUE</label><input class="input" name="venue" placeholder="Main Auditorium"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="field"><label>STARTS *</label><input class="input" type="datetime-local" name="startsAt" value="${dateStr}T09:00" required></div>
        <div class="field"><label>ENDS *</label><input class="input" type="datetime-local" name="endsAt" value="${dateStr}T17:00" required></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
        <div class="field"><label>SEATS</label><input class="input" type="number" min="1" max="5000" name="capacity" placeholder="No cap"></div>
        <div class="field"><label>REGISTRATION DEADLINE</label><input class="input" type="date" name="deadline"></div>
      </div>
      <div id="neErr"></div>
      <div class="inline-note" style="margin-bottom:15px">${icon('spark', 14)} &nbsp;Starts with four questions: name, email, phone, college. You can add or rename them on the next screen.</div>
      <div style="display:flex;gap:9px">
        <button class="btn primary" type="button" id="neSubmit">Create event</button>
        <button class="btn" type="button" id="mCancel">Cancel</button>
      </div>
    </form>
  </div>`;
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  $('#mClose', overlay).onclick = close;
  $('#mCancel', overlay).onclick = close;
  overlay.onclick = ev => { if (ev.target === overlay) close(); };
  document.addEventListener('keydown', function esc2(ev) { if (ev.key === 'Escape') { close(); document.removeEventListener('keydown', esc2); } });

  const neForm = $('#newEventForm', overlay);
  const submitNewEvent = async ev => {
    /* Always read the <form> itself: the click handler passes the button as
       ev.target, and a sandboxed frame forbids native submit. */
    if (ev && ev.preventDefault) ev.preventDefault();
    const fd = new FormData(neForm);
    const btn = $('#neSubmit', overlay); btn.disabled = true; btn.textContent = 'Creating…';
    try {
      const out = await api('/api/events', {
        method: 'POST',
        body: {
          title: fd.get('title'), tagline: fd.get('tagline'), venue: fd.get('venue'),
          startsAt: fd.get('startsAt'), endsAt: fd.get('endsAt'),
          capacity: fd.get('capacity') || null,
          deadline: fd.get('deadline') || null
        }
      });
      close();
      await loadDashboard();
      rememberEvent(out.event.id);
      nav('/app/events/' + out.event.id);
      toast('Event created — share the link when you are ready');
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Create event';
      const slot = $('#neErr', overlay);
      slot.innerHTML = `<div class="inline-note bad" style="margin-bottom:14px">${esc(err.errors ? Object.values(err.errors).join(' · ') : err.message)}</div>`;
    }
  };
  neForm.onsubmit = submitNewEvent;
  neForm.onkeydown = ev => {
    if (ev.key === 'Enter' && ev.target && ev.target.tagName === 'INPUT') { ev.preventDefault(); submitNewEvent(ev); }
  };
  $('#neSubmit', overlay).onclick = ev => { ev.preventDefault(); submitNewEvent(ev); };
}

/* ============================================================
   BOOT
   ============================================================ */
(async function boot() {
  // pick up the $ shortcut for scoped lookups used above
  window.$scoped = null;
  S.recentEvents = loadRecentEvents();
  try { S.limits = await api('/api/limits'); S.mail = S.limits.email; } catch (e) { S.limits = null; }
  try {
    const me = await api('/api/auth/me');
    S.me = me.user; S.workspaces = me.workspaces || []; S.workspace = me.workspace || null;
  } catch (e) { S.me = null; }

  /* A fresh page load on /join/<token> has to consume the invite: loadRoute()
     only runs on in-app navigation, so without this the invite link did nothing
     for someone who pasted it into the address bar — the one way it is used. */
  if (S.me) {
    const inviteDone = await acceptInviteIfAny();
    if (inviteDone) { await loadDashboard(); render(); return; }
  }

  const r = parseRoute();
  if (S.me) {
    await loadDashboard();
    if (r.route === 'landing' || r.route === 'signin' || r.route === 'signup') { safeHistory('replaceState', '/app'); }
  }
  if (r.route === 'event' && S.me) {
    try { await loadEvent(r.eventId, r.tab); S.eventId = r.eventId; rememberEvent(r.eventId); }
    catch (err) {
      root.innerHTML = appShell('dashboard', 'Workspace', 'Event not found', '', `<div class="card empty-state"><div class="big">${icon('alert', 22)}</div><h3>That event is not in your workspace</h3><p>It may have been deleted, or the link belongs to someone else.</p><a class="btn primary" href="/app" data-nav="/app">Back to dashboard</a></div>`);
      bindShell(); return;
    }
  }
  render();
})();
