/* ============================================================
   FormFlow — tests for the Google-Forms-style question types
   (multiple choice + linear scale), and the option plumbing that
   keeps a list of choices intact from builder to sheet.
   Run: node form-types-tests.js
   ============================================================ */
'use strict';
const FF = require('./core.js');
require('./core3.js');

let pass = 0, fail = 0;
const rows = [];
function ok(name, cond, detail) {
  if (cond) { pass++; rows.push(['PASS', name, detail]); }
  else { fail++; rows.push(['FAIL', name, detail]); }
}
function group(t) { rows.push(['GROUP', t]); }
const W = 78;

/* ---------------------------------------------------------------- A */
group('A · the new types exist and are offerable');

ok('multiple choice is a known field type', FF.FIELD_TYPES.includes('choice'));
ok('linear scale is a known field type', FF.FIELD_TYPES.includes('scale'));

/* ---------------------------------------------------------------- B */
group('B · multiple choice — tick any');

const mcEvent = (extra) => ({ fields: [Object.assign({
  key: 'langs', label: 'Languages you use', type: 'choice', required: true,
  options: ['Python', 'JavaScript', 'C++', 'Java']
}, extra || {})] });

{
  const r = FF.validateSubmission(mcEvent(), { langs: 'Python, C++' });
  ok('two valid options are accepted', r.ok, JSON.stringify(r.errors));
  ok('the answer stays one string, comma separated', r.clean.langs === 'Python, C++', r.clean.langs);

  const arr = FF.validateSubmission(mcEvent(), { langs: ['Python', 'Java'] });
  ok('an array from the browser is accepted too', arr.ok && arr.clean.langs === 'Python, Java', arr.clean.langs);

  const made = FF.validateSubmission(mcEvent(), { langs: 'Python, COBOL' });
  ok('an option nobody offered is rejected', !made.ok && /listed options/.test(made.errors.langs), made.errors.langs);

  const none = FF.validateSubmission(mcEvent(), { langs: '' });
  ok('a required choice group cannot be left empty', !none.ok, none.errors.langs);

  const optional = FF.validateSubmission(mcEvent({ required: false }), { langs: '' });
  ok('an optional choice group can be left empty', optional.ok, JSON.stringify(optional.errors));

  const messy = FF.validateSubmission(mcEvent(), { langs: '  Python ,, C++  ' });
  ok('stray spaces and empty picks are tidied', messy.ok && messy.clean.langs === 'Python, C++', messy.clean.langs);

  const capped = FF.validateSubmission(mcEvent({ maxChoices: 2 }), { langs: 'Python, C++, Java' });
  ok('a "pick at most N" limit is enforced', !capped.ok && /at most 2/.test(capped.errors.langs), capped.errors.langs);

  const atCap = FF.validateSubmission(mcEvent({ maxChoices: 2 }), { langs: 'Python, C++' });
  ok('exactly N picks is allowed', atCap.ok, JSON.stringify(atCap.errors));

  const freeText = FF.validateSubmission(mcEvent({ options: [] }), { langs: 'Anything at all' });
  ok('a choice group with no options accepts what is sent', freeText.ok, JSON.stringify(freeText.errors));
}

/* ---------------------------------------------------------------- C */
group('C · linear scale — 1 to N');

const scaleEvent = (extra) => ({ fields: [Object.assign({
  key: 'skill', label: 'Confidence', type: 'scale', required: true, min: 1, max: 5
}, extra || {})] });

{
  ok('a mid value is accepted', FF.validateSubmission(scaleEvent(), { skill: '3' }).ok);
  ok('the low end is accepted', FF.validateSubmission(scaleEvent(), { skill: '1' }).ok);
  ok('the high end is accepted', FF.validateSubmission(scaleEvent(), { skill: '5' }).ok);

  const high = FF.validateSubmission(scaleEvent(), { skill: '6' });
  ok('one above the top is rejected', !high.ok && /between 1 and 5/.test(high.errors.skill), high.errors.skill);

  const low = FF.validateSubmission(scaleEvent(), { skill: '0' });
  ok('zero is rejected when the scale starts at 1', !low.ok, low.errors.skill);

  const frac = FF.validateSubmission(scaleEvent(), { skill: '4.5' });
  ok('half a point is rejected — the scale is whole numbers', !frac.ok, frac.errors.skill);

  const words = FF.validateSubmission(scaleEvent(), { skill: 'very good' });
  ok('words are rejected', !words.ok, words.errors.skill);

  const empty = FF.validateSubmission(scaleEvent(), { skill: '' });
  ok('a required scale cannot be left empty', !empty.ok, empty.errors.skill);

  const ten = FF.validateSubmission(scaleEvent({ min: 0, max: 10 }), { skill: '0' });
  ok('a 0–10 scale accepts 0', ten.ok, JSON.stringify(ten.errors));

  const nps = FF.validateSubmission(scaleEvent({ min: 1, max: 10 }), { skill: '10' });
  ok('a 1–10 scale accepts 10', nps.ok, JSON.stringify(nps.errors));
}

/* ---------------------------------------------------------------- D */
group('D · old forms keep working');

{
  /* Every event created before today has only these types and no new keys. */
  const legacy = { fields: [
    { key: 'name', label: 'Full name', type: 'text', required: true },
    { key: 'email', label: 'Email', type: 'email', required: true },
    { key: 'track', label: 'Track', type: 'select', required: true, options: ['A', 'B'] },
    { key: 'ok', label: 'Agree', type: 'checkbox', required: false }
  ] };
  const r = FF.validateSubmission(legacy, { name: 'Dev', email: 'dev@gec.ac.in', track: 'A', ok: 'Yes' });
  ok('a pre-existing form still validates unchanged', r.ok, JSON.stringify(r.errors));
  ok('its checkbox still normalises to Yes', r.clean.ok === 'Yes', r.clean.ok);

  const bad = FF.validateSubmission(legacy, { name: 'Dev', email: 'dev@gec.ac.in', track: 'Z' });
  ok('its dropdown still rejects an unlisted value', !bad.ok, bad.errors.track);
}

/* ---------------------------------------------------------------- E */
group('E · the sheet gets one readable column each');

{
  const ev = { fields: [
    { key: 'langs', label: 'Languages', type: 'choice', options: ['Python', 'JS'] },
    { key: 'skill', label: 'Skill', type: 'scale', min: 1, max: 5 }
  ] };
  const r = FF.validateSubmission(ev, { langs: 'Python, JS', skill: '4' });
  ok('a multi-pick lands as "Python, JS" in one cell', r.clean.langs === 'Python, JS', r.clean.langs);
  ok('a scale lands as a plain number in its own cell', r.clean.skill === '4', r.clean.skill);

  /* toCSV takes rows of cells, which is what the exporter builds from the
     column list — mirror that here rather than inventing a second shape. */
  const csv = FF.toCSV([['Devi', 'Python, JS', '4']]);
  ok('a comma inside a cell is quoted so the CSV stays aligned',
    /"Python, JS"/.test(csv), csv);
  ok('the comma inside a cell does not create an extra column',
    csv.replace(/"[^"]*"/g, 'X').split(',').length === 3, csv.replace(/"[^"]*"/g, 'X'));
  ok('the value survives a round trip out of the CSV',
    csv.includes('Python, JS') && csv.split('"')[1] === 'Python, JS', csv.split('"')[1]);
}

console.log('  FORMFLOW — CHOICE & SCALE QUESTION TYPES');
console.log('═'.repeat(W));
for (const [st, name, detail] of rows) {
  if (st === 'GROUP') { console.log('\n  ' + name); continue; }
  console.log((st === 'PASS' ? '  ✓ ' : '  ✗ ') + name + (detail ? `  ⟨${detail}⟩` : ''));
}
console.log('\n' + '─'.repeat(W));
console.log(`  ${pass} passed, ${fail} failed, ${pass + fail} total`);
console.log('─'.repeat(W) + '\n');
process.exit(fail ? 1 : 0);
