import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { db, getIntegration, saveIntegration } from './db.ts';
import { fromWhoop, mergeRows, saveActivities } from './activities.ts';
import { demoWellness, getWellness, parseWhoopWellness, readiness, saveWellness, wellnessDays, type WhoopRecoveryRaw, type WhoopSleepRaw } from './wellness.ts';
import { consumeWhoopState, whoopAuthorizeUrl, whoopLocal } from './whoop.ts';

const sleep = (id: string, start: string, end: string, extra: Partial<WhoopSleepRaw> = {}): WhoopSleepRaw => ({
  id,
  start,
  end,
  timezone_offset: '+02:00',
  nap: false,
  score_state: 'SCORED',
  score: {
    stage_summary: {
      total_awake_time_milli: 1_800_000,
      total_light_sleep_time_milli: 13_200_000,
      total_slow_wave_sleep_time_milli: 5_400_000,
      total_rem_sleep_time_milli: 6_600_000,
    },
    sleep_performance_percentage: 88,
  },
  ...extra,
});

test('WHOOP times become the member’s local time', () => {
  assert.equal(whoopLocal('2026-12-17T22:30:00.000Z', '+02:00'), '2026-12-18T00:30:00');
  assert.equal(whoopLocal('2026-12-18T03:00:00.000Z', '-05:00'), '2026-12-17T22:00:00');
  assert.equal(whoopLocal('2026-12-18T03:00:00.000Z', '-0500'), '2026-12-17T22:00:00');
  assert.equal(whoopLocal('2026-12-18T03:00:00.000Z', undefined), '2026-12-18T03:00:00');
});

test('WHOOP sleep, recovery and strain become mornings', () => {
  const recoveries: WhoopRecoveryRaw[] = [
    { sleep_id: 's2', score_state: 'SCORED', score: { recovery_score: 28, resting_heart_rate: 52, hrv_rmssd_milli: 41.7, user_calibrating: false } },
  ];
  const days = parseWhoopWellness(
    [
      sleep('s1', '2026-12-17T12:00:00Z', '2026-12-17T12:40:00Z', { nap: true }),
      sleep('s2', '2026-12-17T21:00:00Z', '2026-12-18T05:00:00Z'),
    ],
    recoveries,
    [{ start: '2026-12-17T05:10:00Z', timezone_offset: '+02:00', score_state: 'SCORED', score: { strain: 12.345 } }],
  );
  assert.deepEqual(
    days.map((d) => d.date),
    ['2026-12-17', '2026-12-18'],
    'the nap is left out; strain goes on the day its cycle started',
  );
  const [yesterday, today] = days;
  assert.equal(yesterday.strain, 12.3);
  assert.equal(yesterday.sleepS, null);
  assert.equal(today.sleepS, 13200 + 5400 + 6600, 'time asleep leaves out time awake');
  assert.equal(today.deepS, 5400);
  assert.equal(today.awakeS, 1800);
  assert.equal(today.sleepScore, 88);
  assert.equal(today.restingHr, 52);
  assert.equal(today.hrvMs, 41.7);
  assert.equal(today.recoveryScore, 28);

  // With Garmin connected only WHOOP's own numbers are kept.
  const withGarmin = parseWhoopWellness([sleep('s2', '2026-12-17T21:00:00Z', '2026-12-18T05:00:00Z')], recoveries, [], true);
  assert.equal(withGarmin[0].sleepS, null);
  assert.equal(withGarmin[0].hrvMs, null);
  assert.equal(withGarmin[0].recoveryScore, 28);

  // While WHOOP is calibrating the recovery score isn't used.
  const calibrating = parseWhoopWellness([sleep('s2', '2026-12-17T21:00:00Z', '2026-12-18T05:00:00Z')], [{ ...recoveries[0], score: { ...recoveries[0].score, user_calibrating: true } }], []);
  assert.equal(calibrating[0].recoveryScore, null);
  assert.equal(calibrating[0].restingHr, 52);
});

test('a red WHOOP recovery is a reason to take it easier', () => {
  const today = '2026-11-28';
  const days = demoWellness(today, 123, false);
  days[days.length - 1] = { ...days[days.length - 1], recoveryScore: 25 };
  const r = readiness(days, today);
  assert.equal(r?.recoveryScore, 25);
  assert.ok(r?.reasons.some((x) => x.includes('WHOOP recovery only 25%')));
  assert.equal(r?.level, 'fair');
  days[days.length - 1] = { ...days[days.length - 1], recoveryScore: 12 };
  assert.equal(readiness(days, today)?.level, 'poor');
});

test('WHOOP workouts are imported and merge with the same Garmin run', () => {
  const whoop = fromWhoop({
    id: 'ecfc6a15-4661-442f-a9a4-f160dd7afae8',
    start: '2026-12-18T06:00:00.000Z',
    end: '2026-12-18T06:45:00.000Z',
    timezone_offset: '+02:00',
    sport_name: 'running',
    score_state: 'SCORED',
    score: { average_heart_rate: 150, max_heart_rate: 172, kilojoule: 2092, distance_meter: 9000, altitude_gain_meter: 40 },
  });
  assert.equal(whoop.id, 'whoop-ecfc6a15-4661-442f-a9a4-f160dd7afae8');
  assert.equal(whoop.start_local, '2026-12-18T08:00:00');
  assert.equal(whoop.type, 'Running');
  assert.equal(whoop.duration_s, 2700);
  assert.equal(whoop.calories, 500);

  const garmin = { ...whoop, id: 'garmin-1', source: 'garmin' as const, name: 'Morning run', avg_hr: 148, calories: null, start_local: '2026-12-18T08:01:00' };
  const [merged, ...rest] = mergeRows([whoop, garmin]);
  assert.equal(rest.length, 0);
  assert.equal(merged.id, 'garmin-1', 'Garmin’s numbers win');
  assert.deepEqual(merged.sources, ['garmin', 'whoop']);
  assert.equal(merged.avgHr, 148);
  assert.equal(merged.calories, 500, 'gaps are filled from WHOOP');
});

test('WHOOP connection: stored, shows sleep and recovery, keeps Garmin numbers', () => {
  const runner = createAccount({ name: 'Whoop Runner', email: 'whoop-runner@example.com', role: 'runner' });
  const today = '2026-12-18';
  saveWellness(runner.id, [{ ...demoWellness(today, 1, false)[27], date: today, recoveryScore: null, strain: null }]);
  assert.deepEqual(wellnessDays(runner, today), [], 'nothing without a connected source');

  saveIntegration(runner.id, 'whoop', { accessToken: 'a', refreshToken: 'r', expiresAt: 0, user: { id: 1, name: 'W' } });
  assert.ok(getIntegration(runner.id, 'whoop'), 'the integrations table accepts WHOOP');
  assert.equal(wellnessDays(runner, today).length, 1);

  // A WHOOP import with only recovery and strain keeps the sleep already stored.
  const before = getWellness(runner.id, today, today)[0];
  saveWellness(runner.id, [{ date: today, sleepS: null, deepS: null, remS: null, lightS: null, awakeS: null, sleepScore: null, restingHr: null, hrvMs: null, hrvStatus: null, hrvBaselineLow: null, hrvBaselineHigh: null, bodyBattery: null, stressAvg: null, recoveryScore: 71, strain: 9.4 }]);
  const after = getWellness(runner.id, today, today)[0];
  assert.equal(after.sleepS, before.sleepS);
  assert.equal(after.hrvMs, before.hrvMs);
  assert.equal(after.recoveryScore, 71);
  assert.equal(after.strain, 9.4);

  saveActivities(runner.id, [
    fromWhoop({ id: 'w1', start: '2026-12-17T06:00:00Z', end: '2026-12-17T06:30:00Z', timezone_offset: 'Z', sport_name: 'running', score_state: 'SCORED', score: {} }),
  ]);
  assert.ok(db.prepare("SELECT 1 FROM activities WHERE id = 'whoop-w1'").get());
});

test('WHOOP sign-in state is single use and tied to the runner', () => {
  process.env.WHOOP_CLIENT_ID = 'client';
  process.env.WHOOP_CLIENT_SECRET = 'secret';
  const url = new URL(whoopAuthorizeUrl('runner-1', 'https://runn.example/api/whoop/callback'));
  assert.equal(url.origin + url.pathname, 'https://api.prod.whoop.com/oauth/oauth2/auth');
  assert.ok(url.searchParams.get('scope')?.split(' ').includes('offline'), 'offline gives a refresh token');
  const state = url.searchParams.get('state')!;
  assert.ok(state.length >= 8);
  assert.equal(consumeWhoopState(state), 'runner-1');
  assert.equal(consumeWhoopState(state), undefined);
  delete process.env.WHOOP_CLIENT_ID;
  delete process.env.WHOOP_CLIENT_SECRET;
});
