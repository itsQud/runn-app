import test from 'node:test';
import assert from 'node:assert/strict';
import { changedDays, planFacts } from '../../src/lib/planDiff.ts';

test('plan facts average runs, time, the longest run and quality sessions over the window', () => {
  const facts = planFacts([
    { date: '2026-12-28', kind: 'easy', durationS: 2400 },
    { date: '2026-12-30', kind: 'tempo', distanceM: 9000, paceSPerKm: 300 },
    { date: '2027-01-03', kind: 'long', durationS: 6000 },
    { date: '2027-01-04', kind: 'rest' },
    { date: '2027-01-06', kind: 'intervals', durationS: 3000 },
    { date: '2027-01-20', kind: 'easy', durationS: 9999 }, // outside the window
  ], '2026-12-28', '2027-01-10');
  assert.deepEqual(facts, { runsPerWeek: 2, minutesPerWeek: 118, longestMinutes: 100, qualityPerWeek: 1 });
  assert.equal(planFacts([{ date: '2026-12-28', kind: 'easy' }], '2026-12-28', '2027-01-03').minutesPerWeek, null);
  assert.deepEqual(planFacts([], '2026-12-28', '2027-01-03'), { runsPerWeek: 0, minutesPerWeek: null, longestMinutes: null, qualityPerWeek: 0 });
});

test('changed days are the ones added, removed or different; races and rest are not', () => {
  const before = [
    { date: '2026-12-22', kind: 'easy', title: 'Easy', distanceM: 3000 },
    { date: '2026-12-23', kind: 'easy', title: 'Easy', distanceM: 3000 },
    { date: '2026-12-24', kind: 'easy', title: 'Easy', distanceM: 3000 },
    { date: '2026-12-25', kind: 'long', title: 'Long', distanceM: 9000 },
    { date: '2026-12-27', kind: 'race', title: 'Race', distanceM: 10000 },
  ];
  const after = [
    { date: '2026-12-23', kind: 'easy', title: 'Easy', distanceM: 3000 },
    { date: '2026-12-24', kind: 'easy', title: 'Easy', distanceM: 7000 },
    { date: '2026-12-26', kind: 'tempo', title: 'Tempo', distanceM: 8000 },
    { date: '2026-12-27', kind: 'easy', title: 'Easy', distanceM: 4000 },
    { date: '2026-12-28', kind: 'rest', title: 'Rest' },
  ];
  assert.deepEqual(changedDays(before, after, '2026-12-23'), ['2026-12-24', '2026-12-25', '2026-12-26']);
});
