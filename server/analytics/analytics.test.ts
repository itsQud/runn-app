// Sanity checks for the analytics. Run: npm run test:server
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Activity } from '../activities.ts';
import { mergeRows } from '../activities.ts';
import { adherence, evaluateDay, type Workout } from './compliance.ts';
import { addDays, weekdayMon0 } from './dates.ts';
import { estimateFitness, paceAtFraction, predictGoal, timeForVdot, vdotFromRace } from './fitness.ts';
import { generatePlan } from './planGenerator.ts';

const run = (date: string, distanceM: number, durationS: number, extra: Partial<Activity> = {}): Activity => ({
  id: `${date}-${distanceM}`,
  name: 'Run',
  type: 'Running',
  isRun: true,
  start: `${date}T08:00:00`,
  date,
  sources: ['garmin'],
  distanceM,
  durationS,
  ...extra,
});

test('VDOT matches Daniels tables', () => {
  // 5K in 20:00 ≈ VDOT 49.8; VDOT 50 marathon ≈ 3:10:49
  assert.ok(Math.abs(vdotFromRace(5000, 20 * 60) - 49.8) < 0.3);
  assert.ok(Math.abs(timeForVdot(42195, 50) - (3 * 3600 + 10 * 60 + 49)) < 90);
  // Easy pace for VDOT 50 is around 5:10–5:40 /km
  const easy = paceAtFraction(50, 0.68);
  assert.ok(easy > 300 && easy < 345, `easy pace ${easy}`);
});

test('date helpers', () => {
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(weekdayMon0('2026-11-30'), 0); // Monday
  assert.equal(weekdayMon0('2026-11-29'), 6); // Sunday
});

test('day evaluation follows the plan rules', () => {
  const w: Workout = { id: 'w', date: '2026-11-10', kind: 'easy', title: 'Easy', distanceM: 10000 };
  const today = '2026-11-20';
  assert.equal(evaluateDay(w.date, today, w, [run(w.date, 10500, 3000)], undefined).status, 'completed');
  assert.equal(evaluateDay(w.date, today, w, [run(w.date, 6000, 1800)], undefined).status, 'partial');
  assert.equal(evaluateDay(w.date, today, w, [], undefined).status, 'missed');
  assert.equal(evaluateDay(w.date, today, w, [], { date: w.date, status: 'unavailable' }).status, 'excused');
  assert.equal(evaluateDay(w.date, today, undefined, [run(w.date, 5000, 1500)], undefined).status, 'unplanned');
  assert.equal(evaluateDay('2026-11-25', today, w, [], undefined).status, 'upcoming');
  const a = adherence([
    { date: '1', status: 'completed', runDistanceM: 0, runDurationS: 0 },
    { date: '2', status: 'partial', runDistanceM: 0, runDurationS: 0 },
    { date: '3', status: 'missed', runDistanceM: 0, runDurationS: 0 },
    { date: '4', status: 'excused', runDistanceM: 0, runDurationS: 0 },
  ]);
  assert.equal(a.rate, 0.5);
});

test('same workout from Garmin and Strava is merged', () => {
  const rows = [
    { id: 'garmin-1', source: 'garmin' as const, name: 'Run', type: 'Running', start_local: '2026-11-10T08:00:00', date: '2026-11-10', distance_m: 10000, duration_s: 3000, avg_hr: 150, max_hr: null, elevation_m: null, calories: null },
    { id: 'strava-1', source: 'strava' as const, name: 'Morning Run', type: 'Run', start_local: '2026-11-10T08:01:00', date: '2026-11-10', distance_m: 10050, duration_s: 2990, avg_hr: null, max_hr: 175, elevation_m: 40, calories: null },
  ];
  const merged = mergeRows(rows);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].sources, ['garmin', 'strava']);
  assert.equal(merged[0].maxHr, 175);
  assert.equal(merged[0].elevationM, 40);
});

test('fitness from heart rate is close to the true VDOT', () => {
  const trueVdot = 48;
  const maxHr = 190;
  const acts: Activity[] = [];
  for (let i = 1; i <= 12; i++) {
    const effort = i % 3 === 0 ? 0.87 : 0.68;
    const pace = paceAtFraction(trueVdot, effort);
    const hr = (0.37 + 0.64 * effort) * maxHr;
    acts.push(run(addDays('2026-11-20', -i * 3), 10000, 10 * pace, { avgHr: hr, maxHr: hr + 12 }));
  }
  const est = estimateFitness(acts, '2026-11-20', maxHr);
  assert.ok(est);
  assert.equal(est.method, 'heart_rate');
  assert.ok(Math.abs(est.vdot - trueVdot) < 2, `estimated ${est.vdot}`);
});

test('goal prediction responds to fitness and volume', () => {
  const ctx = { today: '2026-11-20', adherence: 0.9, consistency: 1, avgWeeklyKm: 60, longestRunKm: 28 };
  const goal = { raceDate: '2027-03-01', distanceM: 42195, targetTimeS: 3.5 * 3600 };
  const strong = predictGoal(goal, { ...ctx, fitness: { vdot: 50, method: 'heart_rate', basedOn: 10 } });
  const weak = predictGoal(goal, { ...ctx, fitness: { vdot: 38, method: 'heart_rate', basedOn: 10 }, avgWeeklyKm: 20, longestRunKm: 10 });
  assert.equal(strong.outlook, 'on_track');
  assert.equal(weak.outlook, 'at_risk');
  assert.ok(weak.predictedTimeS! > strong.predictedTimeS!);
  const none = predictGoal(goal, { ...ctx, fitness: null });
  assert.equal(none.outlook, 'unknown');
});

test('plan generator builds toward the race and respects availability', () => {
  const plan = generatePlan({
    startDate: '2026-11-30',
    raceDate: '2027-03-07',
    distanceM: 42195,
    targetTimeS: 3.5 * 3600,
    currentWeeklyKm: 35,
    availability: [
      { date: '2026-12-02', status: 'unavailable' },
      { date: '2026-12-06', status: 'low' },
    ],
  });
  assert.equal(plan.at(-1)?.kind, 'race');
  assert.equal(plan.at(-1)?.date, '2027-03-07');
  assert.ok(!plan.some((w) => w.date === '2026-12-02'), 'unavailable day left empty');
  const low = plan.find((w) => w.date === '2026-12-06');
  assert.equal(low?.kind, 'easy');
  assert.ok((low?.distanceM ?? 0) <= 6000);
  const longest = Math.max(...plan.filter((w) => w.kind === 'long').map((w) => w.distanceM ?? 0));
  assert.ok(longest >= 28000 && longest <= 32000, `longest long run ${longest}`);
  assert.throws(() => generatePlan({ startDate: '2026-11-30', raceDate: '2026-12-05', distanceM: 10000, targetTimeS: 3000, currentWeeklyKm: 20, availability: [] }));
});
