import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoRecording, kmSplits, parseGarminDetails, parseStravaStreams } from './activityDetails.ts';
import { buildIcs, foldLine, icsText } from './calendarFeed.ts';
import { withLang } from './i18n.ts';
import type { Workout } from './analytics/compliance.ts';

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

test('Strava streams: cadence doubled, every stream kept', () => {
  const r = parseStravaStreams({ time: { data: [0, 1, 2] }, distance: { data: [0, 3, 6] }, heartrate: { data: [130, 131, 133] }, cadence: { data: [85, 86, 87] }, latlng: { data: [[54.6, 25.2], [54.61, 25.21], [54.62, 25.22]] } });
  assert.deepEqual(r.series.cadence, [170, 172, 174]);
  assert.deepEqual(r.series.heartRate, [130, 131, 133]);
  assert.equal(r.route?.length, 3);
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

test('calendar feed: valid iCalendar with escaped, folded text and no rest days', () => {
  assert.equal(icsText('a, b; c\nd'), 'a\\, b\\; c\\nd');
  const long = 'DESCRIPTION:' + 'ž'.repeat(80);
  for (const part of foldLine(long).split('\r\n')) assert.ok(Buffer.byteLength(part) <= 75);
  const w = (date: string, kind: Workout['kind'], title: string, distanceM?: number): Workout => ({ id: `w-${date}`, date, kind, title, distanceM, paceSPerKm: 330, notes: 'Easy, chatty pace.' });
  const ics = withLang('lt', () => buildIcs({ calendarName: 'Runn', workouts: [w('2026-12-01', 'easy', 'Lengvas bėgimas', 8000), w('2026-12-02', 'rest', 'Poilsis')], appUrl: 'https://runn.example/#/calendar', now: new Date('2026-11-28T10:00:00Z') }));
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n') && ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1, 'rest days are left out');
  assert.match(ics, /DTSTART;VALUE=DATE:20261201\r\nDTEND;VALUE=DATE:20261202/);
  assert.match(ics, /SUMMARY:🏃 Lengvas bėgimas · 8 km/);
  assert.match(ics, /UID:w-2026-12-01@runn/);
  assert.match(ics, /Easy\\, chatty pace\./);
});
