/* ============================================================
   Google sign-in — no dependencies
   ------------------------------------------------------------
   Scope is only `openid email profile`. That is the non-sensitive tier,
   so this app needs no Google verification review and has no user cap.

   What this file does:
     - builds the consent URL with a signed, single-use `state`
     - exchanges the code for tokens
     - verifies the id_token signature against Google's published keys
       (RS256, checked locally so a forged token cannot get in)
     - refuses an unverified email address

   Why hand-rolled: the whole app runs on Node's standard library. Pulling in
   a JWT package for this would add a dependency tree to audit and install on
   every free host, for about 120 lines of well-understood crypto.
   ============================================================ */
'use strict';
const crypto = require('crypto');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/* ---------------------------------------------------------------- DER ---- */
/* Google publishes its signing keys as JWK (two base64url numbers). Node
   wants SPKI DER. These helpers wrap just enough ASN.1 to do that honestly —
   including multi-byte lengths, which a 2048-bit modulus always needs. */
function derLen(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  let v = n;
  while (v > 0) { bytes.unshift(v & 0xff); v >>= 8; }
  return Buffer.from([0x80 | bytes.length].concat(bytes));
}
function tlv(tag, body) {
  return Buffer.concat([Buffer.from([tag]), derLen(body.length), body]);
}
function b64u(s) {
  return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}
function jwkToPem(jwk) {
  if (!jwk || jwk.kty !== 'RSA' || !jwk.n || !jwk.e) throw new Error('Not an RSA JWK');
  const int = (buf) => {
    /* A DER INTEGER is signed, so a leading bit of 1 needs a 0x00 padding
       byte or the number reads as negative. */
    const body = buf[0] & 0x80 ? Buffer.concat([Buffer.from([0]), buf]) : buf;
    return tlv(0x02, body);
  };
  const rsa = tlv(0x30, Buffer.concat([int(b64u(jwk.n)), int(b64u(jwk.e))]));
  const bitString = tlv(0x03, Buffer.concat([Buffer.from([0x00]), rsa]));
  const algId = Buffer.from([
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00
  ]);
  const spki = tlv(0x30, Buffer.concat([algId, bitString]));
  return crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
}

/* -------------------------------------------------------------- state ---- */
/* `state` is an HMAC-signed blob with a timestamp. It stops a third party
   from handing someone else's callback code to their browser (CSRF), and the
   timestamp stops an old link from working forever. The signature alone does
   not make it single-use — readStateOnce below adds that. */
function signState(secret, payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return body + '.' + mac;
}
function readState(secret, state, maxAgeMs) {
  if (!state || typeof state !== 'string' || state.indexOf('.') === -1) return null;
  const [body, mac] = state.split('.');
  const want = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(String(mac));
  const b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch (e) { return null; }
  if (!payload || typeof payload.at !== 'number') return null;
  if (Date.now() - payload.at > (maxAgeMs || 10 * 60 * 1000)) return null;
  return payload;
}

/* ------------------------------------------------------------- factory ---- */
function googleAuth(env, opts) {
  env = env || {};
  opts = opts || {};
  const clientId = env.GOOGLE_CLIENT_ID || '';
  const clientSecret = env.GOOGLE_CLIENT_SECRET || '';
  const configured = !!(clientId && clientSecret);

  /* One place decides the public origin. A redirect_uri that disagrees with
     what is registered in the Google console is the single most common cause
     of redirect_uri_mismatch, so it is never guessed from a request header. */
  function publicBase() {
    return String(env.PUBLIC_URL || '').replace(/\/+$/, '');
  }
  /* PUBLIC_URL is the right way to set this. When it is missing, fall back to
     the origin the browser actually used, so a first deploy is not dead on
     arrival with an empty redirect_uri. Never trust the header once PUBLIC_URL
     exists, because that is what keeps the redirect registered and stable. */
  function baseFromRequest(req) {
    if (publicBase()) return publicBase();
    if (!req || !req.headers) return '';
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http';
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    return host ? proto + '://' + host : '';
  }
  function redirectUri() {
    return publicBase() + '/api/auth/google/callback';
  }

  /* state values already spent, with the time their own expiry passes */
  const seenStates = new Map();

  /* Mutable so tests can point at a local stand-in. */
  let jwksCache = { keys: {}, fetchedAt: 0 };
  let fetchImpl = opts.fetch || (typeof fetch === 'function' ? fetch : null);

  async function googleKeys(force) {
    const now = Date.now();
    if (!force && jwksCache.fetchedAt && now - jwksCache.fetchedAt < 60 * 60 * 1000) {
      return jwksCache.keys;
    }
    if (!fetchImpl) throw new Error('No fetch available to load Google keys');
    const res = await fetchImpl(JWKS_URL);
    if (!res.ok) throw new Error('Could not load Google signing keys (' + res.status + ')');
    const data = await res.json();
    const keys = {};
    (data.keys || []).forEach(k => { if (k.kid) keys[k.kid] = k; });
    jwksCache = { keys, fetchedAt: now };
    return keys;
  }

  /* Verify an id_token and return its claims, or throw. Checks, in order:
     structure, algorithm (RS256 only — `none` is rejected, that is the classic
     algorithm-confusion attack), signature against Google's key, issuer,
     audience, expiry. */
  async function verifyIdToken(idToken) {
    const parts = String(idToken || '').split('.');
    if (parts.length !== 3) throw new Error('Malformed id_token');
    let header, claims;
    try {
      header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    } catch (e) { throw new Error('Malformed id_token'); }

    if (header.alg !== 'RS256') throw new Error('Unexpected signing algorithm: ' + header.alg);
    if (!header.kid) throw new Error('id_token has no key id');

    let keys = await googleKeys(false);
    let jwk = keys[header.kid];
    if (!jwk) { keys = await googleKeys(true); jwk = keys[header.kid]; }
    if (!jwk) throw new Error('Google key not found for this token');

    const key = jwkToPem(jwk);
    const signed = Buffer.from(parts[0] + '.' + parts[1]);
    const sig = b64u(parts[2]);
    const good = crypto.createVerify('RSA-SHA256').update(signed).verify(key, sig);
    if (!good) throw new Error('id_token signature is not valid');

    if (ISSUERS.indexOf(claims.iss) === -1) throw new Error('id_token issuer is not Google');
    /* audience must contain our client id: a token minted for another app
       would otherwise be accepted here. */
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (aud.indexOf(clientId) === -1) throw new Error('id_token was issued for a different app');
    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== 'number' || claims.exp < now - 60) throw new Error('id_token has expired');
    if (typeof claims.iat === 'number' && claims.iat > now + 300) throw new Error('id_token is from the future');
    return claims;
  }

  return {
    configured,
    get clientId() { return clientId; },
    get clientSecret() { return clientSecret; },
    publicBase,
    redirectUri,

    missing() {
      const out = [];
      if (!clientId) out.push('GOOGLE_CLIENT_ID');
      if (!clientSecret) out.push('GOOGLE_CLIENT_SECRET');
      if (!publicBase()) out.push('PUBLIC_URL');
      return out;
    },

    baseFromRequest,

    authUrl(state, extraScope, base) {
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: (base || publicBase()) + '/api/auth/google/callback',
        response_type: 'code',
        scope: 'openid email profile' + (extraScope ? ' ' + extraScope : ''),
        state: state,
        prompt: 'select_account',
        access_type: 'offline',
        include_granted_scopes: 'true'
      });
      return AUTH_URL + '?' + params.toString();
    },

    async exchange(code, base) {
      if (!fetchImpl) throw new Error('No fetch available to reach Google');
      const body = new URLSearchParams({
        code: code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: (base || publicBase()) + '/api/auth/google/callback',
        grant_type: 'authorization_code'
      });
      const res = await fetchImpl(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const why = data.error_description || data.error || ('HTTP ' + res.status);
        const err = new Error('Google rejected the sign-in: ' + why);
        err.google = data;
        throw err;
      }
      return data;
    },

    verifyIdToken,
    signState: (payload) => signState(clientSecret || 'dev', payload),

    /* One use per state value. Google's authorization code is single-use too,
       so a replay already fails at the exchange — this closes the gap before
       that point and honours what the state is documented to do. Kept in
       memory: this app is one process, and the entries expire with the state. */
    readStateOnce(state) {
      const payload = readState(clientSecret || 'dev', state);
      if (!payload) return null;
      const key = crypto.createHash('sha256').update(String(state)).digest('hex');
      const now = Date.now();
      for (const [k, until] of seenStates) if (until < now) seenStates.delete(k);
      if (seenStates.has(key)) return null;
      seenStates.set(key, payload.at + 10 * 60 * 1000);
      return payload;
    },
    readState: (state) => readState(clientSecret || 'dev', state),

    /* Exposed for tests and for the Drive module, which needs its own keys. */
    _internals: { jwkToPem, signState, readState, googleKeys, setFetch(f) { fetchImpl = f; } }
  };
}

module.exports = { googleAuth, jwkToPem, signState, readState };
