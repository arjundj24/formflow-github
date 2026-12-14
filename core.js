/* ============================================================
   FormFlow core — pure logic, no DOM.
   Loaded in browser as plain script (globalThis.FF) and in
   Node tests via eval. Nothing here touches the network.
   ============================================================ */
(function (global) {
  'use strict';

  /* ---------- SHA-256 + HMAC (pure JS, no crypto.subtle) ----------
     Deliberately not WebCrypto: it needs a secure context and is
     absent on file://, some iframe sandboxes and old Android
     WebViews. QR verification must work on a ₹6,000 phone at a
     venue with no signal. */
  var K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];

  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function sha256Bytes(bytes) {
    var H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    var msg = bytes.slice();
    var bitLen = bytes.length * 8;
    msg.push(0x80);
    while (msg.length % 64 !== 56) msg.push(0);
    var hi = Math.floor(bitLen / 4294967296), lo = bitLen >>> 0;
    msg.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255);
    msg.push((lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);

    function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

    for (var off = 0; off < msg.length; off += 64) {
      var w = new Array(64);
      for (var i = 0; i < 16; i++)
        w[i] = (msg[off + i * 4] << 24) | (msg[off + i * 4 + 1] << 16) | (msg[off + i * 4 + 2] << 8) | msg[off + i * 4 + 3];
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    var out = [];
    for (var j = 0; j < 8; j++) out.push((H[j] >>> 24) & 255, (H[j] >>> 16) & 255, (H[j] >>> 8) & 255, H[j] & 255);
    return out;
  }

  function toHex(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return s;
  }

  function hmacSha256Hex(keyStr, msgStr) {
    var key = utf8(keyStr);
    if (key.length > 64) key = sha256Bytes(key);
    while (key.length < 64) key.push(0);
    var ipad = [], opad = [];
    for (var i = 0; i < 64; i++) { ipad.push(key[i] ^ 0x36); opad.push(key[i] ^ 0x5c); }
    var inner = sha256Bytes(ipad.concat(utf8(msgStr)));
    return toHex(sha256Bytes(opad.concat(inner)));
  }

  /* ---------- Ticket format ----------
     FF1|<eventId>|<regId>|<hmac16>
     16 hex chars = 64 bits. Offline-verifiable: the scanner holds
     the event secret, so a forged ticket fails with no network. */
  var TICKET_PREFIX = 'FF1';

  function signTicket(secret, eventId, regId) {
    var body = TICKET_PREFIX + '|' + eventId + '|' + regId;
    return body + '|' + hmacSha256Hex(secret, body).slice(0, 16);
  }

  function parseTicket(str) {
    if (typeof str !== 'string') return { ok: false, reason: 'not-a-string' };
    var parts = str.trim().split('|');
    if (parts.length !== 4) return { ok: false, reason: 'malformed' };
    if (parts[0] !== TICKET_PREFIX) return { ok: false, reason: 'wrong-format-version' };
    return { ok: true, eventId: parts[1], regId: parts[2], sig: parts[3] };
  }

  function verifyTicket(secret, eventId, raw) {
    var p = parseTicket(raw);
    if (!p.ok) return p;
    if (p.eventId !== eventId) return { ok: false, reason: 'wrong-event', eventId: p.eventId };
    var body = TICKET_PREFIX + '|' + p.eventId + '|' + p.regId;
    var expect = hmacSha256Hex(secret, body).slice(0, 16);
    // constant-time-ish compare
    var diff = 0;
    if (expect.length !== p.sig.length) return { ok: false, reason: 'bad-signature' };
    for (var i = 0; i < expect.length; i++) diff |= expect.charCodeAt(i) ^ p.sig.charCodeAt(i);
    if (diff !== 0) return { ok: false, reason: 'bad-signature' };
    return { ok: true, regId: p.regId };
  }

  /* ---------- Input normalisation ---------- */
  function normPhone(raw, defaultCC) {
    defaultCC = defaultCC || '91';
    if (!raw) return null;
    var s = String(raw).replace(/[^\d+]/g, '');
    if (!s) return null;
    if (s.indexOf('+') === 0) s = s.slice(1);
    else if (s.indexOf('00') === 0) s = s.slice(2);
    if (s.length === 10) s = defaultCC + s;
    else if (s.length === 11 && s.charAt(0) === '0') s = defaultCC + s.slice(1);
    else if (s.length === 12 && s.indexOf(defaultCC) === 0) { /* ok */ }
    if (s.length < 10 || s.length > 15) return null;
    return '+' + s;
  }

  function normEmail(raw) {
    if (!raw) return null;
    var s = String(raw).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) return null;
    return s;
  }

  function normName(raw) {
    return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, 120);
  }

  /* CSV: RFC4180 quoting + formula-injection neutralisation.
     A name of  =HYPERLINK("http://evil","click")  must never
     become a live formula when the organiser opens the export. */
  function csvCell(v) {
    var s = v == null ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    if (/[",\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function toCSV(rows) {
    return rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
  }

  /* ---------- Field validation ---------- */
  function validateAnswers(event, answers) {
    var errors = {};
    (event.fields || []).forEach(function (f) {
      var v = answers[f.key];
      var empty = v == null || String(v).trim() === '' || (Array.isArray(v) && v.length === 0);
      if (f.required && empty) { errors[f.key] = 'This is required'; return; }
      if (empty) return;
      if (f.type === 'email' && !normEmail(v)) errors[f.key] = 'Enter a valid email address';
      if (f.type === 'phone' && !normPhone(v)) errors[f.key] = 'Enter a valid phone number';
      if (f.type === 'select' && f.options && f.options.indexOf(String(v)) === -1)
        errors[f.key] = 'Choose one of the listed options';
      var len = String(v).length;
      if (f.maxLength && len > f.maxLength) errors[f.key] = 'Too long (max ' + f.maxLength + ')';
    });
    return errors;
  }

  /* ---------- Event lifecycle ---------- */
  function deadlineState(event, now) {
    now = now || Date.now();
    if (!event.deadline) return { open: true };
    var end = new Date(event.deadline).getTime();
    if (isNaN(end)) return { open: true, warning: 'deadline-unparseable' };
    if (now > end) return { open: false, reason: 'deadline-passed', deadline: event.deadline };
    return { open: true, msLeft: end - now };
  }

  function counts(regs) {
    var c = { total: 0, confirmed: 0, waitlisted: 0, cancelled: 0, checkedIn: 0, certified: 0 };
    regs.forEach(function (r) {
      c.total++;
      if (r.status === 'cancelled') c.cancelled++;
      else if (r.status === 'waitlisted') c.waitlisted++;
      else c.confirmed++;
      if (r.checkedInAt) c.checkedIn++;
      if (r.certificateId) c.certified++;
    });
    c.active = c.confirmed + c.waitlisted;
    return c;
  }

  /* ---------- Duplicate detection ----------
     Two "Ananya R" are not duplicates. Same email or same
     normalised phone is. That distinction matters: one is a
     real data problem, the other is Kerala's most common name. */
  function duplicateOf(regs, answers) {
    var email = normEmail(answers.email);
    var phone = normPhone(answers.phone);
    for (var i = 0; i < regs.length; i++) {
      var r = regs[i];
      if (r.status === 'cancelled') continue;
      if (email && normEmail(r.answers.email) === email) return { reg: r, on: 'email' };
      if (phone && normPhone(r.answers.phone) === phone) return { reg: r, on: 'phone' };
    }
    return null;
  }

  /* ---------- Mutex ----------
     Sheets appends are atomic per call, but the *capacity check*
     and the append are two round-trips. Without a lock, two
     students submitting for the final seat at the same instant
     both read "1 left". Keyed per event. */
  function Mutex() { this.tail = Object.create(null); }
  Mutex.prototype.run = function (key, fn) {
    var self = this;
    var prev = this.tail[key] || Promise.resolve();
    var next = prev.then(function () { return fn(); });
    this.tail[key] = next.then(function () {}, function () {});
    return next;
  };

  /* ---------- Random ids ---------- */
  var ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0/O/1/I — read aloud at a desk
  function randomId(len, rnd) {
    rnd = rnd || Math.random;
    var s = '';
    for (var i = 0; i < len; i++) s += ID_ALPHABET.charAt(Math.floor(rnd() * ID_ALPHABET.length));
    return s;
  }
  function randomSecret() {
    var a = new Uint8Array(32);
    if (global.crypto && global.crypto.getRandomValues) global.crypto.getRandomValues(a);
    else for (var i = 0; i < 32; i++) a[i] = Math.floor(Math.random() * 256);
    return toHex(Array.prototype.slice.call(a));
  }

  /* ============================================================
     Store — same async interface for the demo backend and the
     real Google Sheets backend. Swapping them changes nothing
     above this line.
     ============================================================ */
  function LocalStore(opts) {
    opts = opts || {};
    this.latency = opts.latency || 0;   // simulated round-trip, ms
    this.failRate = opts.failRate || 0; // simulated network failure
    this.mutex = new Mutex();
    this.events = [];
    this.regs = [];
    this.seq = 1;
  }
  LocalStore.prototype._wait = function () {
    var self = this;
    return new Promise(function (res, rej) {
      setTimeout(function () {
        if (self.failRate && Math.random() < self.failRate) rej(new Error('network: connection reset'));
        else res();
      }, self.latency);
    });
  };

  LocalStore.prototype.createEvent = function (event) {
    var self = this;
    return this._wait().then(function () {
      event.id = event.id || randomId(6);
      event.schemaVersion = 1;
      event.secret = event.secret || randomSecret();
      event.createdAt = new Date().toISOString();
      self.events.push(event);
      return event;
    });
  };

  LocalStore.prototype.getEvent = function (id) {
    var self = this;
    return this._wait().then(function () {
      var e = self.events.filter(function (x) { return x.id === id; })[0];
      if (!e) throw new Error('event not found: ' + id);
      return e;
    });
  };

  LocalStore.prototype.listEvents = function () {
    var self = this;
    return this._wait().then(function () { return self.events.slice(); });
  };

  LocalStore.prototype.listRegs = function (eventId) {
    var self = this;
    return this._wait().then(function () {
      return self.regs.filter(function (r) { return r.eventId === eventId; });
    });
  };

  /* Re-publishing after edits bumps the schema version and adds a
     signature so old rows stay interpretable. */
  LocalStore.prototype.publishEvent = function (eventId) {
    var self = this;
    return this._wait().then(function () {
      var e = self.events.filter(function (x) { return x.id === eventId; })[0];
      if (!e) throw new Error('event not found');
      e.schemaVersion = (e.schemaVersion || 1) + 1;
      e.formHash = hmacSha256Hex(e.secret, JSON.stringify(e.fields)).slice(0, 12);
      e.status = 'published';
      return e;
    });
  };

  /* The critical path. Every worst case in the venue flows through
     here, so it is one lock and one re-read. */
  LocalStore.prototype.submit = function (eventId, answers) {
    var self = this;
    return this.mutex.run(eventId, function () {
      return self._wait().then(function () {
        var e = self.events.filter(function (x) { return x.id === eventId; })[0];
        if (!e) throw Object.assign(new Error('Event not found'), { code: 'event-not-found' });
        if (e.status !== 'published') throw Object.assign(new Error('Registrations are not open'), { code: 'not-published' });

        var ds = deadlineState(e);
        if (!ds.open) throw Object.assign(new Error('Registration closed on ' + e.deadline), { code: 'deadline-passed' });

        var errs = validateAnswers(e, answers);
        if (Object.keys(errs).length) throw Object.assign(new Error('Please check the form'), { code: 'validation', errors: errs });

        var dup = duplicateOf(self.regs.filter(function (r) { return r.eventId === eventId; }), answers);
        if (dup) throw Object.assign(new Error('already-registered'), { code: 'duplicate', on: dup.on, reg: dup.reg });

        var existing = self.regs.filter(function (r) { return r.eventId === eventId; });
        var c = counts(existing);
        var status = 'confirmed';
        if (e.capacity && c.confirmed >= e.capacity) {
          if (!e.waitlistEnabled) throw Object.assign(new Error('This event is full'), { code: 'capacity' });
          var wl = c.waitlisted;
          if (e.waitlistCap && wl >= e.waitlistCap) throw Object.assign(new Error('Waitlist is full'), { code: 'waitlist-full' });
          status = 'waitlisted';
        }

        var reg = {
          id: randomId(4),
          regId: eventId + '-' + randomId(7),
          eventId: eventId,
          schemaVersion: e.schemaVersion,
          submittedAt: new Date().toISOString(),
          answers: JSON.parse(JSON.stringify(answers)),
          name: normName(answers.name),
          email: normEmail(answers.email),
          phone: normPhone(answers.phone),
          status: status,
          checkedInAt: null,
          certificateId: null
        };
        reg.ticket = signTicket(e.secret, e.id, reg.regId);
        self.regs.push(reg);
        return reg;
      });
    });
  };

  LocalStore.prototype.cancel = function (regId) {
    var self = this;
    return this.mutex.run('reg:' + regId, function () {
      return self._wait().then(function () {
        var r = self.regs.filter(function (x) { return x.regId === regId; })[0];
        if (!r) throw new Error('registration not found');
        if (r.status === 'cancelled') return { reg: r, promoted: null };
        r.status = 'cancelled';
        // waitlist promotion — the step organisers forget at 1am
        var e = self.events.filter(function (x) { return x.id === r.eventId; })[0];
        var promoted = null;
        if (e && e.capacity) {
          var wl = self.regs.filter(function (x) {
            return x.eventId === r.eventId && x.status === 'waitlisted';
          }).sort(function (a, b) { return a.submittedAt < b.submittedAt ? -1 : 1; });
          if (wl.length) { wl[0].status = 'confirmed'; promoted = wl[0]; }
        }
        return { reg: r, promoted: promoted };
      });
    });
  };

  /* Check-in. Verifies the signature offline, then enforces the
     state machine. Returns structured codes so the UI can say
     something specific instead of "error". */
  LocalStore.prototype.checkIn = function (eventId, rawTicket) {
    var self = this;
    return this.mutex.run('scan:' + eventId, function () {
      return self._wait().then(function () {
        var e = self.events.filter(function (x) { return x.id === eventId; })[0];
        if (!e) throw Object.assign(new Error('Unknown event'), { code: 'event-not-found' });
        var v = verifyTicket(e.secret, eventId, rawTicket);
        if (!v.ok) throw Object.assign(new Error('Invalid ticket'), { code: v.reason });

        var r = self.regs.filter(function (x) { return x.regId === v.regId; })[0];
        if (!r) throw Object.assign(new Error('Ticket not found in list'), { code: 'unknown-registration' });
        if (r.status === 'cancelled') throw Object.assign(new Error('Registration was cancelled'), { code: 'cancelled' });
        if (r.checkedInAt) throw Object.assign(new Error('Already checked in'), { code: 'duplicate-scan', at: r.checkedInAt, reg: r });
        if (r.status === 'waitlisted') throw Object.assign(new Error('On the waitlist — send to help desk'), { code: 'waitlisted', reg: r });

        r.checkedInAt = new Date().toISOString();
        return { ok: true, reg: r };
      });
    });
  };

  LocalStore.prototype.issueCertificate = function (regId) {
    var self = this;
    return this._wait().then(function () {
      var r = self.regs.filter(function (x) { return x.regId === regId; })[0];
      if (!r) throw new Error('not found');
      if (!r.checkedInAt) throw Object.assign(new Error('Did not attend'), { code: 'no-attendance' });
      r.certificateId = r.certificateId || 'CERT-' + r.eventId + '-' + randomId(6);
      return r;
    });
  };

  var FF = {
    sha256Bytes: sha256Bytes,
    hmacSha256Hex: hmacSha256Hex,
    signTicket: signTicket,
    parseTicket: parseTicket,
    verifyTicket: verifyTicket,
    normPhone: normPhone,
    normEmail: normEmail,
    normName: normName,
    csvCell: csvCell,
    toCSV: toCSV,
    validateAnswers: validateAnswers,
    deadlineState: deadlineState,
    counts: counts,
    duplicateOf: duplicateOf,
    Mutex: Mutex,
    randomId: randomId,
    randomSecret: randomSecret,
    LocalStore: LocalStore
  };

  global.FF = FF;
  if (typeof module !== 'undefined' && module.exports) module.exports = FF;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* ============================================================
   v2 additions — coordinator-only model.
   The coordinator's data now arrives from an OUTSIDE form, so
   parsing and de-duplicating hostile spreadsheet text becomes
   the load-bearing part of the product.
   ============================================================ */
(function (global) {
  'use strict';
  var FF = global.FF || (typeof module !== 'undefined' && module.exports);
  if (!FF) return;

  /* ---------- RFC4180 CSV parser ----------
     Handles: quoted fields, embedded commas, embedded newlines,
     doubled quotes, CRLF and LF, a UTF-8 BOM, and ragged rows. */
  FF.parseCSV = function (text) {
    if (text == null) return { headers: [], rows: [] };
    var s = String(text);
    if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);       // strip BOM

    var rows = [], row = [], field = '', inQuotes = false, i = 0;
    while (i < s.length) {
      var c = s[i];
      if (inQuotes) {
        if (c === '"') {
          if (s[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { inQuotes = true; i++; continue; }
      if (c === ',') { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }

    // drop trailing empty rows
    while (rows.length && rows[rows.length - 1].every(function (v) { return String(v).trim() === ''; })) rows.pop();
    if (!rows.length) return { headers: [], rows: [] };

    var headers = rows.shift().map(function (h, idx) {
      var t = String(h).replace(/\s+/g, ' ').trim();
      return t || 'Column ' + (idx + 1);
    });

    // normalise ragged rows to header length
    var data = rows.map(function (r) {
      var o = {};
      headers.forEach(function (h, idx) { o[h] = r[idx] == null ? '' : r[idx]; });
      return o;
    }).filter(function (o) {
      return Object.keys(o).some(function (k) { return String(o[k]).trim() !== ''; });
    });

    return { headers: headers, rows: data };
  };

  /* ---------- column guessing ----------
     Google Forms export headers look like "Full Name", "Email Address",
     "Phone Number", "Timestamp", "College Name", "Score". */
  var HINTS = {
    name:  [/full\s*name/i, /^name$/i, /your name/i, /participant/i, /student/i],
    email: [/e-?mail/i],
    phone: [/phone/i, /mobile/i, /whatsapp/i, /contact/i, /number/i],
    college: [/college/i, /institution/i, /university/i, /school/i, /department/i],
    track: [/track/i, /event/i, /category/i, /session/i, /workshop/i, /choice/i],
    timestamp: [/timestamp/i, /submitted/i, /^date$/i, /time/i, /created/i]
  };

  FF.guessMapping = function (headers) {
    var map = {};
    var used = {};
    ['name', 'email', 'phone', 'college', 'track', 'timestamp'].forEach(function (field) {
      var patterns = HINTS[field] || [];
      for (var p = 0; p < patterns.length; p++) {
        for (var h = 0; h < headers.length; h++) {
          if (used[headers[h]]) continue;
          if (patterns[p].test(headers[h])) { map[field] = headers[h]; used[headers[h]] = true; break; }
        }
        if (map[field]) break;
      }
    });
    return map;
  };

  /* ---------- map a raw row into a normalised registration ---------- */
  FF.mapRow = function (raw, mapping, rowIndex) {
    function pick(field) {
      var col = mapping[field];
      return col && raw[col] != null ? String(raw[col]).trim() : '';
    }
    var answers = {};
    Object.keys(raw).forEach(function (k) { answers[k] = raw[k]; });

    var ts = pick('timestamp');
    var parsed = ts ? new Date(ts) : null;
    var submittedAt = parsed && !isNaN(parsed.getTime())
      ? parsed.toISOString()
      : new Date(Date.now() + rowIndex).toISOString();   // preserve input order

    return {
      name: FF.normName(pick('name')),
      email: FF.normEmail(pick('email')),
      phone: FF.normPhone(pick('phone')),
      answers: answers,
      rawName: pick('name'),
      rawEmail: pick('email'),
      rawPhone: pick('phone'),
      college: pick('college'),
      track: pick('track'),
      submittedAt: submittedAt,
      schemaVersion: 1,
      status: 'confirmed',
      checkedInAt: null,
      certificateId: null
    };
  };

  /* ---------- duplicates across imported rows ----------
     Name is never identity. Two "Ananya R" are two people.
     Same email or same normalised phone is one person. */
  FF.findDuplicateGroups = function (regs) {
    var byKey = Object.create(null);
    var groups = [];
    regs.forEach(function (r) {
      if (r.status === 'cancelled') return;
      ['email:' + (r.email || ''), 'phone:' + (r.phone || '')].forEach(function (key) {
        if (/:$/.test(key)) return;                 // no value → skip
        if (!byKey[key]) byKey[key] = [];
        byKey[key].push(r);
      });
    });
    // Dedupe groups by the *identity of the row objects*, not by regId.
    // Imported preview rows have no regId yet, so an id-based key collapsed
    // to "undefined|undefined" and silently suppressed every group after the
    // first. Index positions are stable within this call.
    var pos = new Map();
    regs.forEach(function (r, i) { pos.set(r, i); });
    var seen = Object.create(null);
    Object.keys(byKey).forEach(function (key) {
      var list = byKey[key];
      if (list.length < 2) return;
      var ids = list.map(function (r) { return pos.get(r); }).sort(function (a, b) { return a - b; }).join('|');
      if (seen[ids]) return;
      seen[ids] = true;
      groups.push({
        on: key.split(':')[0],
        matched: key.slice(key.indexOf(':') + 1),
        regs: list.map(function (r) { return { regId: r.regId || r.id, name: r.name, submittedAt: r.submittedAt, status: r.status }; })
      });
    });
    return groups;
  };

  /* ---------- assign capacity after the fact ----------
     Google Forms cannot be capped, so the coordinator over-collects
     and we trim. Earliest submission wins; the rest become waitlisted. */
  FF.assignCapacity = function (regs, capacity, waitlistCap) {
    var live = regs.filter(function (r) { return r.status !== 'cancelled'; });
    var cancelled = regs.filter(function (r) { return r.status === 'cancelled'; });
    live.sort(function (a, b) {
      return new Date(a.submittedAt) - new Date(b.submittedAt)
        || String(a.name).localeCompare(String(b.name));
    });
    var confirmed = 0, waitlisted = 0;
    live.forEach(function (r) {
      if (!capacity || confirmed < capacity) { r.status = 'confirmed'; confirmed++; }
      else if (waitlistCap && waitlisted >= waitlistCap) { r.status = 'cancelled'; }
      else { r.status = 'waitlisted'; waitlisted++; }
    });
    return regs;
  };

  /* ---------- offline-verifiable certificate ids ----------
     Embeds a signature so a certificate can be checked with no
     hosted verification page — the coordinator holds the secret. */
  FF.signCertificate = function (secret, eventId, regId) {
    var body = 'CERT1|' + eventId + '|' + regId;
    return body + '|' + FF.hmacSha256Hex(secret, body).slice(0, 12);
  };
  FF.verifyCertificate = function (secret, eventId, raw) {
    var p = String(raw || '').split('|');
    if (p.length !== 4 || p[0] !== 'CERT1' || p[1] !== eventId) return { ok: false, reason: 'malformed' };
    var body = 'CERT1|' + p[1] + '|' + p[2];
    var expect = FF.hmacSha256Hex(secret, body).slice(0, 12);
    if (expect !== p[3]) return { ok: false, reason: 'bad-signature' };
    return { ok: true, regId: p[2] };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* v3 layer — accounts, scheduling, clash detection, dynamic sheets.
   Loaded after the v1/v2 IIFEs so nothing above changes shape. */
require('./core3.js');
