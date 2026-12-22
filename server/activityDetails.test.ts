import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoRecording, kmSplits, parseGarminDetails } from './activityDetails.ts';

test('Garmin details: every metric stream is kept, cadence doubled when single-foot, route extracted', () => {
  const desc = ['directTimestamp', 'sumDuration', 'sumDistance', 'directHeartRate', 'directPower', 'directRunCadence', 'directLatitude', 'directLongitude', 'directSomethingNew'].map((key, metricsIndex) => ({ key, metricsIndex }));
  const rows = [
    [1_700_000_000_000, 0, 0, 120, 200, 85, 54.68, 25.27, 3],
    [1_700_000_001_000, 1, 3.2, 122, null, 86, 54.6801, 25.2701, 4],
    [1_700_000_002_000, 2, 6.5, 125, 230, 88, null, null, 5],
  ].map((metrics) => ({ metrics }));
  const r = parseGarminDetails({ metricDescriptors: desc, activityDetailMetrics: rows });
  assert.deepEqual(r.time, [0, 1, 2]);
  assert.deepEqual(r.distance, [0, 3.2, 6.5]);
  assert.deepEqual(r.series.heartRate, [120, 122, 125]);
  assert.deepEqual(r.series.power, [200, null, 230]);
  assert.deepEqual(r.series.cadence, [170, 172, 176]);
  assert.deepEqual(r.series.somethingNew, [3, 4, 5], 'unknown metrics are kept too');
  assert.equal(r.route?.length, 2);
});

test('demo recording matches the activity and splits add up', () => {
  const rec = demoRecording({ id: 'demo-x', name: 'Track intervals', distanceM: 8000, durationS: 2400, avgHr: 160, maxHr: 190 });
  assert.ok(Math.abs((rec.distance.at(-1) ?? 0) - 8000) < 25);
  const hr = rec.series.heartRate.filter((v): v is number => v != null);
  assert.ok(Math.abs(hr.reduce((s, v) => s + v, 0) / hr.length - 160) < 2, 'average heart rate matches');
  assert.ok(Math.max(...hr) < 190, 'never at or above max');
  assert.ok(hr.filter((v) => v >= Math.max(...hr) - 0.5).length < hr.length * 0.05, 'no flat line at the top');
  assert.ok(rec.series.heartRate.length === rec.time.length && rec.series.power.length === rec.time.length);
  const splits = kmSplits(rec);
  assert.equal(splits.length, 8);
  assert.ok(Math.abs(splits.reduce((s, l) => s + l.durationS, 0) - (rec.time.at(-1) ?? 0)) < 3);
});
