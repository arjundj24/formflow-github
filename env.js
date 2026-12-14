'use strict';
/* ============================================================
   env.js — read a .env file, the way every other host does.

   There is no npm here, so there is no dotenv package. This is the whole job:
   `KEY=value` lines, `#` comments, optional surrounding quotes, and never
   overwrite something the real environment already set (the platform's values
   always win over a stray file on disk).

   Loaded first thing by server.js. Absent file is not an error.
   ============================================================ */

const fs = require('fs');
const path = require('path');

function parse(text) {
  const out = {};
  for (let line of String(text).split(/\r?\n/)) {
    if (/^\s*#/.test(line) || !line.trim()) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

function load(file) {
  const target = file || path.join(process.cwd(), '.env');
  let text;
  try { text = fs.readFileSync(target, 'utf8'); } catch (e) { return {}; }
  const parsed = parse(text);
  const applied = {};
  for (const [k, v] of Object.entries(parsed)) {
    if (process.env[k] === undefined) { process.env[k] = v; applied[k] = v; }
  }
  return applied;
}

module.exports = { load, parse };

/* `node -e "require('./env.js').load()"` prints nothing; server.js calls it. */
if (require.main === module) {
  const applied = Object.keys(load());
  console.log(applied.length
    ? 'Loaded ' + applied.length + ' setting(s) from .env: ' + applied.join(', ')
    : 'No .env file found (or every key in it was already set).');
}
