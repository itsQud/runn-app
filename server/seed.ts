// Creates a demo trainer with three demo runners and ten weeks of synthetic
// training, so trainer views can be tried without real accounts.
// Run: npm run seed   (safe to re-run: replaces only demo accounts)

import { hashPassword, newInviteCode, randomUUID } from './auth.ts';
import { run, tx } from './db.ts';
import type { Activity } from './activities.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { paceAtFraction } from './analytics/fitness.ts';
import { generatePlan } from './analytics/planGenerator.ts';
import { t } from './i18n.ts';

export const DEMO_PASSWORD = 'demo';
const TRAINER_EMAIL = 'demo@demo.com';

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
    email: 'demo-alex@example.com',
    vdot: 48,
    reliability: 0.92,
    maxHr: 188,
    goal: { raceName: 'Vilnius Marathon', weeksOut: 14, distanceM: 42195, targetTimeS: 3 * 3600 + 25 * 60 },
    extraRunChance: 0.05,
  },
  {
    name: 'Jamie Chen',
    email: 'demo-jamie@example.com',
    vdot: 42,
    reliability: 0.7,
    maxHr: 192,
    goal: { raceName: 'Riga Half Marathon', weeksOut: 9, distanceM: 21097.5, targetTimeS: 1 * 3600 + 42 * 60 },
    extraRunChance: 0.1,
  },
  {
    name: 'Sam Okafor',
    email: 'demo-sam@example.com',
    vdot: 39,
    reliability: 0.45,
    maxHr: 185,
    goal: { raceName: 'Berlin Marathon', weeksOut: 18, distanceM: 42195, targetTimeS: 3 * 3600 + 30 * 60 },
    extraRunChance: 0.15,
  },
];

const KIND_EFFORT: Record<string, number> = { recovery: 0.62, easy: 0.67, long: 0.71, tempo: 0.87, intervals: 0.9, race: 0.84 };

export function seed() {
  const today = todayLocal();
  tx(() => {
    run('DELETE FROM users WHERE is_demo = 1');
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
        const hrShare = Math.min(0.97, 0.37 + 0.64 * effort + (random() - 0.5) * 0.04);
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

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = seed();
  console.log('Demo data created.');
  console.log(`  Trainer: ${result.trainerEmail}`);
  console.log(`  Runners: ${result.runnerEmails.join(', ')}`);
  console.log(`  Password for all demo accounts: ${result.password}`);
}
