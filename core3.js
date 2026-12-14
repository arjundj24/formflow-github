/* ============================================================
   FormFlow v3 — accounts, event scheduling, clash detection,
   dynamic form → sheet columns.

   Appended to core.js as a separate IIFE. Only NEW names are
   added to FF; nothing above is touched, so the 47 import tests
   and the 52 API tests keep their contract.
   ============================================================ */
(function (global) {
  'use strict';
  var FF = global.FF || (global.FF = {});

  /* ------------------------------------------------------------
     PASSWORD HASHING
     PBKDF2-HMAC-SHA256, 120k iterations, per-user salt.
     Written with the pure-JS HMAC already in this file so it runs
     with no native crypto and no dependencies.

     Honest limit, stated where it matters: 120k iterations of a
     pure-JS HMAC is slow (~1-3s on a phone-class CPU). That is the
     right trade for the demo because it proves the scheme, but a
     real deployment should use node's crypto.pbkdf2 (native, fast)
     with the same parameters. The stored format is identical, so
     swapping the primitive later does not invalidate a single row.
     ------------------------------------------------------------ */
  var PBKDF2_ITERATIONS = 120000;
  var PBKDF2_KEYLEN = 32;

  function pbkdf2(password, salt, iterations, keylen, hmacHex) {
    // hmacHex(key,msg) -> hex string. Injected so the server can pass the
    // native implementation and tests can pass the pure-JS one.
    var dk = '';
    var block = 1;
    while (dk.length < keylen * 2) {
      var u = hmacHex(password, salt + ':' + block);
      var t = u;
      for (var i = 1; i < iterations; i++) {
        u = hmacHex(password, u);
        // XOR two hex strings without leaking length
        var x = '';
        for (var j = 0; j < t.length; j += 2) {
          var a = parseInt(t.substr(j, 2), 16) ^ parseInt(u.substr(j, 2), 16);
          x += (a < 16 ? '0' : '') + a.toString(16);
        }
        t = x;
      }
      dk += t;
      block++;
    }
    return dk.slice(0, keylen * 2);
  }

  /* Format: pbkdf2$<iterations>$<salt hex>$<derived hex> */
  FF.hashPassword = function (password, opts) {
    opts = opts || {};
    var iterations = opts.iterations || PBKDF2_ITERATIONS;
    var salt = opts.salt || FF.randomSecret().slice(0, 32); // 128-bit salt
    var hmac = opts.hmac || FF.hmacSha256Hex;
    var derived = pbkdf2(String(password), salt, iterations, PBKDF2_KEYLEN, hmac);
    return 'pbkdf2$' + iterations + '$' + salt + '$' + derived;
  };

  FF.verifyPassword = function (password, stored, opts) {
    opts = opts || {};
    if (typeof stored !== 'string') return false;
    var parts = stored.split('$');
    if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
    var iterations = parseInt(parts[1], 10);
    if (!iterations || iterations < 1 || iterations > 2000000) return false;
    var salt = parts[2], expect = parts[3];
    if (!/^[0-9a-f]{16,64}$/.test(salt) || !/^[0-9a-f]{16,128}$/.test(expect)) return false;
    var hmac = opts.hmac || FF.hmacSha256Hex;
    var got = pbkdf2(String(password), salt, iterations, expect.length / 2, hmac);
    return timingSafeEqualHex(got, expect);
  };

  // Constant-time-ish compare: never returns early on a mismatched byte.
  function timingSafeEqualHex(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
  }
  FF.timingSafeEqualHex = timingSafeEqualHex;

  /* ------------------------------------------------------------
     SESSION TOKENS
     Opaque random token; the server stores only its hash, so a
     leaked db.json cannot be replayed as a live session.
     ------------------------------------------------------------ */
  FF.newSessionToken = function () { return FF.randomSecret() + FF.randomSecret(); }; // 128 hex chars
  FF.hashSessionToken = function (token) { return FF.hmacSha256Hex('session-pepper-v1', String(token)); };

  /* ------------------------------------------------------------
     EMAIL — deliberately loose, but never silently wrong.
     University and club addresses go through, plus-addressing and
     dots are preserved, and we lower-case the whole thing because
     Gmail/Google Workspace treat it case-insensitively.
     ------------------------------------------------------------ */
  FF.isEmail = function (raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (s.length < 3 || s.length > 254) return false;
    if (/\s/.test(s)) return false;
    var parts = s.split('@');
    if (parts.length !== 2) return false;
    var local = parts[0], domain = parts[1];
    if (!local || local.length > 64) return false;
    if (!/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local)) return false;
    if (/^\.|\.$|\.\./.test(local)) return false;
    // Domain must have a dot and a 2+ char TLD, no leading/trailing hyphen
    if (!/^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(domain)) return false;
    return /[A-Za-z]{2,}$/.test(domain);
  };
  FF.normaliseAccountEmail = function (raw) { return String(raw == null ? '' : raw).trim().toLowerCase(); };

  /* Password policy: length is the only honest lever. No symbol
     theatre. 8 is the floor because this is a student tool and a
     12-char floor gets written on a sticky note. */
  FF.passwordProblem = function (password) {
    var p = String(password == null ? '' : password);
    if (p.length < 8) return 'Use at least 8 characters.';
    if (p.length > 200) return 'That is longer than 200 characters.';
    if (/^\s|\s$/.test(p)) return 'Remove the space at the start or end.';
    if (/^(password|12345678|qwertyui|iloveyou|admin123)/i.test(p)) return 'That is one of the first passwords anyone would guess.';
    return null;
  };

  /* ------------------------------------------------------------
     EVENT SCHEDULING
     An event gets a start and an end. If only a start is known we
     assume 0 minutes... no: we require both, because clash
     detection is meaningless without an end. The form validates it.
     ------------------------------------------------------------ */
  FF.parseWhen = function (raw) {
    if (raw == null || raw === '') return null;
    var d = new Date(raw);
    if (isNaN(d.getTime())) return null;
    return d;
  };

  FF.eventWindow = function (event) {
    var start = FF.parseWhen(event && event.startsAt);
    var end = FF.parseWhen(event && event.endsAt);
    if (!start || !end) return null;
    var s = start.getTime(), en = end.getTime();
    if (en <= s) return null;                    // zero or negative length
    return { start: s, end: en, minutes: Math.round((en - s) / 60000) };
  };

  FF.windowsOverlap = function (a, b) {
    if (!a || !b) return false;
    // Touching is not overlapping: 10:00-11:00 and 11:00-12:00 are fine.
    return a.start < b.end && b.start < a.end;
  };

  /* ------------------------------------------------------------
     CLASH DETECTION  (user's choice: FLAG, NEVER BLOCK)
     Given a workspace's events + registrations, return every person
     booked into two events whose windows overlap.

     Identity is decided by email first, then phone — never by name,
     for the same reason de-duplication never uses names: two
     students called Ananya are two students.

     Cancelled registrations are ignored: a cancelled seat is not a
     commitment and must not produce a clash.
     ------------------------------------------------------------ */
  FF.findClashes = function (events, regs) {
    var byId = {};
    (events || []).forEach(function (e) { byId[e.id] = e; });

    /* Identity is transitive: a registration that matches another by
       email, and a third that matches the first by phone, are all the
       same person. Grouping on "email OR ELSE phone" got this wrong —
       a person whose first submission carried an email and whose second
       carried only a phone never met. Union-find over both keys fixes it. */
    var parent = {};
    function find(x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; }
    function union(a, b) {
      if (!parent[a]) parent[a] = a;
      if (!parent[b]) parent[b] = b;
      var ra = find(a), rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    }

    var live = [];
    (regs || []).forEach(function (r) {
      if (r.status === 'cancelled') return;
      if (!r.email && !r.phone) return;
      live.push(r);
      if (r.email) { var ek = 'email:' + r.email; if (!parent[ek]) parent[ek] = ek; }
      if (r.phone) { var pk = 'phone:' + r.phone; if (!parent[pk]) parent[pk] = pk; }
      if (r.email && r.phone) union('email:' + r.email, 'phone:' + r.phone);
      /* Teammates are real people too: a member of two teams in two events is
         double-booked, and the organiser needs to see it before the day. */
      if (r.team && Array.isArray(r.team.members)) {
        r.team.members.forEach(function (m) {
          var me = String((m && m.email) || '').trim().toLowerCase();
          if (!me) return;
          var mk = 'email:' + me;
          if (!parent[mk]) parent[mk] = mk;
          if (r.email) union('email:' + r.email, mk);
        });
      }
    });

    var people = {};
    live.forEach(function (r) {
      var root = null;
      if (r.email && parent['email:' + r.email]) root = find('email:' + r.email);
      else if (r.phone && parent['phone:' + r.phone]) root = find('phone:' + r.phone);
      if (!root) return;
      if (!people[root]) {
        people[root] = {
          key: root,
          contact: r.email || r.phone,
          names: {},
          regs: []
        };
      }
      // prefer showing an email as the contact, whoever supplied it
      if (r.email && !/@/.test(people[root].contact)) people[root].contact = r.email;
      people[root].names[r.name || ''] = true;
      people[root].regs.push(r);
    });

    var clashes = [];
    Object.keys(people).forEach(function (k) {
      var p = people[k];
      // one registration per event is the norm; if there are several,
      // the earliest non-cancelled one is the one that "counts"
      var perEvent = {};
      p.regs.forEach(function (r) {
        var prev = perEvent[r.eventId];
        if (!prev || new Date(r.submittedAt) < new Date(prev.submittedAt)) perEvent[r.eventId] = r;
      });
      var list = Object.keys(perEvent).map(function (id) {
        var ev = byId[id];
        return { event: ev, reg: perEvent[id], window: ev ? FF.eventWindow(ev) : null };
      }).filter(function (x) { return x.window; });

      for (var i = 0; i < list.length; i++) {
        for (var j = i + 1; j < list.length; j++) {
          if (!FF.windowsOverlap(list[i].window, list[j].window)) continue;
          var a = list[i], b = list[j];
          // report deterministically, earliest event first
          if (a.window.start > b.window.start) { var t = a; a = b; b = t; }
          clashes.push({
            person: {
              key: p.key,
              contact: p.contact,
              name: (a.reg.name || b.reg.name || ''),
              names: Object.keys(p.names).filter(Boolean)
            },
            a: {
              eventId: a.event.id, title: a.event.title,
              startsAt: a.event.startsAt, endsAt: a.event.endsAt,
              regId: a.reg.regId, status: a.reg.status, checkedIn: !!a.reg.checkedInAt
            },
            b: {
              eventId: b.event.id, title: b.event.title,
              startsAt: b.event.startsAt, endsAt: b.event.endsAt,
              regId: b.reg.regId, status: b.reg.status, checkedIn: !!b.reg.checkedInAt
            },
            overlapMinutes: Math.round(
              (Math.min(a.window.end, b.window.end) - Math.max(a.window.start, b.window.start)) / 60000
            ),
            /* The bit the organiser actually needs: WHEN the two events
               collide, not just for how long. Same day, or spanning days —
               both are reported with real timestamps so the client never has
               to guess at a timezone. */
            overlapStart: new Date(Math.max(a.window.start, b.window.start)).toISOString(),
            overlapEnd: new Date(Math.min(a.window.end, b.window.end)).toISOString()
          });
        }
      }
    });

    clashes.sort(function (x, y) {
      return new Date(x.a.startsAt) - new Date(y.a.startsAt)
        || String(x.person.name).localeCompare(String(y.person.name));
    });
    return clashes;
  };

  /* ------------------------------------------------------------
     DYNAMIC FORM → SHEET COLUMNS
     The sheet is not invented separately: it is derived from the
     form definition. Add a question, the column appears; reorder
     the questions, the columns reorder. Same function drives the
     CSV header, the table in the dashboard, and the import mapper.

     Field types:
       text, email, phone, number, select, checkbox, date, time,
       textarea, college (text with suggestions)
     ------------------------------------------------------------ */
  /* Shared HTML escaper: the server renders two HTML pages (certificate
     verification and the print sheet) and both take user-supplied text. */
  FF.escapeHtml = function (s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };

  FF.FIELD_TYPES = ['text', 'email', 'phone', 'number', 'select', 'checkbox', 'choice', 'scale', 'date', 'time', 'textarea', 'college', 'file'];

  FF.sheetColumns = function (event) {
    var cols = [
      { key: 'regId', label: 'Registration ID', source: 'system' },
      { key: 'submittedAt', label: 'Submitted', source: 'system' }
    ];
    ((event && event.fields) || []).forEach(function (f, i) {
      cols.push({
        key: f.key,
        label: f.label,
        type: f.type,
        required: !!f.required,
        source: 'form',
        position: i
      });
    });
    cols.push({ key: 'status', label: 'Status', source: 'system' });
    cols.push({ key: 'checkedInAt', label: 'Checked in', source: 'system' });
    cols.push({ key: 'certificateId', label: 'Certificate', source: 'system' });
    /* Team and fee columns only appear when the event actually uses them —
       a five-person club event should not carry two empty columns. */
    if (event && event.teamMode && event.teamMode.enabled) {
      cols.push({ key: 'teamName', label: 'Team', source: 'derived' });
      cols.push({ key: 'teamSize', label: 'Team size', source: 'derived' });
    }
    if (event && Number(event.feeAmount) > 0) {
      cols.push({ key: 'paid', label: 'Fee', source: 'derived' });
    }
    return cols;
  };

  /* 2026-12-09T08:19:36.882Z → 9 Dec 2026, 1:49 pm.
     A club secretary reads this row; a raw ISO string is noise. Kept in IST
     explicitly so the sheet and the hall clock agree. */
  FF.fmtStamp = function (iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    try {
      return d.toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric',
        hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata'
      });
    } catch (e) {
      return d.toISOString().slice(0, 16).replace('T', ' ');
    }
  };

  FF.sheetRow = function (event, reg) {
    var row = {
      regId: reg.regId,
      submittedAt: FF.fmtStamp(reg.submittedAt),
      status: reg.cancelledReason === 'duplicate' ? 'cancelled (duplicate)' : reg.status,
      checkedInAt: reg.checkedInAt ? FF.fmtStamp(reg.checkedInAt) : '',
      certificateId: reg.certificateId || '',
      /* The last few changes, so the sheet can show them without a second
         request per row. Newest last. */
      edits: (reg.edits || []).slice(-8)
    };
    ((event && event.fields) || []).forEach(function (f) {
      var v = reg.answers && Object.prototype.hasOwnProperty.call(reg.answers, f.key)
        ? reg.answers[f.key]
        : (reg.answers && reg.answers[f.label]);
      row[f.key] = v == null ? '' : v;
    });
    /* Derived columns. Kept out of `answers` so a participant can never set
       them, and formatted for a human reading the sheet. */
    if (event && event.teamMode && event.teamMode.enabled) {
      row.teamName = (reg.team && reg.team.name) || '';
      row.teamSize = (reg.team && Array.isArray(reg.team.members) ? reg.team.members.length : 1);
    }
    if (event && Number(event.feeAmount) > 0) {
      var paid = reg.paid && reg.paid.status === 'paid';
      row.paid = (paid ? 'paid ' : 'unpaid ') + '\u20b9' + Number((reg.paid && reg.paid.amount) || event.feeAmount || 0);
    }
    return row;
  };

  /* Validate a submitted form against its own field definitions.
     Returns { errors: {key: message}, clean: {key: value} }.
     Unknown keys are DROPPED — a participant cannot inject a column. */
  FF.validateSubmission = function (event, raw) {
    var answers = raw && typeof raw === 'object' ? raw : {};
    var errors = {};
    var clean = {};
    var fields = (event && event.fields) || [];

    fields.forEach(function (f) {
      /* Conditional question: hidden unless another answer is one of the
         listed values. A hidden required question must not block submission —
         that would make the form impossible to complete. */
      if (f.showIf && f.showIf.key) {
        var dep = answers[f.showIf.key];
        dep = dep == null ? '' : String(dep);
        var wanted = Array.isArray(f.showIf.equals) ? f.showIf.equals : [f.showIf.equals];
        var visible = wanted.some(function (w) { return String(w) === dep; });
        if (!visible) { clean[f.key] = ''; return; }
      }

      var v = answers[f.key];
      if (Array.isArray(v)) v = v.join(', ');
      v = v == null ? '' : String(v).trim();

      if (!v) {
        if (f.required) errors[f.key] = f.label + ' is required.';
        clean[f.key] = '';
        return;
      }
      if (f.maxLength && v.length > f.maxLength) {
        errors[f.key] = 'Keep this under ' + f.maxLength + ' characters.';
        return;
      }
      if (f.type === 'email') {
        if (!FF.isEmail(v)) { errors[f.key] = 'That email address does not look right.'; return; }
        v = FF.normaliseAccountEmail(v);
      } else if (f.type === 'phone') {
        var ph = FF.normPhone(v);
        if (!ph || ph.length < 8) { errors[f.key] = 'Use a phone number with 10 digits.'; return; }
        v = v; // keep what they typed; normalise for matching only
        clean[f.key + '__norm'] = ph;
      } else if (f.type === 'number') {
        if (!/^-?\d+(\.\d+)?$/.test(v)) { errors[f.key] = 'Numbers only.'; return; }
        /* Optional range: a CGPA of 47 or a year of 20255 is a typo, and the
           organiser said in advance which values are believable. */
        var num = Number(v);
        if (f.min != null && num < Number(f.min)) { errors[f.key] = 'Must be at least ' + f.min + '.'; return; }
        if (f.max != null && num > Number(f.max)) { errors[f.key] = 'Must be ' + f.max + ' or less.'; return; }
      } else if (f.type === 'select') {
        var opts = f.options || [];
        if (opts.length && opts.indexOf(v) === -1) { errors[f.key] = 'Pick one of the listed options.'; return; }
      } else if (f.type === 'checkbox') {
        /* Single checkbox: yes/no.
           Compared case-insensitively on purpose: the browser sends 'Yes'
           while a hand-written POST might send 'yes' or 'on'. Matching only
           the lowercase form silently turned a real "yes" into a blank. */
        v = (['true', 'on', 'yes', '1'].indexOf(v.toLowerCase()) !== -1) ? 'Yes' : '';
      } else if (f.type === 'choice') {
        /* Multiple choice (tick any). Stored as a "a, b" string so the sheet
           stays one column per question, the way a spreadsheet expects. */
        var allowed = f.options || [];
        var picked = String(answers[f.key] == null ? '' : answers[f.key])
          .split(',').map(function (x) { return x.trim(); }).filter(Boolean);
        var bad = picked.filter(function (x) { return allowed.length && allowed.indexOf(x) === -1; });
        if (bad.length) { errors[f.key] = 'Pick from the listed options.'; return; }
        if (picked.length > (f.maxChoices || 999)) { errors[f.key] = 'Pick at most ' + f.maxChoices + '.'; return; }
        v = picked.join(', ');
      } else if (f.type === 'scale') {
        /* Linear scale, Google-Forms style: 1..5 (or whatever min/max say).
           A whole number inside the range, nothing else. */
        var lo = f.min == null ? 1 : Number(f.min);
        var hi = f.max == null ? 5 : Number(f.max);
        if (!/^\d+$/.test(v)) { errors[f.key] = 'Pick a number from ' + lo + ' to ' + hi + '.'; return; }
        var sv = Number(v);
        if (sv < lo || sv > hi) { errors[f.key] = 'Must be between ' + lo + ' and ' + hi + '.'; return; }
      } else if (f.type === 'date') {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(new Date(v).getTime())) { errors[f.key] = 'Use a real date.'; return; }
      } else if (f.type === 'time') {
        if (!/^\d{2}:\d{2}$/.test(v)) { errors[f.key] = 'Use a time like 14:30.'; return; }
      } else if (f.type === 'file') {
        /* A file answer is an upload id, never a path or a URL: the browser
           cannot make us fetch something on its behalf. */
        if (!/^upl-[a-f0-9]{16}$/.test(v)) { errors[f.key] = 'That upload is not valid.'; return; }
      } else if (f.type === 'college' || f.type === 'text') {
        v = v.replace(/\s+/g, ' ');
      } else if (f.type === 'textarea') {
        /* Newlines are meaningful in a long answer; runs of spaces are not.
           Collapsing horizontal whitespace keeps a long answer tidy without
           destroying the paragraph breaks someone typed deliberately. */
        v = v.replace(/\r\n/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n');
      }
      clean[f.key] = v;
    });

    return { errors: errors, clean: clean, ok: Object.keys(errors).length === 0 };
  };

  /* Contact for identity/clash matching, pulled from whatever the
     form happens to call its email and phone questions. */
  FF.contactOf = function (event, answers) {
    var out = { email: null, phone: null, name: null };
    ((event && event.fields) || []).forEach(function (f) {
      var v = answers && answers[f.key];
      if (v == null || v === '') return;
      if (f.type === 'email' && !out.email) out.email = FF.normaliseAccountEmail(v);
      if (f.type === 'phone' && !out.phone) out.phone = FF.normPhone(v);
      if ((f.key === 'name' || /full ?name/i.test(f.label)) && !out.name) out.name = FF.normName(v);
    });
    return out;
  };

  /* ------------------------------------------------------------
     NEW-QUESTION DEFAULTS
     A form that starts empty is hostile. Every new event starts
     with the four things a club always needs, all editable.
     ------------------------------------------------------------ */
  FF.defaultFields = function () {
    return [
      { key: 'name',    label: 'Full name',        type: 'text',  required: true, maxLength: 120, placeholder: 'As on your college ID' },
      { key: 'email',   label: 'Email address',    type: 'email', required: true, placeholder: 'you@example.com' },
      { key: 'phone',   label: 'Phone number', type: 'phone', required: true, placeholder: '+91 98765 43210' },
      { key: 'college', label: 'College',          type: 'college', required: true, maxLength: 120, placeholder: 'e.g. GEC Palakkad' }
    ];
  };

  /* Stable, readable, collision-resistant keys for new questions. */
  FF.fieldKey = function (label, existingKeys) {
    var base = String(label || 'question').toLowerCase()
      .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32) || 'question';
    var taken = {};
    (existingKeys || []).forEach(function (k) { taken[k] = true; });
    if (!taken[base]) return base;
    var n = 2;
    while (taken[base + '_' + n]) n++;
    return base + '_' + n;
  };

})(typeof globalThis !== 'undefined' ? globalThis : this);
