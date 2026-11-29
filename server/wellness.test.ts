import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoWellness, parseGarminWellness, readiness } from './wellness.ts';
import { simplePlan, type SimpleCoachInput } from './analytics/simpleCoach.ts';

test('Garmin sleep, HRV and daily summary become one morning', () => {
  const d = parseGarminWellness(
    '2026-11-28',
    { dailySleepDTO: { sleepTimeSeconds: 25200, deepSleepSeconds: 4800, remSleepSeconds: 6000, lightSleepSeconds: 13200, awakeSleepSeconds: 900, sleepScores: { overall: { value: 81 } } }, restingHeartRate: 49, avgOvernightHrv: 60 },
    { hrvSummary: { lastNightAvg: 58, status: 'BALANCED', baseline: { balancedLow: 50, balancedUpper: 66 } } },
    { restingHeartRate: 48, bodyBatteryHighestValue: 87, averageStressLevel: -1 },
  );
  assert.equal(d.sleepS, 25200);
  assert.equal(d.sleepScore, 81);
  assert.equal(d.restingHr, 48, 'daily summary wins');
  assert.equal(d.hrvMs, 58, 'HRV service wins');
  assert.deepEqual([d.hrvBaselineLow, d.hrvBaselineHigh], [50, 66]);
  assert.equal(d.bodyBattery, 87);
  assert.equal(d.stressAvg, null, 'Garmin "no data" values are dropped');
  const empty = parseGarminWellness('2026-11-28', null, null, null);
  assert.equal(empty.sleepS, null);
});

test('readiness compares this morning with the runner’s own normal', () => {
  const today = '2026-11-28';
  const good = readiness(demoWellness(today, 123, false), today);
  assert.equal(good?.level, 'good');
  assert.deepEqual(good?.reasons, []);

  const bad = readiness(demoWellness(today, 123, true), today);
  assert.equal(bad?.level, 'poor');
  assert.equal(bad?.sleepS, 5 * 3600 + 10 * 60);
  assert.ok(bad!.reasons.length >= 3, bad!.reasons.join(' | '));
  assert.ok(bad!.restingHrNormal != null && bad!.restingHr! >= bad!.restingHrNormal + 5);

  // Old numbers say nothing about today.
  assert.equal(readiness(demoWellness('2026-11-20', 123, true), today), null);
});

test('Simple program: no hard session on the first day after a bad night', () => {
  // 2026-11-30 is a Monday; long run on Saturday puts the speed session on Monday.
  const input: SimpleCoachInput = {
    from: '2026-11-30',
    to: '2026-12-13',
    daysPerWeek: 4,
    longRunDay: 5,
    quality: 'intervals',
    vdot: 45,
    vdotMonthAgo: 45,
    avgWeeklyKm6w: 40,
    last14Km: 80,
    longestRunKm: 18,
    adherence: 0.85,
    availability: [],
  };
  const normal = simplePlan(input).workouts.find((w) => w.date === '2026-11-30');
  assert.ok(normal && !['easy', 'recovery'].includes(normal.kind), `expected a hard Monday, got ${normal?.kind}`);

  const tired = simplePlan({ ...input, recovery: { level: 'poor', reasons: ['Slept only 5 h 10 min.'] } });
  const monday = tired.workouts.find((w) => w.date === '2026-11-30');
  assert.equal(monday?.kind, 'recovery');
  assert.ok((monday?.distanceM ?? 0) <= 5000);
  assert.ok(tired.adjustments.some((a) => a.includes('not recovered')));
  assert.match(tired.assessment, /Slept only 5 h 10 min/);
  // The rest of the plan is unchanged.
  assert.equal(tired.workouts.filter((w) => w.date > '2026-11-30').length, simplePlan(input).workouts.filter((w) => w.date > '2026-11-30').length);
});
