import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePlan, type AiPlanRaw } from './aiCoach.ts';
import { planPaces, type PlanLimits } from './planLimits.ts';
import { cleanStyle, defaultStyle } from './plans.ts';

const style = defaultStyle();
const limits = (over: Partial<PlanLimits> = {}): PlanLimits => ({ longRun: style.longRun, levelMaxKm: 28, longestRecentKm: 10, avgWeeklyKm: 25, paces: planPaces(style.pace, 40), ...over });
const s = (date: string, kind: AiPlanRaw['workouts'][number]['kind'], distanceKm: number, paceSPerKm: number | null = null, notes = 'Steady.') => ({ date, kind, title: `${kind} run`, distanceKm, paceSPerKm, notes });
const write = (workouts: AiPlanRaw['workouts'], l: PlanLimits, raceDate?: string) =>
  normalizePlan({ assessment: 'a', message: 'm', weeks: [{ weekStart: '2027-01-04', focus: 'Base', targetKm: 33 }], workouts }, { from: '2027-01-04', to: '2027-01-31', availability: [], raceDate, limits: l });
const km = (p: { workouts: { distanceM?: number }[] }) => p.workouts.map((w) => w.distanceM! / 1000);

test('6, 5 and 4 km and then an 18 km long run is not possible', () => {
  const plan = write([s('2027-01-05', 'easy', 6), s('2027-01-07', 'easy', 5), s('2027-01-08', 'easy', 4), s('2027-01-10', 'long', 18, 283, '18 km at 4:43/km')], limits());
  assert.deepEqual(km(plan), [6, 5, 4, 10], '40% of the week: 10 of 25 km');
  assert.equal(plan.weeks[0].targetKm, 25, 'the week’s total follows');
  assert.ok(!/18|4:43/.test(plan.workouts[3].notes!), 'the note no longer talks about the longer run');
  assert.ok(plan.workouts[3].paceSPerKm! > 283);
  assert.ok(plan.adjustments.length > 0);
});

test('a first week that starts midweek is measured against the usual week', () => {
  const plan = (avgWeeklyKm: number) =>
    normalizePlan(
      { assessment: 'a', message: 'm', weeks: [], workouts: [s('2027-01-06', 'easy', 6), s('2027-01-08', 'easy', 4), s('2027-01-10', 'long', 18)] },
      { from: '2027-01-06', to: '2027-01-31', availability: [], limits: limits({ longestRecentKm: 20, avgWeeklyKm }) },
    );
  assert.deepEqual(km(plan(24)), [6, 4, 9.5], '40% of 24 km');
  assert.deepEqual(km(plan(40)), [6, 4, 16]);
});

test('long runs grow week by week from the longest recent run', () => {
  const week = (monday: number) => [s(`2027-01-${String(monday + 1).padStart(2, '0')}`, 'easy', 10), s(`2027-01-${String(monday + 3).padStart(2, '0')}`, 'easy', 10), s(`2027-01-${String(monday + 6).padStart(2, '0')}`, 'long', 25)];
  const plan = write([...week(4), ...week(11), ...week(18)], limits());
  assert.deepEqual(plan.workouts.filter((w) => w.kind === 'long').map((w) => w.distanceM), [11000, 12000, 13000]);
});

test('the plan’s and the level’s longest run both hold; races do not count', () => {
  const run = (l: Partial<PlanLimits>) => km(write([s('2027-01-05', 'long', 30)], limits({ longestRecentKm: 40, ...l })))[0];
  assert.equal(run({ levelMaxKm: 18 }), 18);
  assert.equal(run({ longRun: { ...style.longRun, maxKm: 21 } }), 21);
  assert.equal(run({ longestRecentKm: 0, levelMaxKm: 10 }), 10, 'no recent runs: the level decides');
  const race = write([s('2027-01-10', 'race', 42.2, 256)], limits(), '2027-01-10');
  assert.equal(race.workouts[0].distanceM, 42200);
  assert.equal(race.workouts[0].paceSPerKm, 256);
});

test('a week within the limits is left as written', () => {
  const p = planPaces(style.pace, 40)!;
  const plan = write([s('2027-01-05', 'easy', 8, Math.round(p.easy) + 5), s('2027-01-07', 'tempo', 9, Math.round(p.threshold)), s('2027-01-10', 'long', 11, Math.round(p.long))], limits());
  assert.deepEqual(km(plan), [8, 9, 11]);
  assert.deepEqual(plan.adjustments, []);
});

test('paces come from current form, or from the goal time when the plan says so', () => {
  const goal = { distanceM: 42195, targetTimeS: 3 * 3600 };
  const form = planPaces(style.pace, 40, goal)!;
  const fromGoal = planPaces({ ...style.pace, source: 'goal' }, 40, goal)!;
  assert.equal(form.source, 'form');
  assert.ok(Math.abs(fromGoal.marathon - 256) < 1.5, '3:00 is 4:16/km');
  assert.ok(form.marathon > fromGoal.marathon + 30);
  assert.ok(Math.abs(form.easy - form.marathon - 45) < 0.01 && Math.abs(form.long - form.marathon - 30) < 0.01 && form.recovery > form.easy);
  assert.equal(planPaces({ ...style.pace, source: 'goal' }, 40, null)!.source, 'form', 'no goal: current form');
  assert.equal(planPaces(style.pace, null, goal), null);
  assert.equal(write([s('2027-01-05', 'easy', 5, 300)], limits({ paces: null })).workouts[0].paceSPerKm, undefined, 'no estimate, no pace');
});

test('plans saved before these settings get the defaults, and odd values are clamped', () => {
  const old = cleanStyle({ name: 'Old plan' });
  assert.deepEqual([old.longRun, old.pace], [style.longRun, style.pace]);
  const odd = cleanStyle({ longRun: { sharePct: 90, overLongestPct: -5, maxKm: 100 }, pace: { source: 'x', easySlowerS: 999, longSlowerS: 20 } });
  assert.deepEqual(odd.longRun, { sharePct: 60, overLongestPct: 0, maxKm: 42 });
  assert.deepEqual(odd.pace, { source: 'form', easySlowerS: 150, longSlowerS: 20 });
});
