import test from 'node:test';
import assert from 'node:assert/strict';
import { firstSentence, planFacts } from '../../src/lib/planDiff.ts';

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

test('the trainer note is cut to one sentence', () => {
  assert.equal(firstSentence('Rebuild consistency after a break. Run three days.'), 'Rebuild consistency after a break.');
  assert.equal(firstSentence('No full stop here'), 'No full stop here');
  assert.equal(firstSentence('x'.repeat(300)).length, 180);
});
