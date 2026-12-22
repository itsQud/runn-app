// Sanity checks for the analytics. Run: npm run test:server
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Activity } from '../activities.ts';
import { mergeRows } from '../activities.ts';
import { adherence, evaluateDay, evaluateRange, labelActivity, weeklySummaries, type Workout } from './compliance.ts';
import { addDays, weekdayMon0 } from './dates.ts';
import { estimateFitness, observedMaxHr, paceAtFraction, predictGoal, timeForVdot, vdotFromRace } from './fitness.ts';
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
  const more = evaluateDay(w.date, today, w, [run(w.date, 17500, 6000)], undefined);
  assert.equal(more.status, 'completed', 'more than planned is not less than done');
  assert.equal(more.detail, '75% over target');
  assert.equal(evaluateDay(w.date, today, w, [], undefined).status, 'missed');
  assert.equal(evaluateDay(w.date, today, w, [], { date: w.date, status: 'unavailable' }).status, 'excused');
  assert.equal(evaluateDay(w.date, today, undefined, [run(w.date, 5000, 1500)], undefined, true).status, 'unplanned');
  assert.equal(evaluateDay('2026-11-25', today, w, [], undefined).status, 'upcoming');
  const a = adherence([
    { date: '1', status: 'completed', runDistanceM: 0, runDurationS: 0 },
    { date: '2', status: 'partial', runDistanceM: 0, runDurationS: 0 },
    { date: '3', status: 'missed', runDistanceM: 0, runDurationS: 0 },
    { date: '4', status: 'excused', runDistanceM: 0, runDurationS: 0 },
  ]);
  assert.equal(a.rate, 0.5);
});

test('pre-plan runs keep their distance but not a negative plan label or penalty', () => {
  const prior = run('2026-11-09', 4500, 1500);
  const extra = run('2026-11-11', 3000, 1200);
  const coverage = [{ from: '2026-11-10', to: '2026-11-15' }];
  const workouts: Workout[] = [{ id: 'later', date: '2026-11-12', kind: 'easy', title: 'Easy', publishedOn: '2026-11-10' }];
  const results = evaluateRange('2026-11-09', '2026-11-15', '2026-11-15', workouts, [prior, extra], [], coverage);
  assert.equal(results[0].status, undefined);
  assert.equal(results[0].runDistanceM, 4500);
  assert.equal(labelActivity(prior, results[0]).label, 'not_evaluated');
  assert.equal(labelActivity(extra, results[2]).label, 'off_plan');
  assert.equal(adherence(results).unplanned, 1);
  assert.equal(adherence(results).missed, 1);
  assert.equal(weeklySummaries(1, '2026-11-15', workouts, [prior, extra], [], coverage)[0].actualDistanceM, 7500);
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
  const restingHr = 50;
  const withRest: Activity[] = [];
  const withoutRest: Activity[] = [];
  for (let i = 1; i <= 12; i++) {
    const effort = i % 3 === 0 ? 0.87 : 0.68;
    const pace = paceAtFraction(trueVdot, effort);
    const date = addDays('2026-11-20', -i * 3);
    // Heart-rate reserve, and Daniels' %HRmax line, each matching the effort.
    const hrReserve = restingHr + effort * (maxHr - restingHr);
    const hrDaniels = ((effort + 0.09) / 1.04) * maxHr;
    withRest.push(run(date, 10000, 10 * pace, { avgHr: hrReserve, maxHr: hrReserve + 12 }));
    withoutRest.push(run(date, 10000, 10 * pace, { avgHr: hrDaniels, maxHr: hrDaniels + 12 }));
  }
  for (const [acts, rest] of [[withRest, restingHr], [withoutRest, undefined]] as const) {
    const est = estimateFitness(acts, '2026-11-20', maxHr, rest);
    assert.ok(est);
    assert.equal(est.method, 'heart_rate');
    assert.ok(Math.abs(est.vdot - trueVdot) < 1.5, `estimated ${est.vdot} (resting ${rest})`);
  }
});

test('one easy run is not enough for a fitness estimate', () => {
  // The case that predicted a 1:34 half: one 8 km run at 5:46/km, HR 139 of max 185.
  const acts = [run('2026-11-16', 8020, 46.3 * 60, { avgHr: 139, maxHr: 151 })];
  assert.equal(estimateFitness(acts, '2026-12-15', 185, 44), null);
  const p = predictGoal(
    { raceDate: '2027-09-12', distanceM: 21097.5, targetTimeS: 6000 },
    { today: '2026-12-15', fitness: null, runsAvailable: 1, adherence: null, consistency: 0, avgWeeklyKm: 1.9, longestRunKm: 8 },
  );
  assert.equal(p.outlook, 'unknown');
  assert.equal(p.predictedTimeS, null);
  assert.equal(p.working.runsUsed, 1);
  assert.equal(p.working.runsNeeded, 3);
});

test('easy runs at that heart rate no longer read as a 1:34 half', () => {
  // Three runs like that one, with resting HR 44: heart-rate reserve gives VDOT ≈ 44.6, not 50.5.
  const acts = ['2026-11-20', '2026-11-27', '2026-12-04'].map((d) => run(d, 8020, 46.3 * 60, { avgHr: 139 }));
  const est = estimateFitness(acts, '2026-12-15', 185, 44);
  assert.ok(est && est.vdot > 43 && est.vdot < 46, `vdot ${est?.vdot}`);
  const p = predictGoal(
    { raceDate: '2027-09-12', distanceM: 21097.5, targetTimeS: 6000 },
    { today: '2026-12-15', fitness: est, adherence: null, consistency: 0, avgWeeklyKm: 4, longestRunKm: 8 },
  );
  // Little volume: a half today is well over 1:50, and with no steady training nothing improves by race day.
  assert.ok(p.currentTimeS! > 110 * 60, `today ${p.currentTimeS}`);
  assert.equal(p.predictedTimeS, p.currentTimeS);
  assert.equal(p.outlook, 'at_risk');
});

test('steady training moves the race-day prediction', () => {
  const fitness = { vdot: 44, method: 'heart_rate' as const, basedOn: 12 };
  const goal = { raceDate: '2027-09-12', distanceM: 21097.5, targetTimeS: 6000 };
  const lazy = predictGoal(goal, { today: '2026-12-15', fitness, adherence: null, consistency: 0.2, avgWeeklyKm: 10, longestRunKm: 8 });
  const steady = predictGoal(goal, { today: '2026-12-15', fitness, adherence: null, consistency: 1, avgWeeklyKm: 32, longestRunKm: 16 });
  assert.ok(steady.predictedTimeS! < lazy.predictedTimeS! - 600, `steady ${steady.predictedTimeS} lazy ${lazy.predictedTimeS}`);
  assert.ok(Math.abs(steady.working.gain - 4) < 0.01, 'gain capped at +4 for VDOT 40–50');
  assert.equal(steady.working.racePenalty, 0);
});

test('a lone heart-rate spike is not taken as max HR', () => {
  const acts = [run('2026-10-01', 5000, 1500, { maxHr: 214 }), run('2026-10-05', 5000, 1500, { maxHr: 183 }), run('2026-10-09', 5000, 1500, { maxHr: 181 })];
  assert.equal(observedMaxHr(acts, '2026-12-01'), 183);
  acts.push(run('2026-10-12', 5000, 1500, { maxHr: 212 }));
  assert.equal(observedMaxHr(acts, '2026-12-01'), 214);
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
