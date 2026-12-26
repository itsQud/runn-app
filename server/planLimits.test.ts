import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePlan, type AiPlanRaw } from './aiCoach.ts';
import { addDays, startOfWeek } from './analytics/dates.ts';
import { planPaces, restartWeekKm, type PlanLimits } from './planLimits.ts';
import { cleanStyle, defaultStyle } from './plans.ts';

const style = defaultStyle();
const limits = (over: Partial<PlanLimits> = {}): PlanLimits => ({ longRun: style.longRun, levelMaxKm: 28, longestRecentKm: 10, usualWeekKm: 60, maxDaysPerWeek: 5, weeklyIncreasePct: 10, rules: style.rules, paces: planPaces(style.pace, 40), ...over });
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
  const plan = (usualWeekKm: number) =>
    normalizePlan(
      { assessment: 'a', message: 'm', weeks: [], workouts: [s('2027-01-06', 'easy', 6), s('2027-01-08', 'easy', 4), s('2027-01-10', 'long', 18)] },
      { from: '2027-01-06', to: '2027-01-31', availability: [], limits: limits({ longestRecentKm: 20, usualWeekKm }) },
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

const day = (n: number) => `2027-01-${String(n).padStart(2, '0')}`;
const weekKm = (p: { workouts: { date: string; distanceM?: number }[] }, monday: number) => p.workouts.filter((w) => w.date >= day(monday) && w.date <= day(monday + 6)).reduce((sum, w) => sum + w.distanceM! / 1000, 0);
const bigWeek = (monday: number) => [s(day(monday), 'easy', 10), s(day(monday + 2), 'tempo', 10, null, '2 km + 3 × 2 km'), s(day(monday + 4), 'easy', 8), s(day(monday + 6), 'long', 16)];

test('weekly distance grows by at most the level’s percent, week after week', () => {
  const plan = write([...bigWeek(4), ...bigWeek(11), ...bigWeek(18)], limits({ usualWeekKm: 30, longestRecentKm: 20, weeklyIncreasePct: 10 }));
  const weeks = [4, 11, 18].map((m) => weekKm(plan, m));
  assert.ok(weeks[0] <= 33 && weeks[0] >= 31, `first week ${weeks[0]}`);
  assert.ok(weeks[1] <= weeks[0] * 1.1 && weeks[1] > weeks[0]);
  assert.ok(weeks[2] <= weeks[1] * 1.1 && weeks[2] > weeks[1]);
  assert.ok(plan.workouts[1].distanceM! >= 9000, 'quality sessions give way last');
  assert.ok(plan.adjustments.some((a) => /10%/.test(a)));
});

test('a lighter week does not hold back the week after it', () => {
  const plan = write([...bigWeek(4), s(day(11), 'easy', 6), s(day(13), 'easy', 6), ...bigWeek(18)], limits({ usualWeekKm: 42, longestRecentKm: 20 }));
  assert.equal(weekKm(plan, 18), weekKm(plan, 4));
});

test('the week the plan starts in counts what was already run', () => {
  const plan = (km: number) => write(bigWeek(4), limits({ usualWeekKm: 40, longestRecentKm: 20, startWeek: { weekStart: day(4), km, days: 1 } }));
  assert.equal(weekKm(plan(0), 4), 44);
  assert.ok(weekKm(plan(12), 4) <= 32);
});

test('runs are not cut below 3 km, and without recent runs the first whole week sets the start', () => {
  assert.deepEqual(km(write([s(day(5), 'easy', 5), s(day(7), 'easy', 5), s(day(10), 'easy', 5)], limits({ usualWeekKm: 2, longestRecentKm: 2 }))), [3, 3, 3]);
  const fresh = write([...bigWeek(4), ...bigWeek(11).map((w) => ({ ...w, distanceKm: 16 }))], limits({ usualWeekKm: 0, longestRecentKm: 0 }));
  assert.equal(weekKm(fresh, 4), 44);
  assert.ok(weekKm(fresh, 11) <= 48.4);
});

test('a level’s days per week: optional and easy runs go first, races stay', () => {
  const six = [s(day(4), 'easy', 6), s(day(5), 'recovery', 4), s(day(6), 'tempo', 8), s(day(7), 'easy', 5), s(day(8), 'easy', 6), s(day(10), 'long', 10)];
  const plan = write(six, limits({ maxDaysPerWeek: 3 }));
  assert.deepEqual(plan.workouts.map((w) => w.kind), ['tempo', 'easy', 'long'], 'recovery and the shorter easy runs are gone');
  assert.ok(plan.adjustments.some((a) => /removed runs: 3/.test(a)));
  const race = write([s(day(5), 'easy', 5), s(day(7), 'easy', 5), s(day(8), 'long', 8), s(day(10), 'race', 10)], limits({ maxDaysPerWeek: 2 }), day(10));
  assert.deepEqual(race.workouts.map((w) => w.kind), ['long', 'race']);
  const started = write(six, limits({ maxDaysPerWeek: 4, startWeek: { weekStart: day(4), km: 5, days: 2 } }));
  assert.equal(started.workouts.length, 2, 'days already run count');
});

test('a small week keeps fewer runs of a useful length instead of many tiny ones', () => {
  const plan = write([s(day(4), 'easy', 6), s(day(6), 'tempo', 8), s(day(7), 'easy', 5), s(day(8), 'easy', 6), s(day(10), 'long', 12)], limits({ usualWeekKm: 15, longestRecentKm: 8 }));
  assert.equal(plan.workouts.length, 4);
  assert.ok(weekKm(plan, 4) <= 17);
  assert.deepEqual(plan.workouts.map((w) => w.kind), ['easy', 'tempo', 'easy', 'long'], 'the plan’s key sessions stay');
});

test('when easy runs alone cannot make room, every run shrinks alike', () => {
  const plan = write([s(day(4), 'easy', 8), s(day(5), 'intervals', 10), s(day(7), 'tempo', 12), s(day(10), 'long', 18)], limits({ usualWeekKm: 25, longestRecentKm: 20 }));
  const [easy, intervals, tempo, long] = km(plan);
  assert.ok(weekKm(plan, 4) <= 27.5);
  assert.ok(intervals < 10 && tempo < 12, 'quality sessions shrink too');
  assert.ok(easy > 3 && long >= tempo, `the long run is not squeezed to nothing: ${km(plan)}`);
});

const weeksOf = (kms: number[], longs: number[]) => kms.flatMap((total, i) => {
  const d = (n: number) => addDays('2027-01-04', i * 7 + n);
  return [s(d(1), 'easy', (total - longs[i]) / 2), s(d(3), 'easy', (total - longs[i]) / 2), s(d(6), 'long', longs[i])];
});
const block = (workouts: AiPlanRaw['workouts'], l: PlanLimits) => {
  const p = normalizePlan({ assessment: 'a', message: 'm', weeks: [], workouts }, { from: '2027-01-04', to: '2027-02-28', availability: [], limits: l });
  const totals = new Map<string, number>();
  for (const w of p.workouts) totals.set(startOfWeek(w.date), (totals.get(startOfWeek(w.date)) ?? 0) + w.distanceM! / 1000);
  return { kms: [...totals.values()], longs: p.workouts.filter((w) => w.kind === 'long').map((w) => w.distanceM! / 1000), adjustments: p.adjustments };
};

test('a runner building back to known distances may grow faster, and the usual limit returns after that', () => {
  const back = limits({ usualWeekKm: 35, longestRecentKm: 14, proven: { weekKm: 69, longKm: 32 } });
  const written = weeksOf([38, 44, 50, 42, 54], [15, 17.5, 20, 16, 21.5]);
  assert.deepEqual(block(written, back).longs, [15, 17.5, 20, 16, 21.5]);
  assert.deepEqual(block(written, back).adjustments, []);
  assert.ok(block(written, { ...back, proven: null }).kms[2] < 48, 'without that history 10% a week');
  const wild = block(weeksOf([70, 70, 70, 70], [28, 28, 28, 28]), back).kms;
  assert.ok(wild[0] <= 42 && wild[1] <= wild[0] * 1.2 + 0.01 && wild[2] <= 55.2, String(wild));
  assert.ok(wild[3] <= wild[2] * 1.1 + 0.01);
  assert.ok(block(weeksOf([70], [40]), limits({ usualWeekKm: 90, longestRecentKm: 30, levelMaxKm: 32, proven: { weekKm: 69, longKm: 32 } })).longs[0] <= 32);
});

test('every fourth full week is lighter, unless the plan already has a lighter one', () => {
  const flat = block(weeksOf([40, 40, 40, 40, 40, 40, 40, 40], Array(8).fill(15)), limits({ usualWeekKm: 40, longestRecentKm: 15, recoveryEvery: 4 }));
  assert.deepEqual(flat.kms.map((x) => x <= 32), [false, false, false, true, false, false, false, true]);
  const planned = block(weeksOf([40, 40, 30, 40, 40, 40], Array(6).fill(12)), limits({ usualWeekKm: 40, longestRecentKm: 15, recoveryEvery: 4 }));
  assert.deepEqual(planned.adjustments, []);
  assert.deepEqual(block(weeksOf([40, 40, 40, 40], Array(4).fill(15)), limits({ usualWeekKm: 40, longestRecentKm: 15, recoveryEvery: 0 })).adjustments, []);
});

test('a returning runner starts from what a recent run and their earlier weeks support', () => {
  const proven = { weekKm: 26, longKm: 16 };
  assert.equal(restartWeekKm({ proven }, 10.5), 13, 'half of the known week');
  assert.equal(restartWeekKm({ proven }, 3), 4.5, 'a careful first run keeps it small');
  assert.equal(restartWeekKm({ proven }, 0), 0);
  assert.equal(restartWeekKm({ proven: null }, 10.5), 0, 'an injury or no history: no head start');
});

test('a shortened hard session never holds the whole run to its hard pace', () => {
  const p = planPaces(style.pace, 40)!;
  const fast = Math.round(p.interval);
  const week = (hardKm: number) => [s('2027-01-05', 'intervals', hardKm, fast, '10 × 800 m.'), s('2027-01-07', 'easy', 6), s('2027-01-10', 'long', 8)].map((w) => (w.kind === 'intervals' ? { ...w, title: 'Hills 10 × 60 s' } : w));
  const cut = write(week(14), limits({ longestRecentKm: 7 })).workouts[0];
  assert.ok(cut.distanceM! < 14000);
  assert.equal(cut.kind, 'intervals');
  assert.equal(cut.title, 'Hills', 'no repeats that no longer fit');
  assert.equal(cut.paceSPerKm, undefined, 'the watch must not ask for it from the first metre');
  assert.match(cut.notes!, new RegExp(`${cut.distanceM! / 1000} km in all\\. Warm up.*Hard part: \\d:\\d\\d/km`));

  const tiny = write(week(6), limits({ longestRecentKm: 7, usualWeekKm: 8 })).workouts.find((w) => w.date === '2027-01-05')!;
  assert.ok(tiny.distanceM! < 5000);
  assert.equal(tiny.kind, 'easy', 'too short for hard work');
  assert.equal(tiny.paceSPerKm, Math.round(p.easy));
  assert.match(tiny.notes!, /comfortable/);
  assert.equal(write([s('2027-01-05', 'tempo', 9, fast)], limits()).workouts[0].notes, 'Steady.', 'an uncut session is left as written');
});
