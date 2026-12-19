import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoWellness, parseGarminWellness, readiness, sleepSummary, type WellnessDay } from './wellness.ts';
import { addDays } from './analytics/dates.ts';
import { simplePlan, type SimpleCoachInput } from './analytics/simpleCoach.ts';

const EMPTY_DAY: WellnessDay = { ...parseGarminWellness('2000-01-01', null, null, null) };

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

test('Garmin bedtime, wake-up, sleep need and stages are read in local time', () => {
  const startGmt = Date.parse('2026-12-14T21:16:26Z');
  const d = parseGarminWellness(
    '2026-12-15',
    {
      dailySleepDTO: {
        sleepTimeSeconds: 27180,
        sleepStartTimestampLocal: startGmt + 2 * 3600_000,
        sleepEndTimestampLocal: startGmt + 2 * 3600_000 + 27360_000,
        sleepStartTimestampGMT: startGmt,
        sleepNeed: { actual: 430, baseline: 470, recommendedBedtimeStartMins: 1420, recommendedBedtimeEndMins: 0 },
      },
      sleepLevels: [
        { startGMT: '2026-12-14T21:16:26.0', endGMT: '2026-12-14T21:26:26.0', activityLevel: 1 },
        { startGMT: '2026-12-14T21:26:26.0', endGMT: '2026-12-14T21:45:26.0', activityLevel: 0 },
        { startGMT: '2026-12-14T21:45:26.0', endGMT: '2026-12-14T22:01:26.0', activityLevel: 0 },
      ],
    },
    null,
    null,
  );
  assert.equal(d.sleepStart, '2026-12-14T23:16');
  assert.equal(d.sleepEnd, '2026-12-15T06:52');
  assert.equal(d.sleepNeedS, 430 * 60);
  assert.equal(d.sleepNeedBaselineS, 470 * 60);
  assert.deepEqual(d.bedtimeWindow, [1420, 0]);
  assert.deepEqual(d.stages, [[0, 10, 1], [10, 45, 0]], 'the same stage in a row is joined');
});

test('sleep summary: shortfall against the need, regularity and tonight’s bedtime', () => {
  const end = '2026-12-15';
  const night = (i: number, bed: string, wake: string, h: number) => ({
    date: addDays(end, i - 6),
    sleepS: h * 3600,
    sleepStart: `${addDays(end, i - 7)}T${bed}`,
    sleepEnd: `${addDays(end, i - 6)}T${wake}`,
    sleepNeedS: null,
    sleepNeedBaselineS: null,
  });
  const steady = Array.from({ length: 7 }, (_, i) => night(i, '23:00', '07:00', 7.5)).map((d) => ({ ...EMPTY_DAY, ...d }));
  const s = sleepSummary(steady, end)!;
  assert.equal(s.needFrom, 'default');
  assert.equal(s.needS, 8 * 3600);
  assert.equal(s.debtS, 7 * 1800, 'half an hour short every night');
  assert.equal(s.regularity, 'steady');
  assert.equal(s.bedtime?.avg, 23 * 60);
  assert.equal(s.wake?.avg, 7 * 60);
  assert.equal(s.verdict, 'short');
  // 8 h + a quarter of the 3.5 h shortfall (capped at 45 min), asleep by 22:00 to wake at 7:00.
  assert.equal(s.tonight.sleepS, 8 * 3600 + 45 * 60);
  assert.equal(s.tonight.bedtime, 22 * 60);

  // Bedtimes either side of midnight average to around midnight, not noon; a 2-hour swing is irregular.
  const swing = ['22:30', '01:30', '23:00', '02:00', '22:00', '01:00', '23:30'].map((bed, i) => ({ ...EMPTY_DAY, ...night(i, bed, '08:00', 8) }));
  const w = sleepSummary(swing, end)!;
  assert.ok(w.bedtime!.avg < 60 || w.bedtime!.avg > 23 * 60, String(w.bedtime!.avg));
  assert.equal(w.regularity, 'irregular');
  assert.equal(w.verdict, 'enough');
  assert.equal(w.debtS, 0);

  // Garmin's own need is used as is, without adding the shortfall again.
  const withNeed = steady.map((d) => ({ ...d, sleepNeedS: 7 * 3600 + 10 * 60 }));
  const g = sleepSummary(withNeed, end)!;
  assert.equal(g.needFrom, 'garmin');
  assert.equal(g.verdict, 'enough');
  assert.equal(g.tonight.sleepS, 7 * 3600 + 10 * 60);
  // Garmin's recommended bedtime is the starting point when there is one.
  const withWindow = sleepSummary(withNeed.map((d) => ({ ...d, bedtimeWindow: [1420, 0] as [number, number] })), end)!;
  assert.equal(withWindow.tonight.bedtime, 1420);
  assert.equal(withWindow.tonight.wake, 7 * 60 + 5, '23:40 + 15 min to fall asleep + 7 h 10 min');

  assert.equal(sleepSummary([], end), null);
});
