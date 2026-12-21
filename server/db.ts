import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

// RUNN_DATA_DIR: keep the database outside the app folder in production, so a redeploy can't wipe it.
export const DATA_DIR = process.env.RUNN_DATA_DIR ?? join(dirname(fileURLToPath(import.meta.url)), '.data');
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
  provider TEXT NOT NULL,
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

-- Owner-private GPS; do not join into shared runner activities, comparisons or integrations.
CREATE TABLE IF NOT EXISTS activity_recordings (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  sport TEXT NOT NULL CHECK (sport IN ('run', 'walk')),
  started_at INTEGER NOT NULL,
  active_ms INTEGER NOT NULL,
  point_count INTEGER NOT NULL,
  points_json TEXT NOT NULL,
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS activity_recordings_owner_recent ON activity_recordings(owner_id, started_at DESC, id DESC);
-- Derived route-free GPS data; no historical rows inferred on migration.
CREATE TABLE IF NOT EXISTS activity_recording_load (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  day TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  observed_through INTEGER NOT NULL,
  saved_at INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  distance_m INTEGER NOT NULL,
  PRIMARY KEY(owner_id,id),
  FOREIGN KEY(owner_id,id) REFERENCES activity_recordings(owner_id,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS activity_recording_load_owner_day ON activity_recording_load(owner_id,day,saved_at);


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
// ---- Admin: custom user groups, which cards each group sees, visits, purchases ----
db.exec(`
CREATE TABLE IF NOT EXISTS user_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS user_group_members (
  group_id TEXT NOT NULL REFERENCES user_groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, user_id)
);
CREATE TABLE IF NOT EXISTS group_sections (
  group_id TEXT NOT NULL,
  section TEXT NOT NULL,
  visible INTEGER NOT NULL,
  PRIMARY KEY (group_id, section)
);
CREATE TABLE IF NOT EXISTS visits (
  day TEXT NOT NULL,
  visitor TEXT NOT NULL,
  signed_in INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, visitor)
);
CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  amount_eur REAL NOT NULL,
  provider TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`);

const userCols = new Set((db.prepare('PRAGMA table_info(users)').all() as { name: string }[]).map((c) => c.name));
if (!userCols.has('ai_coach')) db.exec('ALTER TABLE users ADD COLUMN ai_coach INTEGER NOT NULL DEFAULT 0');
if (!userCols.has('language')) db.exec("ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'lt'");
if (!userCols.has('google_sub')) db.exec('ALTER TABLE users ADD COLUMN google_sub TEXT');
if (!userCols.has('apple_sub')) db.exec('ALTER TABLE users ADD COLUMN apple_sub TEXT');
if (!userCols.has('calendar_token')) db.exec('ALTER TABLE users ADD COLUMN calendar_token TEXT');
if (!userCols.has('auto_mode')) db.exec('ALTER TABLE users ADD COLUMN auto_mode INTEGER NOT NULL DEFAULT 0');
if (!userCols.has('level')) db.exec('ALTER TABLE users ADD COLUMN level TEXT');
if (!userCols.has('level_source')) db.exec('ALTER TABLE users ADD COLUMN level_source TEXT');
if (!userCols.has('level_assessment')) db.exec('ALTER TABLE users ADD COLUMN level_assessment TEXT');
if (!userCols.has('runn_trainer_off')) db.exec('ALTER TABLE users ADD COLUMN runn_trainer_off INTEGER NOT NULL DEFAULT 0');
if (!userCols.has('email_updates')) db.exec('ALTER TABLE users ADD COLUMN email_updates INTEGER NOT NULL DEFAULT 1');
if (!userCols.has('email_token')) db.exec('ALTER TABLE users ADD COLUMN email_token TEXT');
if (!userCols.has('is_admin')) db.exec('ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0');
// Answers from the new-runner wizard (JSON): see server/onboarding.ts.
if (!userCols.has('profile')) db.exec('ALTER TABLE users ADD COLUMN profile TEXT');
const goalCols = new Set((db.prepare('PRAGMA table_info(goals)').all() as { name: string }[]).map((c) => c.name));
if (!goalCols.has('surface')) db.exec("ALTER TABLE goals ADD COLUMN surface TEXT NOT NULL DEFAULT 'road'");
if (!goalCols.has('finish_only')) db.exec('ALTER TABLE goals ADD COLUMN finish_only INTEGER NOT NULL DEFAULT 0');
const availCols = new Set((db.prepare('PRAGMA table_info(availability)').all() as { name: string }[]).map((c) => c.name));
// What the plan looked like before an availability flag changed it, so clearing the flag restores it.
if (!availCols.has('adjusted')) db.exec('ALTER TABLE availability ADD COLUMN adjusted INTEGER NOT NULL DEFAULT 0');
if (!availCols.has('original')) db.exec('ALTER TABLE availability ADD COLUMN original TEXT');
if (!availCols.has('moved_to')) db.exec('ALTER TABLE availability ADD COLUMN moved_to TEXT');
if (!availCols.has('moved_over')) db.exec('ALTER TABLE availability ADD COLUMN moved_over TEXT');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_calendar_token ON users(calendar_token) WHERE calendar_token IS NOT NULL');
db.exec(`
CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_apple_sub ON users(apple_sub) WHERE apple_sub IS NOT NULL;

-- Google/Apple sign-in in progress: state, PKCE verifier and nonce stay on the server
-- (Apple returns by a cross-site POST that carries no cookies). Single use, 10 minutes.
CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  mode TEXT NOT NULL,
  role TEXT,
  language TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Full recordings (all metric streams) of activities, fetched on demand and cached.
CREATE TABLE IF NOT EXISTS activity_details (
  activity_id TEXT PRIMARY KEY REFERENCES activities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  data TEXT NOT NULL,
  fetched_at TEXT NOT NULL
);

-- Planned workouts sent to the runner's Garmin calendar (to show what changed since the last send).
CREATE TABLE IF NOT EXISTS garmin_workout_sync (
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  garmin_workout_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  title TEXT NOT NULL,
  synced_at TEXT NOT NULL,
  PRIMARY KEY (runner_id, date)
);

-- Runn trainer subscription (8.90 €/month). One row per runner.
CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  provider TEXT NOT NULL,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  updated_at TEXT NOT NULL
);

-- Runn trainer outputs, cached. "basis" fingerprints the data they were written from.
CREATE TABLE IF NOT EXISTS activity_insights (
  activity_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (activity_id, language)
);

CREATE TABLE IF NOT EXISTS daily_recommendations (
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  language TEXT NOT NULL,
  data TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('suggested', 'applied', 'auto_applied', 'dismissed', 'undone')),
  original TEXT,
  moved_to TEXT,
  created_at TEXT NOT NULL,
  decided_at TEXT,
  PRIMARY KEY (runner_id, date)
);

CREATE TABLE IF NOT EXISTS calendar_insights (
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  language TEXT NOT NULL,
  basis TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (runner_id, language)
);

-- Recovery data from the watch, one row per morning (the date the night ended on).
CREATE TABLE IF NOT EXISTS wellness (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  sleep_s REAL,
  deep_s REAL,
  rem_s REAL,
  light_s REAL,
  awake_s REAL,
  sleep_score REAL,
  resting_hr REAL,
  hrv_ms REAL,
  hrv_status TEXT,
  hrv_baseline_low REAL,
  hrv_baseline_high REAL,
  body_battery REAL,
  stress_avg REAL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
);

-- A verified Google/Apple identity with no account yet, waiting for the runner/trainer choice.
CREATE TABLE IF NOT EXISTS oauth_pending (
  token TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  sub TEXT NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  language TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`);
// Sleep timing from Garmin: bedtime and wake-up (local time), the watch's sleep need, recommended bedtime and stages.
const wellnessCols = new Set((db.prepare('PRAGMA table_info(wellness)').all() as { name: string }[]).map((c) => c.name));
for (const [col, type] of [['sleep_start', 'TEXT'], ['sleep_end', 'TEXT'], ['sleep_need_s', 'REAL'], ['sleep_need_baseline_s', 'REAL'], ['bedtime_window', 'TEXT'], ['sleep_stages', 'TEXT']] as const) {
  if (!wellnessCols.has(col)) db.exec(`ALTER TABLE wellness ADD COLUMN ${col} ${type}`);
}

// Older databases only allowed Garmin and Strava in `integrations` (a CHECK constraint SQLite can't
// alter): copy the rows into a table without it. The provider is checked in code (IntegrationProvider).
const integrationsSql = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'integrations'").get() as { sql: string } | undefined)?.sql ?? '';
if (integrationsSql.includes('CHECK')) {
  db.exec(`
    BEGIN;
    CREATE TABLE integrations_new (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      data TEXT NOT NULL,
      connected_at TEXT NOT NULL,
      PRIMARY KEY (user_id, provider)
    );
    INSERT INTO integrations_new SELECT user_id, provider, data, connected_at FROM integrations;
    DROP TABLE integrations;
    ALTER TABLE integrations_new RENAME TO integrations;
    COMMIT;
  `);
}
// WHOOP: recovery score (0–100 %) and day strain (0–21).
if (!wellnessCols.has('recovery_score')) db.exec('ALTER TABLE wellness ADD COLUMN recovery_score REAL');
if (!wellnessCols.has('strain')) db.exec('ALTER TABLE wellness ADD COLUMN strain REAL');
// Oura: readiness score (0–100) and body temperature against the runner's normal (°C).
if (!wellnessCols.has('readiness_score')) db.exec('ALTER TABLE wellness ADD COLUMN readiness_score REAL');
if (!wellnessCols.has('temp_deviation')) db.exec('ALTER TABLE wellness ADD COLUMN temp_deviation REAL');

// Training plan catalog (server/plans.ts): plan styles, their approved copy, and runners' star ratings.
db.exec(`
CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('draft', 'pending', 'approved', 'rejected')),
  data TEXT NOT NULL,
  live TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  live_version INTEGER,
  hidden INTEGER NOT NULL DEFAULT 0,
  review_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  submitted_at TEXT,
  approved_at TEXT
);
CREATE TABLE IF NOT EXISTS plan_ratings (
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  level TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (plan_id, runner_id)
);
-- Sessions the Runn trainer moved after they were missed (server/missedSessions.ts), so each is handled once.
CREATE TABLE IF NOT EXISTS missed_sessions (
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  action TEXT NOT NULL,
  moved_to TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (runner_id, date)
);
`);
// Switching plans (server/planSwitch.ts): every plan put in a runner's calendar, and requests to the runner's trainer.
db.exec(`
CREATE TABLE IF NOT EXISTS plan_assignments (
  id TEXT PRIMARY KEY,
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT,
  plan_version INTEGER,
  ai_plan_id TEXT,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  applied_by TEXT NOT NULL,
  applied_via TEXT NOT NULL CHECK (applied_via IN ('runner', 'trainer', 'request', 'enforced')),
  created_at TEXT NOT NULL,
  ended_at TEXT
);
CREATE INDEX IF NOT EXISTS plan_assignments_runner ON plan_assignments(runner_id, created_at);
CREATE TABLE IF NOT EXISTS plan_requests (
  id TEXT PRIMARY KEY,
  runner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  coach_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id TEXT,
  plan_version INTEGER,
  ai_plan_id TEXT NOT NULL,
  start_date TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'edited', 'declined', 'cancelled', 'enforced')),
  decline_reason TEXT,
  created_at TEXT NOT NULL,
  reminded_at TEXT,
  resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS plan_requests_runner ON plan_requests(runner_id, status);
CREATE INDEX IF NOT EXISTS plan_requests_coach ON plan_requests(coach_id, status);
`);
// What the calendar held before a plan went in ({ planId, workouts }), so the runner can go back to it.
if (!all<{ name: string }>('PRAGMA table_info(plan_assignments)').some((c) => c.name === 'replaced')) db.exec('ALTER TABLE plan_assignments ADD COLUMN replaced TEXT');
if (!userCols.has('plan_id')) db.exec('ALTER TABLE users ADD COLUMN plan_id TEXT');
if (!userCols.has('plan_since')) db.exec('ALTER TABLE users ADD COLUMN plan_since TEXT');

// Owner-confirmed results are kept separate from provider activity names and moving time.
db.exec(`
CREATE TABLE IF NOT EXISTS race_forecast_finishes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  distance_m REAL NOT NULL,
  seconds INTEGER NOT NULL,
  recorded_at TEXT NOT NULL,
  UNIQUE(user_id, date, distance_m)
);
CREATE TABLE IF NOT EXISTS race_forecast_observations (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  distance_m REAL NOT NULL,
  version TEXT NOT NULL,
  time_s INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id,date,distance_m,version)
);
`);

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

export type IntegrationProvider = 'garmin' | 'strava' | 'suunto' | 'whoop' | 'oura';

export function getIntegration<T>(userId: string, provider: IntegrationProvider): (T & { connectedAt: string }) | undefined {
  const row = get<{ data: string; connected_at: string }>(
    'SELECT data, connected_at FROM integrations WHERE user_id = ? AND provider = ?',
    userId,
    provider,
  );
  return row ? { ...(JSON.parse(row.data) as T), connectedAt: row.connected_at } : undefined;
}

export function saveIntegration(userId: string, provider: IntegrationProvider, data: unknown, connectedAt?: string) {
  run(
    `INSERT INTO integrations (user_id, provider, data, connected_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET data = excluded.data`,
    userId,
    provider,
    JSON.stringify(data),
    connectedAt ?? new Date().toISOString(),
  );
}

export function deleteIntegration(userId: string, provider: IntegrationProvider) {
  run('DELETE FROM integrations WHERE user_id = ? AND provider = ?', userId, provider);
}
