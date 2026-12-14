/* ============================================================
   Import-layer adversarial tests.
   The coordinator's data now arrives as an untrusted spreadsheet,
   so parsing and trimming is where the bugs live.
   Run: node import-tests.js
   ============================================================ */
const FF = require('./core.js');

let pass = 0, fail = 0;
const rows = [];
function ok(group, name, cond, detail) {
  if (cond) { pass++; rows.push(['PASS', group, name, detail]); }
  else { fail++; rows.push(['FAIL', group, name, detail]); }
}

/* ---------------- CSV parsing ---------------- */
{
  const g = 'A. CSV parsing';

  let r = FF.parseCSV('a,b\n1,2');
  ok(g, 'plain two-column', r.rows.length === 1 && r.rows[0].a === '1', JSON.stringify(r.rows[0]));

  r = FF.parseCSV('a,b\n"x,y",2');
  ok(g, 'comma inside quotes stays in one field', r.rows[0].a === 'x,y', r.rows[0].a);

  r = FF.parseCSV('a,b\n"line1\nline2",2');
  ok(g, 'newline inside quotes stays in one field', r.rows[0].a === 'line1\nline2', JSON.stringify(r.rows[0].a));

  r = FF.parseCSV('a,b\n"he said ""hi""",2');
  ok(g, 'doubled quotes unescape', r.rows[0].a === 'he said "hi"', r.rows[0].a);

  r = FF.parseCSV('\uFEFFa,b\n1,2');
  ok(g, 'UTF-8 BOM stripped from first header', r.headers[0] === 'a', JSON.stringify(r.headers[0]));

  r = FF.parseCSV('a,b\r\n1,2\r\n');
  ok(g, 'CRLF line endings handled', r.rows.length === 1 && r.rows[0].b === '2');

  r = FF.parseCSV('a,b\n1,2\n\n\n');
  ok(g, 'trailing blank rows dropped', r.rows.length === 1, `rows=${r.rows.length}`);

  r = FF.parseCSV('a,b,c\n1,2');
  ok(g, 'ragged short row padded, not crashed', r.rows[0].c === '', JSON.stringify(r.rows[0]));

  r = FF.parseCSV('a,b\n1,2,3,4');
  ok(g, 'ragged long row ignored safely', r.rows[0].a === '1' && r.rows[0].b === '2');

  r = FF.parseCSV('a,b\n,\n1,2');
  ok(g, 'all-empty row skipped', r.rows.length === 1, `rows=${r.rows.length}`);

  r = FF.parseCSV('');
  ok(g, 'empty input returns empty, no throw', r.rows.length === 0 && r.headers.length === 0);

  r = FF.parseCSV(null);
  ok(g, 'null input returns empty, no throw', r.rows.length === 0);

  r = FF.parseCSV('a,b\n"unclosed quote,2');
  ok(g, 'unclosed quote does not throw', Array.isArray(r.rows) && r.rows.length >= 0, `rows=${r.rows.length}`);

  r = FF.parseCSV('a,a,a\n1,2,3');
  ok(g, 'duplicate header names do not throw', r.rows.length === 1, JSON.stringify(r.headers));

  r = FF.parseCSV('Name,Name\none,two');
  ok(g, 'duplicate headers keep last value (documented quirk)', r.rows[0].Name === 'two', r.rows[0].Name);
}

/* ---------------- column mapping ---------------- */
{
  const g = 'B. Column mapping';

  let m = FF.guessMapping(['Timestamp', 'Full Name', 'Email Address', 'Phone Number', 'College Name', 'Choose your event']);
  ok(g, 'Google Forms headers all mapped',
    m.name === 'Full Name' && m.email === 'Email Address' && m.phone === 'Phone Number' &&
    m.college === 'College Name' && m.track === 'Choose your event' && m.timestamp === 'Timestamp',
    JSON.stringify(m));

  m = FF.guessMapping(['Name', 'Email', 'Mobile', 'Institution', 'Track']);
  ok(g, 'shorter common headers mapped', m.name === 'Name' && m.phone === 'Mobile', JSON.stringify(m));

  m = FF.guessMapping(['Timestamp', 'Score']);
  ok(g, 'unmappable headers leave fields absent, no throw', !m.name && !m.email, JSON.stringify(m));

  m = FF.guessMapping([]);
  ok(g, 'empty header list is safe', Object.keys(m).length === 0);
}

/* ---------------- row mapping ---------------- */
{
  const g = 'C. Row normalisation';
  const map = { name: 'Full Name', email: 'Email', phone: 'Phone', timestamp: 'Timestamp' };

  let r = FF.mapRow({ 'Full Name': '  Ananya   Rajan  ', 'Email': 'A@Ex.COM ', 'Phone': '98470 12345', 'Timestamp': '2026-12-01 10:00' }, map, 0);
  ok(g, 'whitespace collapsed in name', r.name === 'Ananya Rajan', JSON.stringify(r.name));
  ok(g, 'email lowercased and trimmed', r.email === 'a@ex.com', r.email);
  ok(g, 'phone normalised to E.164', r.phone === '+919847012345', r.phone);
  ok(g, 'timestamp parsed', /^2026-12-01T/.test(r.submittedAt), r.submittedAt);
  ok(g, 'raw values preserved in answers', r.answers['Full Name'] === '  Ananya   Rajan  ');

  r = FF.mapRow({ 'Full Name': 'X', 'Email': 'bad', 'Phone': '123' }, map, 3);
  ok(g, 'invalid email yields null, not a crash', r.email === null, String(r.email));
  ok(g, 'invalid phone yields null', r.phone === null, String(r.phone));

  r = FF.mapRow({ 'Full Name': 'X' }, map, 5);
  ok(g, 'missing timestamp falls back, keeps order', !!r.submittedAt && !isNaN(Date.parse(r.submittedAt)));

  r = FF.mapRow({ 'Full Name': 'X', 'Email': 'a@b.com', 'Phone': '9847012345', 'Timestamp': 'not a date' }, map, 1);
  ok(g, 'unparseable timestamp does not produce Invalid Date', !/Invalid/.test(r.submittedAt), r.submittedAt);

  // Malayalam survives
  r = FF.mapRow({ 'Full Name': 'അനന്യ രാജൻ', 'Email': 'm@e.com', 'Phone': '9847011111' }, map, 0);
  ok(g, 'Malayalam name survives mapping', r.name === 'അനന്യ രാജൻ', r.name);
}

/* ---------------- duplicates ---------------- */
{
  const g = 'D. Duplicate detection';

  const regs = [
    { regId: 'A', name: 'Ananya R', email: 'a@x.com', phone: '+919847000001', submittedAt: '2026-12-01T10:00:00Z' },
    { regId: 'B', name: 'Ananya R', email: 'b@x.com', phone: '+919847000002', submittedAt: '2026-12-01T10:05:00Z' },
    { regId: 'C', name: 'C', email: 'a@x.com', phone: '+919847000003', submittedAt: '2026-12-01T10:10:00Z' }
  ];
  let groups = FF.findDuplicateGroups(regs);
  ok(g, 'two different "Ananya R" are NOT duplicates',
    !groups.some(x => x.regs.length === 2 && x.regs.every(r => r.name === 'Ananya R')), JSON.stringify(groups));

  ok(g, 'same email IS a duplicate', groups.some(x => x.on === 'email' && x.matched === 'a@x.com'), JSON.stringify(groups.map(x => x.on)));

  const regs2 = [
    { regId: 'A', name: 'X', email: 'x@x.com', phone: '+919847000009', submittedAt: '2026-12-01T10:00:00Z' },
    { regId: 'B', name: 'Y', email: 'y@x.com', phone: '+919847000009', submittedAt: '2026-12-01T10:01:00Z' }
  ];
  groups = FF.findDuplicateGroups(regs2);
  ok(g, 'same phone, different name → duplicate on phone', groups.length === 1 && groups[0].on === 'phone', JSON.stringify(groups));

  const noContact = [
    { regId: 'A', name: 'X', email: null, phone: null, submittedAt: '2026-12-01T10:00:00Z' },
    { regId: 'B', name: 'Y', email: null, phone: null, submittedAt: '2026-12-01T10:01:00Z' }
  ];
  ok(g, 'rows with no email/phone are not falsely grouped', FF.findDuplicateGroups(noContact).length === 0);

  // Regression: preview rows have no regId. An id-based group key collapsed
  // to "undefined|undefined" and suppressed every group after the first.
  const twoGroups = [
    { name: 'Ananya Rajan', email: 'a@x.com', phone: '+919847000021', submittedAt: '2026-12-01T09:00:00Z' },
    { name: 'Ananya Rajan', email: 'a@x.com', phone: '+919847000021', submittedAt: '2026-12-01T09:05:00Z' },
    { name: 'R Rajesh', email: 'r1@x.com', phone: '+919847055555', submittedAt: '2026-12-01T09:44:00Z' },
    { name: 'Rajesh R', email: 'r2@x.com', phone: '+919847055555', submittedAt: '2026-12-01T09:47:00Z' }
  ];
  const tg = FF.findDuplicateGroups(twoGroups);
  ok(g, 'two distinct duplicate groups both reported (regId-less rows)',
    tg.length === 2 && tg.some(x => x.on === 'email') && tg.some(x => x.on === 'phone'),
    tg.map(x => x.on + ':' + x.matched).join(', '));

  ok(g, 'no regId needed for grouping', tg.every(gp => gp.regs.every(r => r.name)));

  const cancelled = [
    { regId: 'A', name: 'X', email: 'x@x.com', phone: '+919847000011', status: 'confirmed', submittedAt: '2026-12-01T10:00:00Z' },
    { regId: 'B', name: 'X', email: 'x@x.com', phone: '+919847000012', status: 'cancelled', submittedAt: '2026-12-01T10:01:00Z' }
  ];
  ok(g, 'cancelled rows excluded from duplicate groups', FF.findDuplicateGroups(cancelled).length === 0);
}

/* ---------------- capacity trimming ---------------- */
{
  const g = 'E. Capacity after the fact';

  const mk = (n, minute) => ({ regId: 'R' + n, name: 'P' + n, email: `p${n}@x.com`, phone: null, status: 'confirmed', submittedAt: `2026-12-01T10:${String(minute).padStart(2, '0')}:00Z` });

  // deliberately out of order — earliest must win
  const regs = [mk(3, 30), mk(1, 10), mk(2, 20)];
  FF.assignCapacity(regs, 2, null);
  const byId = Object.fromEntries(regs.map(r => [r.regId, r.status]));
  ok(g, 'earliest two confirmed regardless of input order',
    byId.R1 === 'confirmed' && byId.R2 === 'confirmed' && byId.R3 === 'waitlisted', JSON.stringify(byId));

  const regs2 = [mk(1, 1), mk(2, 2), mk(3, 3), mk(4, 4)];
  FF.assignCapacity(regs2, 1, 2);
  const s2 = regs2.map(r => r.status);
  ok(g, 'waitlist cap respected, overflow dropped',
    s2[0] === 'confirmed' && s2[1] === 'waitlisted' && s2[2] === 'waitlisted' && s2[3] === 'cancelled', JSON.stringify(s2));

  const regs3 = [mk(1, 1), mk(2, 2)];
  FF.assignCapacity(regs3, null, null);
  ok(g, 'no capacity set → everyone confirmed', regs3.every(r => r.status === 'confirmed'));

  const regs4 = [mk(1, 1), mk(2, 2)];
  regs4[0].status = 'cancelled';
  FF.assignCapacity(regs4, 1, null);
  ok(g, 'cancelled rows stay cancelled and do not consume a seat',
    regs4[0].status === 'cancelled' && regs4[1].status === 'confirmed', JSON.stringify(regs4.map(r => r.status)));

  // 400 responses for a 120-seat room
  const big = Array.from({ length: 400 }, (_, i) => mk(i, i % 60));
  FF.assignCapacity(big, 120, 50);
  const c = big.filter(r => r.status === 'confirmed').length;
  const w = big.filter(r => r.status === 'waitlisted').length;
  ok(g, '400 responses → exactly 120 confirmed, 50 waitlisted',
    c === 120 && w === 50, `confirmed=${c} waitlisted=${w}`);
}

/* ---------------- certificates ---------------- */
{
  const g = 'F. Offline certificates';

  const t = FF.signCertificate('SECRET', 'TF27', 'TF27-ABC1234');
  ok(g, 'certificate id is signed', /^CERT1\|TF27\|TF27-ABC1234\|[0-9a-f]{12}$/.test(t), t);

  ok(g, 'valid signature verifies offline', FF.verifyCertificate('SECRET', 'TF27', t).ok);
  ok(g, 'wrong secret rejected', !FF.verifyCertificate('WRONG', 'TF27', t).ok);
  ok(g, 'wrong event rejected', !FF.verifyCertificate('SECRET', 'OTHER', t).ok);

  const tampered = t.replace('TF27-ABC1234', 'TF27-ZZZ9999');
  ok(g, 'tampered regId rejected', !FF.verifyCertificate('SECRET', 'TF27', tampered).ok);

  ok(g, 'garbage rejected cleanly', !FF.verifyCertificate('SECRET', 'TF27', 'nonsense').ok);
}

/* ---------------- report ---------------- */
const groups = [...new Set(rows.map(r => r[1]))];
console.log('\n' + '═'.repeat(78));
console.log('  FORMFLOW — IMPORT LAYER ADVERSARIAL TESTS');
console.log('═'.repeat(78));
for (const g of groups) {
  console.log('\n' + g);
  for (const [, , name, detail] of rows.filter(r => r[1] === g)) {
    const st = rows.find(r => r[1] === g && r[2] === name)[0];
    console.log(`${st === 'PASS' ? '  ✓' : '  ✗'} ${name}${detail ? `  ⟨${detail}⟩` : ''}`);
  }
}
console.log('\n' + '─'.repeat(78));
console.log(`  ${pass} passed, ${fail} failed, ${pass + fail} total`);
console.log('─'.repeat(78) + '\n');
process.exit(fail ? 1 : 0);
