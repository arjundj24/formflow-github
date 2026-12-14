/* ============================================================
   Seed a clean, presentable demo workspace.
   Run with the server STOPPED:  node seed-demo.js && node server.js
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const FF = require('./core.js');
// auth.js is what attaches the native password primitives to FF, so it has to
// be required even though this script does not mount any routes.
require('./auth.js');

const DATA = path.join(__dirname, 'data', 'db.json');
const now = () => new Date().toISOString();
const id = (p, n) => p + '-' + crypto.randomBytes(8).toString('hex').slice(0, n || 8).toUpperCase();
const slug = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const db = { users: [], sessions: [], workspaces: [], events: [], regs: [], seq: 1, migratedV3: true };

/* ---------- the organiser ---------- */
const user = {
  id: 'USR-DEMO0001',
  email: 'demo@formflow.local',
  name: 'Ananya Rajan',
  passwordHash: FF.hashPasswordNative('formflow-demo'),
  provider: 'password',
  avatar: 'AR',
  createdAt: now(),
  activeWorkspaceId: 'WSP-DEMO0001'
};
db.users.push(user);

const ws = {
  id: 'WSP-DEMO0001',
  name: 'GEC Coding Club',
  slug: 'gec-coding-club',
  college: 'Government Engineering College, Palakkad',
  ownerId: user.id,
  members: [],
  createdAt: now()
};
db.workspaces.push(ws);

/* ---------- three events, two of which deliberately clash ---------- */
const events = [
  {
    title: 'Hackathon 2027', slug: 'hackathon-2027', publicSlug: 'hackathon-2027-' + crypto.randomBytes(3).toString('hex'),
    tagline: 'Twelve hours, one build, three judges and too much coffee.',
    venue: 'Main Auditorium', startsAt: '2027-02-12T09:00', endsAt: '2027-02-12T17:00',
    deadline: '2027-02-08', capacity: 60, waitlistCap: 20,
    fields: [
      { key: 'name', label: 'Full name', type: 'text', required: true, maxLength: 120, placeholder: 'As on your college ID' },
      { key: 'email', label: 'Email address', type: 'email', required: true, placeholder: 'you@college.ac.in' },
      { key: 'phone', label: 'Phone number', type: 'phone', required: true, placeholder: '+91 98765 43210' },
      { key: 'college', label: 'College', type: 'college', required: true, maxLength: 120, placeholder: 'e.g. GEC Palakkad' },
      { key: 'team_size', label: 'Team size', type: 'select', required: true, options: ['1', '2', '3', '4'] },
      { key: 'tshirt_size', label: 'T-shirt size', type: 'select', required: false, options: ['S', 'M', 'L', 'XL', 'XXL'] },
      { key: 'diet', label: 'Food preference', type: 'select', required: false, options: ['Vegetarian', 'Non-vegetarian'] }
    ]
  },
  {
    title: 'Web Workshop', slug: 'web-workshop', publicSlug: 'web-workshop-' + crypto.randomBytes(3).toString('hex'),
    tagline: 'Build and deploy your first real page in two hours. Bring a laptop.',
    venue: 'CS Lab 2', startsAt: '2027-02-12T10:00', endsAt: '2027-02-12T12:00',
    deadline: '2027-02-10', capacity: 30, waitlistCap: 10,
    fields: [
      { key: 'name', label: 'Full name', type: 'text', required: true, maxLength: 120 },
      { key: 'email', label: 'Email address', type: 'email', required: true },
      { key: 'phone', label: 'Phone number', type: 'phone', required: true },
      { key: 'college', label: 'College', type: 'college', required: true },
      { key: 'laptop', label: 'Bringing your own laptop?', type: 'select', required: true, options: ['Yes', 'No — need one arranged'] }
    ]
  },
  {
    title: 'Design Sprint', slug: 'design-sprint', publicSlug: 'design-sprint-' + crypto.randomBytes(3).toString('hex'),
    tagline: 'A half-day of user research, paper prototyping and honest critique.',
    venue: 'Seminar Hall', startsAt: '2027-02-13T09:00', endsAt: '2027-02-13T13:00',
    deadline: '2027-02-11', capacity: 25, waitlistCap: null,
    fields: [
      { key: 'name', label: 'Full name', type: 'text', required: true, maxLength: 120 },
      { key: 'email', label: 'Email address', type: 'email', required: true },
      { key: 'phone', label: 'Phone number', type: 'phone', required: true },
      { key: 'college', label: 'College', type: 'college', required: true },
      { key: 'portfolio', label: 'Portfolio link', type: 'text', required: false, placeholder: 'Optional' }
    ]
  }
];

const made = events.map((e, i) => {
  const ev = Object.assign({}, e, {
    id: id('EVT', 6).replace('EVT-', 'EV'),
    workspaceId: ws.id,
    ownerId: user.id,
    status: 'published',
    acceptingResponses: true,
    schemaVersion: 1,
    secret: crypto.randomBytes(32).toString('hex'),
    createdAt: now()
  });
  ev.formHash = FF.hmacSha256Hex(ev.secret, JSON.stringify(ev.fields)).slice(0, 12);
  db.events.push(ev);
  return ev;
});

/* ---------- registrations ---------- */
const people = [
  ['Ananya Rajan', 'ananya.rajan@gec.ac.in', '9847012345', 'GEC Palakkad'],
  ['Rahul Pillai', 'rahul.pillai@nitc.ac.in', '9846123456', 'NIT Calicut'],
  ['Meera Suresh', 'meera.suresh@gec.ac.in', '9895234567', 'GEC Thrissur'],
  ['Dev Krishnan', 'dev.krishnan@cusat.ac.in', '9847345678', 'CUSAT'],
  ['അനന്യ രാജൻ', 'malayalam@gec.ac.in', '9744567890', 'GEC Palakkad'],
  ['Nikhil "Nick" Menon', 'nikhil.menon@nitc.ac.in', '9845678901', 'NIT Calicut'],
  ['Fatima Beevi', 'fatima.beevi@gec.ac.in', '9896789012', 'GEC Thrissur'],
  ['Arjun Nair', 'arjun.nair@cusat.ac.in', '9847890123', 'CUSAT'],
  ['Sneha Kurup', 'sneha.kurup@gec.ac.in', '9748901234', 'GEC Palakkad'],
  ['Vivek Menon', 'vivek.menon@tkm.ac.in', '9899012345', 'TKM College'],
  ['Lakshmi P', 'lakshmi.p@gec.ac.in', '9866123456', 'GEC Kannur'],
  ['R Rajesh', 'rajesh.r@gec.ac.in', '9847055555', 'GEC Idukki']
];

let minute = 0;
function addReg(ev, person, extra, opts) {
  opts = opts || {};
  const [name, email, phone, college] = person;
  const answers = { name, email, phone, college };
  (ev.fields || []).forEach(f => {
    if (answers[f.key] !== undefined) return;
    if (f.key === 'team_size') answers[f.key] = String(1 + (minute % 4));
    else if (f.key === 'tshirt_size') answers[f.key] = ['S', 'M', 'L', 'XL'][minute % 4];
    else if (f.key === 'diet') answers[f.key] = minute % 3 === 0 ? 'Vegetarian' : 'Non-vegetarian';
    else if (f.key === 'laptop') answers[f.key] = minute % 4 === 0 ? 'No — need one arranged' : 'Yes';
    else if (f.key === 'portfolio') answers[f.key] = minute % 2 === 0 ? 'https://dribbble.com/' + slug(name) : '';
  });
  Object.assign(answers, extra || {});
  const submitted = new Date(Date.UTC(2026, 11, 1, 9, 14 + minute, 2)).toISOString();
  minute += 7;
  const reg = {
    regId: ev.id + '-' + FF.randomId(7),
    eventId: ev.id,
    schemaVersion: ev.schemaVersion,
    submittedAt: submitted,
    answers,
    name: FF.normName(name),
    email: FF.normEmail(email),
    phone: FF.normPhone(phone),
    status: opts.status || 'confirmed',
    checkedInAt: opts.checkedIn ? new Date(Date.UTC(2027, 1, 12, 4, 10 + minute)).toISOString() : null,
    certificateId: null
  };
  reg.ticket = FF.signTicket(ev.secret, ev.id, reg.regId);
  if (opts.certificate) reg.certificateId = FF.signCertificate(ev.secret, ev.id, reg.regId);
  db.regs.push(reg);
  return reg;
}

const [hack, web, design] = made;

/* Hackathon: most of the club, some checked in and certified */
people.forEach((p, i) => addReg(hack, p, null, {
  checkedIn: i < 6,
  certificate: i < 6
}));

/* One deliberate duplicate submission on the hackathon (the same student twice) */
const dup = addReg(hack, people[0], null, { status: 'cancelled' });
dup.cancelledReason = 'duplicate';

/* Web workshop: a subset — and three of them are ALSO in the hackathon,
   so the clash list has real, explainable entries. */
[0, 3, 7, 2, 8, 10].forEach((idx, i) => {
  addReg(web, people[idx], null, { checkedIn: i < 2, certificate: i < 2 });
});

/* Design sprint: the next day, so it does not clash with anything */
[2, 6, 10, 11, 1].forEach(idx => addReg(design, people[idx]));

/* A waitlisted person on the web workshop to show the state */
const wl = addReg(web, ['Kavya Ramesh', 'kavya.ramesh@gec.ac.in', '9840011223', 'GEC Palakkad'], null, { status: 'waitlisted' });

/* ------------------------------------------------------------
   A legacy "TechFest 2027" event (id TF27) so the v2 mechanics
   suite (api-tests.js) has the fixture it was written against:
   Google-Forms CSV import, duplicate groups, capacity rebalancing.
   It is a normal event inside the same workspace — not a special case.
   ------------------------------------------------------------ */
const legacy = {
  id: 'TF27',
  slug: 'techfest-2027',
  publicSlug: 'techfest-2027-' + crypto.randomBytes(3).toString('hex'),
  workspaceId: ws.id,
  ownerId: user.id,
  title: 'TechFest 2027',
  tagline: 'The annual inter-college fest. Registrations were collected on a Google Form.',
  venue: 'Main Auditorium, Govt. Engineering College',
  startsAt: '2027-02-20T09:00',
  endsAt: '2027-02-20T17:00',
  deadline: null,
  capacity: 120,
  waitlistEnabled: true,
  waitlistCap: 40,
  status: 'published',
  acceptingResponses: true,
  schemaVersion: 1,
  secret: crypto.randomBytes(32).toString('hex'),
  createdAt: now(),
  fields: [
    { key: 'name', label: 'Full name', type: 'text', required: true, maxLength: 120, placeholder: 'As on your college ID' },
    { key: 'email', label: 'Email address', type: 'email', required: true, placeholder: 'you@college.ac.in' },
    { key: 'phone', label: 'Phone number', type: 'phone', required: true, placeholder: '+91 98765 43210' },
    { key: 'college', label: 'College', type: 'college', required: true, maxLength: 120 },
    { key: 'track', label: 'Choose your event', type: 'select', required: true, options: ['Hackathon', 'Web workshop', 'Design sprint'] }
  ]
};
legacy.formHash = FF.hmacSha256Hex(legacy.secret, JSON.stringify(legacy.fields)).slice(0, 12);
db.events.push(legacy);

/* The same eight people the original seed had, so the import tests find the
   duplicate groups they expect when they append the sample Google export. */
[['Ananya Rajan', 'ananya.r@example.com', '9847012345', 'GEC Palakkad', 'Hackathon'],
 ['Rahul Pillai', 'rahul.p@example.com', '9846123456', 'NIT Calicut', 'Web workshop'],
 ['Meera Suresh', 'meera.s@example.com', '9895234567', 'GEC Thrissur', 'Design sprint'],
 ['Dev Krishnan', 'dev.k@example.com', '9847345678', 'CUSAT', 'Hackathon'],
 ['അനന്യ രാജൻ', 'malayalam@example.com', '9744567890', 'GEC Palakkad', 'Web workshop'],
 ['Nikhil "Nick" Menon', 'nikhil.m@example.com', '9845678901', 'NIT Calicut', 'Hackathon'],
 ['Fatima Beevi', 'fatima.b@example.com', '9896789012', 'GEC Thrissur', 'Design sprint'],
 ['Arjun Nair', 'arjun.n@example.com', '9847890123', 'CUSAT', 'Web workshop']
].forEach(([name, email, phone, college, track], i) => {
  const submitted = new Date(Date.UTC(2026, 11, 1, 9, 20 + minute, 0)).toISOString();
  minute += 9;
  const reg = {
    regId: 'TF27-' + FF.randomId(7),
    eventId: 'TF27',
    schemaVersion: 1,
    submittedAt: submitted,
    answers: { name, email, phone, college, track },
    name: FF.normName(name),
    email: FF.normEmail(email),
    phone: FF.normPhone(phone),
    status: 'confirmed',
    checkedInAt: i < 5 ? new Date(Date.UTC(2027, 1, 20, 4, 15 + i * 4)).toISOString() : null,
    certificateId: null
  };
  reg.ticket = FF.signTicket(legacy.secret, legacy.id, reg.regId);
  if (i < 5) reg.certificateId = FF.signCertificate(legacy.secret, legacy.id, reg.regId);
  db.regs.push(reg);
});

fs.mkdirSync(path.dirname(DATA), { recursive: true });
/* Never destroy the previous database without keeping a copy of it. A reseed
   is the single most dangerous command in this repo: it wipes every account,
   event and registration. */
try {
  const fs2 = require('fs');
  const path2 = require('path');
  const bdir = path2.join(path2.dirname(DATA), 'backups');
  fs2.mkdirSync(bdir, { recursive: true });
  if (fs2.existsSync(DATA)) {
    const t = new Date();
    const p2 = n => String(n).padStart(2, '0');
    const stamp = `${t.getFullYear()}${p2(t.getMonth() + 1)}${p2(t.getDate())}-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}`;
    fs2.copyFileSync(DATA, path2.join(bdir, `pre-${stamp}-before-seed.json`));
    console.log('  backup    previous database saved to data/backups/pre-' + stamp + '-before-seed.json');
  }
} catch (e) {
  console.log('  warning   could not back up the previous database:', e.message);
}
fs.writeFileSync(DATA, JSON.stringify(db, null, 1));

console.log('Seeded demo workspace');
console.log('  login     demo@formflow.local / formflow-demo');
console.log('  workspace ' + ws.name);
made.forEach(e => {
  const c = db.regs.filter(r => r.eventId === e.id);
  console.log(`  event     ${e.title}  ${e.startsAt} → ${e.endsAt.slice(11)}  (${c.length} regs)  /f/${e.publicSlug}`);
});
console.log(`  total     ${db.regs.length} registrations`);
