// Creates the two demo accounts — a trainer (demo-coach@demo.com) and their runner
// (demo-user@demo.com) — with ten weeks of synthetic training.
// Run: npm run seed   (safe to re-run: replaces only demo accounts)
//      npm run seed -- --reset   (deletes EVERY account first, then creates the two demo ones)

import { hashPassword, newInviteCode, randomUUID } from './auth.ts';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR, get, getSetting, run, setSetting, tx } from './db.ts';
import type { Activity } from './activities.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { paceAtFraction } from './analytics/fitness.ts';
import { generatePlan } from './analytics/planGenerator.ts';
import { t } from './i18n.ts';

export const DEMO_PASSWORD = 'demo';
export const TRAINER_EMAIL = 'demo-coach@demo.com';
export const RUNNER_EMAIL = 'demo-user@demo.com';

// Small deterministic random generator so the demo looks the same every time.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

interface DemoRunner {
  name: string;
  email: string;
  vdot: number; // true fitness
  reliability: number; // chance of doing a planned session
  maxHr: number;
  goal: { raceName: string; weeksOut: number; distanceM: number; targetTimeS: number };
  extraRunChance: number;
}

const RUNNERS: DemoRunner[] = [
  {
    name: 'Alex Rivera',
    email: RUNNER_EMAIL,
    vdot: 48,
    reliability: 0.85,
    maxHr: 188,
    goal: { raceName: 'Vilnius Marathon', weeksOut: 14, distanceM: 42195, targetTimeS: 3 * 3600 + 25 * 60 },
    extraRunChance: 0.08,
  },
];

const KIND_EFFORT: Record<string, number> = { recovery: 0.62, easy: 0.67, long: 0.71, tempo: 0.87, intervals: 0.9, race: 0.84 };

export function seed(opts: { reset?: boolean } = {}) {
  const today = todayLocal();
  tx(() => {
    run(opts.reset ? 'DELETE FROM users' : 'DELETE FROM users WHERE is_demo = 1');
    const trainerId = randomUUID();
    const now = new Date().toISOString();
    run(
      `INSERT INTO users (id, email, name, role, password_hash, invite_code, is_demo, created_at) VALUES (?, ?, ?, 'trainer', ?, ?, 1, ?)`,
      trainerId,
      TRAINER_EMAIL,
      t('Coach Demo'),
      hashPassword(DEMO_PASSWORD),
      newInviteCode(),
      now,
    );

    RUNNERS.forEach((r, idx) => {
      const random = rng(1000 + idx * 7919);
      const id = randomUUID();
      run(
        `INSERT INTO users (id, email, name, role, password_hash, coach_id, max_hr, is_demo, last_sync_at, created_at)
         VALUES (?, ?, ?, 'runner', ?, ?, ?, 1, ?, ?)`,
        id,
        r.email,
        r.name,
        hashPassword(DEMO_PASSWORD),
        trainerId,
        r.maxHr,
        now,
        now,
      );

      const raceDate = addDays(today, r.goal.weeksOut * 7);
      run(
        `INSERT INTO goals (runner_id, race_name, race_date, distance_m, target_time_s, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
        id,
        r.goal.raceName,
        raceDate,
        r.goal.distanceM,
        r.goal.targetTimeS,
        now,
      );

      // A few availability flags in the coming weeks.
      const flags = [
        { offset: 3 + idx, status: 'unavailable', note: t('Work trip') },
        { offset: 9 + idx, status: 'low', note: t('Legs heavy after the weekend') },
      ];
      for (const f of flags) run('INSERT INTO availability (runner_id, date, status, note) VALUES (?, ?, ?, ?)', id, addDays(today, f.offset), f.status, f.note);

      // Plan from 10 weeks ago up to the race, then history that follows it with this runner's reliability.
      const start = addDays(today, -70);
      const plan = generatePlan({
        startDate: start,
        raceDate,
        distanceM: r.goal.distanceM,
        targetTimeS: r.goal.targetTimeS,
        currentWeeklyKm: 25 + r.vdot / 3,
        availability: [],
      });
      for (const w of plan) {
        run(
          `INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          randomUUID(),
          id,
          w.date,
          w.kind,
          w.title,
          w.distanceM ?? null,
          w.durationS ?? null,
          w.paceSPerKm ?? null,
          w.notes ?? null,
          now,
        );
      }

      let n = 0;
      const addActivity = (date: string, kind: string, distanceM: number) => {
        // Fitness improves slowly over the ten weeks.
        const daysAgo = Math.max(0, (Date.parse(today) - Date.parse(date)) / 86400_000);
        const vdotThen = r.vdot - (daysAgo / 70) * 1.5;
        const effort = KIND_EFFORT[kind] ?? 0.67;
        const pace = paceAtFraction(vdotThen, effort) * (0.97 + random() * 0.06);
        const durationS = (distanceM / 1000) * pace;
        // Heart rate that matches the effort on Daniels’ zones (see effortFromHr in analytics/fitness.ts).
        const hrShare = Math.min(0.97, (effort + 0.09) / 1.04 + (random() - 0.5) * 0.04);
        const a: Partial<Activity> & { id: string } = { id: `demo-${id.slice(0, 8)}-${n++}` };
        const hour = 6 + Math.floor(random() * 13);
        run(
          `INSERT INTO activities (id, user_id, source, name, type, start_local, date, distance_m, duration_s, avg_hr, max_hr, elevation_m, calories)
           VALUES (?, ?, ?, ?, 'Running', ?, ?, ?, ?, ?, ?, ?, ?)`,
          a.id,
          id,
          random() < 0.7 ? 'garmin' : 'strava',
          t(kind === 'long' ? 'Long run' : kind === 'intervals' ? 'Track intervals' : kind === 'tempo' ? 'Tempo' : 'Morning run'),
          `${date}T${String(hour).padStart(2, '0')}:${String(Math.floor(random() * 60)).padStart(2, '0')}:00`,
          date,
          Math.round(distanceM),
          Math.round(durationS),
          Math.round(hrShare * r.maxHr),
          Math.round(Math.min(r.maxHr, hrShare * r.maxHr + 10 + random() * 8)),
          Math.round((distanceM / 1000) * (4 + random() * 8)),
          Math.round((distanceM / 1000) * 65),
        );
      };

      for (const w of plan.filter((p) => p.date < today)) {
        if (w.kind === 'rest') {
          if (random() < r.extraRunChance) addActivity(w.date, 'easy', 5000 + random() * 3000);
          continue;
        }
        const roll = random();
        if (roll > r.reliability) continue; // missed
        const partial = roll > r.reliability * 0.85;
        const factor = partial ? 0.5 + random() * 0.2 : 0.9 + random() * 0.2;
        addActivity(w.date, w.kind, (w.distanceM ?? 6000) * factor);
      }
    });
  });
  return { trainerEmail: TRAINER_EMAIL, runnerEmails: RUNNERS.map((r) => r.email), password: DEMO_PASSWORD };
}

/**
 * On server start: makes sure the two demo accounts exist (a fresh database, e.g. a new deployment).
 *
 * RUNN_RESET_ACCOUNTS: set it to any new value (e.g. a date) to delete EVERY account once and keep only
 * the two demo ones. Runs once per value, so the variable can stay set; a copy of the database is saved
 * to backups/ first.
 */
export function ensureDemoAccounts() {
  const resetToken = process.env.RUNN_RESET_ACCOUNTS?.trim();
  if (resetToken && getSetting<string>('accountsResetToken') !== resetToken) {
    if (process.env.RUNN_DB !== ':memory:') {
      const dir = join(DATA_DIR, 'backups');
      mkdirSync(dir, { recursive: true });
      const file = join(dir, `runn-before-reset-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
      run('VACUUM INTO ?', file);
      console.log(`[runn] Database copied to ${file}`);
    }
    const before = get<{ n: number }>('SELECT COUNT(*) AS n FROM users')?.n ?? 0;
    seed({ reset: true });
    setSetting('accountsResetToken', resetToken);
    console.log(`[runn] RUNN_RESET_ACCOUNTS: ${before} accounts deleted, demo accounts created: ${TRAINER_EMAIL}, ${RUNNER_EMAIL}`);
    return;
  }
  if (get('SELECT 1 FROM users WHERE email = ?', TRAINER_EMAIL) && get('SELECT 1 FROM users WHERE email = ?', RUNNER_EMAIL)) return;
  seed(); // also removes the old demo accounts (demo@demo.com, demo-alex/jamie/sam@example.com)
  console.log(`[runn] Demo accounts created: ${TRAINER_EMAIL}, ${RUNNER_EMAIL}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const reset = process.argv.includes('--reset');
  const result = seed({ reset });
  console.log(reset ? 'All accounts deleted. Demo data created.' : 'Demo data created.');
  console.log(`  Trainer: ${result.trainerEmail}`);
  console.log(`  Runners: ${result.runnerEmails.join(', ')}`);
  console.log(`  Password for all demo accounts: ${result.password}`);
}
