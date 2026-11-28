import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = join(dirname(fileURLToPath(import.meta.url)), '.data');
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(process.env.RUNN_DB ?? join(DATA_DIR, 'runn.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('runner', 'trainer')),
  password_hash TEXT NOT NULL,
  units TEXT NOT NULL DEFAULT 'km' CHECK (units IN ('km', 'mi')),
  invite_code TEXT UNIQUE,
  coach_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  max_hr INTEGER,
  is_demo INTEGER NOT NULL DEFAULT 0,
  last_sync_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS integrations (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('garmin', 'strava')),
  data TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE IF NOT EXISTS activities (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  start_local TEXT NOT NULL,
  date TEXT NOT NULL,
  distance_m REAL,
  duration_s REAL,
  avg_hr REAL,
  max_hr REAL,
  elevation_m REAL,
  calories REAL
);
CREATE INDEX IF NOT EXISTS activities_user_date ON activities(user_id, date);

CREATE TABLE IF NOT EXISTS workouts (
  id TEXT PRIMARY KEY,
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('easy', 'long', 'tempo', 'intervals', 'recovery', 'race', 'rest')),
  title TEXT NOT NULL,
  distance_m REAL,
  duration_s REAL,
  pace_s_per_km REAL,
  notes TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (runner_id, date)
);

CREATE TABLE IF NOT EXISTS availability (
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('unavailable', 'low')),
  note TEXT,
  PRIMARY KEY (runner_id, date)
);

CREATE TABLE IF NOT EXISTS goals (
  runner_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  race_name TEXT NOT NULL,
  race_date TEXT NOT NULL,
  distance_m REAL NOT NULL,
  target_time_s REAL NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_plans (
  id TEXT PRIMARY KEY,
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('draft', 'applied', 'discarded')),
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  request TEXT NOT NULL,
  result TEXT NOT NULL,
  model TEXT NOT NULL,
  created_at TEXT NOT NULL,
  applied_at TEXT
);
CREATE INDEX IF NOT EXISTS ai_plans_runner ON ai_plans(runner_id, created_at);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

// Columns added after the first release.
const userCols = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name));
if (!userCols.has('ai_coach')) db.exec('ALTER TABLE users ADD COLUMN ai_coach INTEGER NOT NULL DEFAULT 0');
if (!userCols.has('language')) db.exec("ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'lt'");

export type Row = Record<string, unknown>;

export function all<T = Row>(sql: string, ...params: (string | number | null)[]): T[] {
  return db.prepare(sql).all(...params) as T[];
}
export function get<T = Row>(sql: string, ...params: (string | number | null)[]): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}
export function run(sql: string, ...params: (string | number | null)[]) {
  return db.prepare(sql).run(...params);
}
export function tx<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getSetting<T>(key: string): T | undefined {
  const row = get<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', key);
  return row ? (JSON.parse(row.value) as T) : undefined;
}
export function setSetting(key: string, value: unknown) {
  run('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}

// ---- Integrations ----

export function getIntegration<T>(userId: string, provider: 'garmin' | 'strava'): (T & { connectedAt: string }) | undefined {
  const row = get<{ data: string; connected_at: string }>(
    'SELECT data, connected_at FROM integrations WHERE user_id = ? AND provider = ?',
    userId,
    provider,
  );
  return row ? { ...(JSON.parse(row.data) as T), connectedAt: row.connected_at } : undefined;
}

export function saveIntegration(userId: string, provider: 'garmin' | 'strava', data: unknown, connectedAt?: string) {
  run(
    `INSERT INTO integrations (user_id, provider, data, connected_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET data = excluded.data`,
    userId,
    provider,
    JSON.stringify(data),
    connectedAt ?? new Date().toISOString(),
  );
}

export function deleteIntegration(userId: string, provider: 'garmin' | 'strava') {
  run('DELETE FROM integrations WHERE user_id = ? AND provider = ?', userId, provider);
}
