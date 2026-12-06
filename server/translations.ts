// Lithuanian texts an admin changed in the admin area. They override the built-in dictionaries
// (src/i18n/lt.ts for the app, server/lt.ts for server messages) without a redeploy: the server
// applies its own on start and on save; the app fetches them when it loads.

import { all, db, run } from './db.ts';
import { LT } from './lt.ts';

export type Scope = 'app' | 'server';
export type Value = string | readonly [string, string, string];

db.exec(`CREATE TABLE IF NOT EXISTS translation_overrides (
  scope TEXT NOT NULL CHECK (scope IN ('app', 'server')),
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (scope, key)
)`);

// Built-in server texts, kept so a reset can put them back.
const SERVER_DEFAULTS: Record<string, Value> = { ...LT };

export function overrides(): Record<Scope, Record<string, Value>> {
  const out: Record<Scope, Record<string, Value>> = { app: {}, server: {} };
  for (const r of all<{ scope: Scope; key: string; value: string }>('SELECT scope, key, value FROM translation_overrides')) {
    out[r.scope][r.key] = JSON.parse(r.value) as Value;
  }
  return out;
}

/** Puts the server's overrides into its dictionary (built-in texts first, so resets take effect). */
export function applyServerOverrides() {
  for (const k of Object.keys(LT)) if (!(k in SERVER_DEFAULTS)) delete (LT as Record<string, Value>)[k];
  Object.assign(LT, SERVER_DEFAULTS, overrides().server);
}

const valid = (v: unknown): v is Value =>
  (typeof v === 'string' && v.trim().length > 0 && v.length <= 2000) ||
  (Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'string' && x.trim().length > 0 && x.length <= 500));

/** Saves (or with value null, removes) one override. Returns false when the value is not usable. */
export function saveOverride(scope: Scope, key: string, value: unknown): boolean {
  if (key.length === 0 || key.length > 2000) return false;
  if (value === null) {
    run('DELETE FROM translation_overrides WHERE scope = ? AND key = ?', scope, key);
  } else {
    if (!valid(value)) return false;
    run(
      `INSERT INTO translation_overrides (scope, key, value, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(scope, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      scope,
      key,
      JSON.stringify(value),
      new Date().toISOString(),
    );
  }
  if (scope === 'server') applyServerOverrides();
  return true;
}
