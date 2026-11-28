// Lists texts used with t()/tn() that are missing from the Lithuanian dictionaries.
//   node scripts/i18n-check.mjs          → report (exit 1 if anything is missing)
//   node scripts/i18n-check.mjs --json   → missing keys as JSON (for tooling)

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files(p, out);
    else if (/\.(tsx?|mts)$/.test(name) && !/\.test\.ts$/.test(name) && !/i18n(\.ts|\/)|\/lt\.ts$/.test(p)) out.push(p);
  }
  return out;
}

const STR = String.raw`(['"])((?:\\.|(?!\1).)*?)\1`;
const unescape = (s) => s.replace(/\\(['"\\])/g, '$1');

function keysIn(code) {
  const keys = new Map(); // key -> 'plain' | 'plural'
  for (const m of code.matchAll(new RegExp(String.raw`\bt\(\s*` + STR, 'g'))) keys.set(unescape(m[2]), 'plain');
  // tn(n, 'one', 'other', …): the Lithuanian entry is keyed by "other".
  for (const m of code.matchAll(/\btn\(/g)) {
    const rest = code.slice(m.index + 3, m.index + 600);
    const lits = [...rest.matchAll(new RegExp(STR, 'g'))].slice(0, 2);
    if (lits.length === 2) keys.set(unescape(lits[1][2]), 'plural');
  }
  return keys;
}

// Keys passed to t() through variables (field names, step lists, internal errors…).
const EXTRA = {
  src: [
    'Reading your last six weeks of runs…', 'Checking how closely you followed the plan…', 'Working out your training paces…',
    'Fitting sessions around the days you marked…', 'Writing the plan…',
    'Easy run', 'Recovery run', 'Long run', 'Tempo run', 'Intervals', 'Race', 'Rest', 'Easy run (low day)', 'Race day',
  ],
  server: [
    'Name', 'Email', 'Password', 'Title', 'Distance', 'Duration', 'Pace', 'Notes', 'Note', 'Race name', 'Target time', 'Weeks',
    'Training days', 'Long run day', 'API key', 'Invite code', 'Max heart rate', 'Client ID', 'Client Secret', 'Code', 'Garmin email', 'Garmin password', 'Sign-in',
    'Strava is not set up yet.', 'Strava is not connected.', 'Garmin is not connected.',
    'Strava rejected the app credentials or the sign-in code.', 'The race needs to be at least two weeks away to build a plan.',
    'Easy run', 'Long run', 'Tempo run', 'Intervals', 'Recovery run', 'Race', 'Rest',
    'Long run', 'Track intervals', 'Tempo', 'Morning run',
  ],
};

async function dict(path) {
  const code = readFileSync(path, 'utf8');
  // Evaluate the object literal (plain data) without a TS toolchain.
  const body = code.slice(code.indexOf('= {') + 2, code.lastIndexOf('}') + 1);
  return Function(`return (${body});`)();
}

const report = {};
for (const [area, dir, dictPath] of [
  ['src', 'src', 'src/i18n/lt.ts'],
  ['server', 'server', 'server/lt.ts'],
]) {
  const used = new Map();
  for (const f of files(join(ROOT, dir))) for (const [k, kind] of keysIn(readFileSync(f, 'utf8'))) used.set(k, kind);
  for (const k of EXTRA[area]) if (!used.has(k)) used.set(k, 'plain');
  const lt = await dict(join(ROOT, dictPath));
  const missing = [...used].filter(([k, kind]) => !(k in lt) || (kind === 'plural' && !Array.isArray(lt[k])));
  const unused = Object.keys(lt).filter((k) => !used.has(k));
  report[area] = { used: used.size, missing: missing.map(([k, kind]) => ({ key: k, kind })), unused };
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 1));
} else {
  for (const [area, r] of Object.entries(report)) {
    console.log(`${area}: ${r.used} texts, ${r.missing.length} missing, ${r.unused.length} unused`);
    for (const m of r.missing) console.log(`  missing${m.kind === 'plural' ? ' (plural)' : ''}: ${m.key}`);
  }
}
process.exit(Object.values(report).some((r) => r.missing.length) ? 1 : 0);
