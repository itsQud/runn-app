import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { fromSuunto, listActivities } from './activities.ts';
import { parseSuuntoWorkout } from './activityDetails.ts';
import { createAccount } from './accounts.ts';
import { getIntegration, saveIntegration } from './db.ts';
import { jwtClaims, runnerForSuuntoUser, verifySuuntoSignature } from './suunto.ts';
import { handleSuuntoNotification } from './suuntoWebhook.ts';
import { getWellness, localDateOf, parseSuuntoWellness } from './wellness.ts';

test('a Suunto workout becomes an activity in the runner’s local time', () => {
  const a = fromSuunto({
    workoutKey: '5b190f5c52ce7b316acbd520',
    activityId: 22,
    startTime: Date.UTC(2026, 11, 17, 5, 30), // 05:30 UTC
    timeOffsetInMinutes: 120,
    totalTime: 3600.4,
    totalDistance: 10012,
    totalAscent: 140,
    energyConsumption: 720,
    hrdata: { workoutAvgHR: 148, workoutMaxHR: 171 },
  });
  assert.equal(a.id, 'suunto-5b190f5c52ce7b316acbd520');
  assert.equal(a.type, 'Trail running');
  assert.equal(a.name, 'Trail running', 'no workout name: the type is used');
  assert.equal(a.start_local, '2026-12-17T07:30:00');
  assert.equal(a.date, '2026-12-17');
  assert.equal(a.distance_m, 10012);
  assert.equal(a.avg_hr, 148);
  assert.equal(a.max_hr, 171);
  assert.equal(a.calories, 720);
  assert.equal(fromSuunto({ workoutKey: 'x', startTime: 1, activityId: 999 }).type, 'Activity');
});

test('a Suunto workout webhook saves the run', () => {
  const runner = createAccount({ name: 'Merge', email: 'merge-suunto@test.dev', role: 'runner', password: 'pw-12345678' });
  saveIntegration(runner.id, 'suunto', { accessToken: 'a', refreshToken: 'r', expiresAt: 0, username: 'merge' });
  return handleSuuntoNotification({
    type: 'WORKOUT_CREATED',
    username: 'merge',
    workout: { workoutKey: 'k1', activityId: 1, startTime: Date.parse('2026-12-10T06:00:00Z'), timeOffsetInMinutes: 0, totalDistance: 8000, totalTime: 2400 },
  }).then((result) => {
    assert.equal(result, 'workout saved');
    const list = listActivities(runner.id);
    assert.equal(list.length, 1);
    assert.deepEqual(list[0].sources, ['suunto']);
    assert.equal(list[0].isRun, true);
  });
});

test('Suunto sleep and Resources become one morning per night', () => {
  const night = (duration: number, nap: boolean) => ({
    timestamp: '2026-12-16T23:10:00.000+02:00',
    entryData: {
      Duration: duration,
      DeepSleepDuration: 4000,
      LightSleepDuration: 14000,
      REMSleepDuration: 6000,
      WakeAfterSleepOnsetDuration: 1200,
      SleepQualityScore: 78,
      HRMin: 46,
      AvgHRV: 61,
      IsNap: nap,
      SleepId: 1736112540,
    },
  });
  const days = parseSuuntoWellness(
    // Suunto resends a growing night; the first part can be flagged as a nap.
    [night(3 * 3600, true), night(7 * 3600, false), night(6 * 3600, false)],
    [
      { timestamp: '2026-12-17T05:00:00Z', entryData: { Balance: 0.71 } },
      { timestamp: '2026-12-17T07:30:00Z', entryData: { Balance: 0.84 } },
    ],
  );
  assert.equal(days.length, 1);
  const d = days[0];
  assert.equal(d.date, '2026-12-17', 'the morning the night ended on');
  assert.equal(d.sleepS, 24000, 'deep + light + REM');
  assert.equal(d.awakeS, 1200);
  assert.equal(d.sleepScore, 78);
  assert.equal(d.restingHr, 46);
  assert.equal(d.hrvMs, 61);
  assert.equal(d.bodyBattery, 84, 'highest Resources of the day');
  assert.equal(localDateOf('2026-12-16T23:30:00-05:00', 3600), '2026-12-17');
});

test('Suunto webhooks: signature, sleep merged with Resources, unknown users ignored', async () => {
  const body = Buffer.from('{"type":"WORKOUT_CREATED"}');
  const sig = createHmac('sha256', 'shh').update(body).digest('hex');
  assert.equal(verifySuuntoSignature(body, sig, 'shh'), true);
  assert.equal(verifySuuntoSignature(body, sig, 'other'), false);
  assert.equal(verifySuuntoSignature(body, undefined, 'shh'), false);

  const runner = createAccount({ name: 'Sleepy', email: 'sleepy-suunto@test.dev', role: 'runner', password: 'pw-12345678' });
  saveIntegration(runner.id, 'suunto', { accessToken: 'a', refreshToken: 'r', expiresAt: 0, username: 'sleepy' });
  assert.equal(runnerForSuuntoUser('sleepy'), runner.id);
  await handleSuuntoNotification({
    type: 'SUUNTO_247_SLEEP_CREATED',
    username: 'sleepy',
    samples: [{ timestamp: '2026-12-16T22:00:00Z', entryData: { Duration: 28000, DeepSleepDuration: 5000, LightSleepDuration: 15000, REMSleepDuration: 6000, HRMin: 50 } }],
  });
  await handleSuuntoNotification({ type: 'SUUNTO_247_RECOVERY_CREATED', username: 'sleepy', samples: [{ timestamp: '2026-12-17T09:00:00Z', entryData: { Balance: 0.9 } }] });
  const [day] = getWellness(runner.id, '2026-12-17', '2026-12-17');
  assert.equal(day.sleepS, 26000);
  assert.equal(day.restingHr, 50, 'the Resources webhook kept the night');
  assert.equal(day.bodyBattery, 90);
  assert.equal(await handleSuuntoNotification({ type: 'WORKOUT_CREATED', username: 'nobody' }), 'unknown user');
  assert.ok(getIntegration(runner.id, 'suunto'), 'Suunto connections fit in the integrations table');
});

test('Suunto workout streams line up into one recording', () => {
  const t0 = Date.parse('2026-12-17T06:00:00Z');
  const pts = (vals: number[], step = 1000) => vals.map((value, i) => ({ timestamp: t0 + i * step, value }));
  const d = parseSuuntoWorkout({
    startTime: t0,
    hrdata: { workoutAvgHR: 150, workoutMaxHR: 160 },
    extensions: [
      { type: 'HeartrateStreamExtension', points: pts([2.5, 2.5, 2.6, 2.6]) }, // Hz
      { type: 'SpeedStreamExtension', points: pts([3, 3, 3, 3]) },
      { type: 'CadenceStreamExtension', points: pts([1.45, 1.45], 2000) }, // step pairs per second
      { type: 'LocationStreamExtension', locationPoints: [{ timestamp: t0, latitude: 54.68, longitude: 25.28 }] },
    ],
  });
  assert.deepEqual(d.time, [0, 1, 2, 3]);
  assert.deepEqual(d.series.heartRate, [150, 150, 156, 156]);
  assert.deepEqual(d.series.cadence, [174, 174, 174, 174]);
  assert.deepEqual(d.distance, [0, 3, 6, 9]);
  assert.deepEqual(d.route, [[54.68, 25.28]]);
  assert.equal(d.summary.avgHr, 150);
});

test('the Suunto username comes from the access token', () => {
  const payload = Buffer.from(JSON.stringify({ user: 'runner42', exp: 1800000000 })).toString('base64url');
  assert.deepEqual(jwtClaims(`x.${payload}.sig`), { user: 'runner42', exp: 1800000000 });
  assert.deepEqual(jwtClaims('garbage'), {});
});
