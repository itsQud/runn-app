import assert from 'node:assert/strict';
import { test } from 'node:test';
import { simplePlan, type SimpleCoachInput } from './simpleCoach.ts';
import { startOfWeek, weekdayMon0 } from './dates.ts';

// 2026-11-30 is a Monday.
const base: SimpleCoachInput = {
  from: '2026-11-30',
  to: '2026-12-27',
  daysPerWeek: 4,
  longRunDay: 6,
  quality: 'mixed',
  vdot: 45,
  vdotMonthAgo: 44,
  avgWeeklyKm6w: 40,
  last14Km: 82,
  longestRunKm: 18,
  adherence: 0.85,
  availability: [],
};
const km = (m?: number) => (m ?? 0) / 1000;
const weekKm = (plan: ReturnType<typeof simplePlan>, monday: string) =>
  plan.workouts.filter((w) => startOfWeek(w.date) === monday).reduce((s, w) => s + km(w.distanceM), 0);

test('builds from recent volume with the requested days and long-run day', () => {
  const plan = simplePlan(base);
  assert.equal(plan.weeks.length, 4);
  for (const wk of plan.weeks) assert.equal(plan.workouts.filter((w) => startOfWeek(w.date) === wk.weekStart).length, 4);
  assert.ok(plan.workouts.filter((w) => w.kind === 'long').every((w) => weekdayMon0(w.date) === 6));
  const w1 = weekKm(plan, '2026-11-30');
  assert.ok(w1 > 33 && w1 < 46, `week 1 ${w1} km should be near the recent 40 km`);
  // Week 4 is lighter than week 3, and growth stays within ~10% a week.
  assert.ok(weekKm(plan, '2026-12-21') < weekKm(plan, '2026-12-14'));
  assert.ok(weekKm(plan, '2026-12-07') <= w1 * 1.12);
  // No two hard days in a row.
  const hard = plan.workouts.filter((w) => ['tempo', 'intervals', 'long'].includes(w.kind)).map((w) => w.date).sort();
  for (let i = 1; i < hard.length; i++) assert.notEqual(Date.parse(hard[i]) - Date.parse(hard[i - 1]), 86400_000);
  assert.match(plan.assessment, /40 km a week/);
});

test('speed preference picks the session type', () => {
  const sprints = simplePlan({ ...base, quality: 'sprints' });
  assert.ok(sprints.workouts.some((w) => /sprints/.test(w.title)));
  assert.ok(!sprints.workouts.some((w) => /800 m/.test(w.title)));
});

test('eases back in after a break and holds steady when adherence is low', () => {
  const back = simplePlan({ ...base, last14Km: 6 });
  assert.match(back.weeks[0].focus, /Ease back in/);
  assert.ok(weekKm(back, '2026-11-30') < 30);
  const struggling = simplePlan({ ...base, adherence: 0.45 });
  assert.ok(weekKm(struggling, '2026-12-14') <= weekKm(struggling, '2026-11-30') * 1.05);
  assert.match(struggling.message, /lighter/);
});

test('works for a brand-new runner without fitness data', () => {
  const plan = simplePlan({ ...base, vdot: null, vdotMonthAgo: null, avgWeeklyKm6w: 0, last14Km: 0, longestRunKm: 0, adherence: null, daysPerWeek: 3 });
  assert.ok(plan.workouts.length >= 9);
  assert.ok(plan.workouts.every((w) => w.paceSPerKm === undefined));
  assert.ok(weekKm(plan, '2026-11-30') <= 15);
});

test('tapers into a race inside the window and puts the race on its day', () => {
  const plan = simplePlan({ ...base, to: '2026-12-20', goal: { raceName: 'Winter Half', raceDate: '2026-12-20', distanceM: 21097.5, targetTimeS: 5700, outlook: 'within_reach' } });
  const race = plan.workouts.find((w) => w.kind === 'race');
  assert.equal(race?.date, '2026-12-20');
  assert.ok(!plan.workouts.some((w) => w.date === '2026-12-19'), 'rest the day before');
  assert.equal(plan.weeks.at(-1)?.focus, 'Race week');
  assert.ok(weekKm(plan, '2026-12-14') - 21.1 < weekKm(plan, '2026-11-30'));
});

test("can't-train days move the long run, low days become recovery", () => {
  const plan = simplePlan({
    ...base,
    availability: [
      { date: '2026-12-06', status: 'unavailable' }, // Sunday long run
      { date: '2026-12-01', status: 'low' }, // Tuesday quality
    ],
  });
  assert.ok(!plan.workouts.some((w) => w.date === '2026-12-06'));
  assert.ok(plan.workouts.some((w) => w.kind === 'long' && startOfWeek(w.date) === '2026-11-30'), 'long run moved, not dropped');
  const tue = plan.workouts.find((w) => w.date === '2026-12-01');
  assert.equal(tue?.kind, 'recovery');
  assert.ok(km(tue?.distanceM) <= 5);
  assert.equal(plan.adjustments.length, 2);
});

test('water and gel advice only on long runs that take over 75 minutes', () => {
  const short = simplePlan({ ...base, avgWeeklyKm6w: 12, last14Km: 24, longestRunKm: 4, daysPerWeek: 3 });
  const shortLong = short.workouts.filter((w) => w.kind === 'long');
  assert.ok(shortLong.length > 0);
  assert.ok(shortLong.every((w) => !/gel/.test(w.notes ?? '')), 'no fuel advice on short long runs');

  const long = simplePlan({ ...base, avgWeeklyKm6w: 60, last14Km: 120, longestRunKm: 24, daysPerWeek: 5 });
  const big = long.workouts.filter((w) => w.kind === 'long' && (w.distanceM ?? 0) >= 16000);
  assert.ok(big.length > 0);
  assert.ok(big.every((w) => /water and a gel/.test(w.notes ?? '')), 'fuel advice on runs over 75 minutes');
});
