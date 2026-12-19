import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { run } from './db.ts';
import { parseOuraWellness } from './oura.ts';
import { fromOura, mergeRows } from './activities.ts';
import { demoWellness, getWellness, readiness, saveWellness, wellnessDays, wellnessSources, type WellnessDay } from './wellness.ts';

const day = '2026-12-18';

test('Oura: the long sleep of each morning, with its sleep score and readiness', () => {
  const [d, empty] = parseOuraWellness(
    [day, '2026-12-17'],
    [
      { day, type: 'late_nap', total_sleep_duration: 1800, average_hrv: 90, lowest_heart_rate: 60 },
      { day, type: 'long_sleep', total_sleep_duration: 26100, deep_sleep_duration: 5400, rem_sleep_duration: 6300, light_sleep_duration: 14400, awake_time: 1500, average_hrv: 62, lowest_heart_rate: 47 },
    ],
    [{ day, score: 84 }],
    [{ day, score: 79, temperature_deviation: -0.12 }],
  );
  assert.equal(d.sleepS, 26100, 'the nap is not the night');
  assert.equal(d.deepS, 5400);
  assert.equal(d.hrvMs, 62);
  assert.equal(d.restingHr, 47, 'lowest heart rate of the night');
  assert.equal(d.sleepScore, 84);
  assert.equal(d.readinessScore, 79);
  assert.equal(d.tempDeviation, -0.12, 'negative temperature deviations are kept');
  assert.equal(d.bodyBattery, null);
  assert.equal(empty.sleepS, null);
});

test('Oura: without a long sleep, the longest sleep period counts (naps never)', () => {
  const [d] = parseOuraWellness([day], [
    { day, type: 'sleep', total_sleep_duration: 9000 },
    { day, type: 'sleep', total_sleep_duration: 12000, average_hrv: 50 },
    { day, type: 'late_nap', total_sleep_duration: 20000 },
  ], [], []);
  assert.equal(d.sleepS, 12000);
  assert.equal(d.hrvMs, 50);
});

const garminDay = (over: Partial<WellnessDay> = {}): WellnessDay => ({
  date: day,
  sleepS: 25000,
  deepS: 4000,
  remS: 5000,
  lightS: 15000,
  awakeS: 1000,
  sleepScore: 75,
  restingHr: 50,
  hrvMs: 55,
  hrvStatus: 'BALANCED',
  hrvBaselineLow: 48,
  hrvBaselineHigh: 62,
  bodyBattery: 80,
  stressAvg: 25,
  recoveryScore: null,
  strain: null,
  ...over,
});

const runner = (name: string) => createAccount({ name, email: `${name}-${Date.now()}-${Math.random()}@example.com`, role: 'runner', password: 'password1' });
const connect = (id: string, provider: string) => run('INSERT INTO integrations (user_id, provider, data, connected_at) VALUES (?, ?, ?, ?)', id, provider, '{}', new Date().toISOString());

test('Garmin + Oura: Garmin’s night stays, Oura adds readiness and temperature', () => {
  const r = runner('oura-garmin');
  saveWellness(r.id, [garminDay()]);
  // What syncOuraWellness saves when another watch is connected: only Oura's own numbers.
  saveWellness(r.id, [{ ...garminDay(), sleepS: null, deepS: null, remS: null, lightS: null, awakeS: null, sleepScore: null, restingHr: null, hrvMs: null, hrvStatus: null, hrvBaselineLow: null, hrvBaselineHigh: null, bodyBattery: null, stressAvg: null, readinessScore: 88, tempDeviation: 0.2 }]);
  const [m] = getWellness(r.id, day, day);
  assert.equal(m.sleepS, 25000);
  assert.equal(m.hrvMs, 55);
  assert.equal(m.hrvStatus, 'BALANCED');
  assert.equal(m.bodyBattery, 80);
  assert.equal(m.readinessScore, 88);
  assert.equal(m.tempDeviation, 0.2);
});

test('readiness: a low Oura readiness and a raised temperature count', () => {
  const days = demoWellness(day, 7, false).map((d) => ({ ...d, bodyBattery: null, hrvStatus: null, hrvBaselineLow: null, hrvBaselineHigh: null }));
  days[days.length - 1] = { ...days[days.length - 1], readinessScore: 52, tempDeviation: 0.9 };
  const r = readiness(days, day);
  assert.equal(r?.level, 'poor');
  assert.equal(r?.readinessScore, 52);
  assert.ok(r?.reasons.some((x) => x.includes('Oura readiness only 52')));
  assert.ok(r?.reasons.some((x) => x.includes('0.9 °C')));
});

test('Oura mornings are used only while Oura is connected', () => {
  const r = runner('oura-only');
  const [night] = parseOuraWellness([day], [{ day, type: 'long_sleep', total_sleep_duration: 27000 }], [], []);
  saveWellness(r.id, [night]);
  assert.deepEqual(wellnessDays(r, day), [], 'not connected: nothing used');
  connect(r.id, 'oura');
  assert.deepEqual(wellnessSources(r.id), ['Oura']);
  const got = wellnessDays(r, day);
  assert.equal(got.length, 1);
  assert.equal(got[0].sleepS, 27000);
});

test('Oura workouts become activities; Garmin’s copy of the same run wins', () => {
  const o = fromOura({ id: 'abc', activity: 'running', start_datetime: '2026-12-18T07:00:30+02:00', end_datetime: '2026-12-18T07:45:30+02:00', distance: 8010, calories: 600 });
  assert.equal(o.id, 'oura-abc');
  assert.equal(o.start_local, '2026-12-18T07:00:30');
  assert.equal(o.duration_s, 2700);
  assert.equal(o.type, 'Running');
  const garmin = { ...o, id: 'garmin-1', source: 'garmin' as const, name: 'Morning run', start_local: '2026-12-18T07:01:00', distance_m: 8000, avg_hr: 150, calories: null };
  const [merged, ...rest] = mergeRows([o, garmin]);
  assert.equal(rest.length, 0);
  assert.equal(merged.id, 'garmin-1');
  assert.deepEqual(merged.sources, ['garmin', 'oura']);
  assert.equal(merged.calories, 600, 'gaps filled from Oura');
});
