import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Activity } from '../activities.ts';
import { addDays } from './dates.ts';
import { currentForm, raceForm, strongRuns, vdotFromRace } from './fitness.ts';
import { runHistory } from './history.ts';

const today = '2026-12-22'; // a Tuesday
const run = (date: string, km: number, minPerKm = 5.5): Activity => ({ id: `${date}-${km}`, date, isRun: true, distanceM: km * 1000, durationS: km * minPerKm * 60 }) as Activity;
/** Three runs a week: the total and its longest run, weeks ago. */
const week = (ago: number, total: number, longest: number) => {
  const monday = addDays('2026-12-21', -7 * ago);
  return [run(addDays(monday, 1), (total - longest) / 2), run(addDays(monday, 3), (total - longest) / 2), run(addDays(monday, 6), longest)];
};
const marathon = { date: '2026-11-07', distanceM: 42195, seconds: 11505 };

test('the proven week is the average of the four biggest, and one long race does not make a proven long run', () => {
  const acts = [...week(12, 64, 24), ...week(11, 65, 26), ...week(10, 68, 32), ...week(9, 78, 32), ...week(7, 60, 42.2), ...week(1, 35, 14)];
  const h = runHistory(acts, today);
  assert.equal(h.weeks.length, 52);
  assert.equal(Math.round(h.provenWeekKm), 69);
  assert.equal(h.provenLongKm, 32);
  assert.equal(runHistory(week(1, 40, 20), today).provenWeekKm, 0, 'one week proves nothing');
  assert.equal(runHistory([...week(55, 80, 30), ...week(56, 80, 30), ...week(57, 80, 30), ...week(58, 80, 30)], today).provenWeekKm, 0, 'older than 12 months');
  assert.equal(runHistory([30, 31, 32, 33].flatMap((i) => week(i, 80, 30)), today).provenWeekKm, 80, 'eight months ago still counts');
});

test('a race result counts for 12 months and fades, faster when the runner runs less', () => {
  const full = vdotFromRace(marathon.distanceM, marathon.seconds);
  const training = Array.from({ length: 20 }, (_, i) => week(i + 1, 60, 20)).flat();
  const stopped = Array.from({ length: 12 }, (_, i) => week(i + 7, 60, 20)).flat();
  assert.equal(raceForm([marathon], training, '2026-11-15'), full, 'the first two weeks in full');
  const keeps = raceForm([marathon], training, today)!;
  const less = raceForm([marathon], stopped, today)!;
  assert.ok(less < keeps && keeps < full && less > full * 0.94, `${full} ${keeps} ${less}`);
  assert.equal(raceForm([marathon], training, '2027-12-01'), null);
  assert.equal(raceForm([marathon], training, '2026-11-01'), null, 'not before it was run');
});

test('the better of training and race decides the form', () => {
  const slow = [1, 2, 3].flatMap((i) => week(i, 30, 12));
  assert.equal(currentForm(slow, [marathon], today)!.method, 'race');
  assert.equal(currentForm(slow, [], today)!.method, 'pace');
  assert.equal(currentForm(slow, [{ ...marathon, seconds: 6 * 3600 }], today)!.method, 'pace');
});

test('a strong run that was never entered as a race still counts toward form', () => {
  const half = { ...run('2026-09-13', 21.3, 4.87), avgHr: 154, maxHr: 176 };
  const other = { ...run('2026-09-03', 16, 5.9), avgHr: 144, maxHr: 175 };
  const form = currentForm([half, other], [], today)!;
  assert.equal(form.method, 'best_run');
  const full = vdotFromRace(half.distanceM!, half.durationS!);
  assert.ok(form.vdot < full && form.vdot > full * 0.85, `${full} ${form.vdot}`);
  const ride = { ...run('2026-10-01', 20, 2.6), avgHr: 115, maxHr: 140 };
  assert.deepEqual(strongRuns([half, other, ride], today).map((r) => r.date), ['2026-09-13', '2026-09-03'], 'a ride saved as a run does not');
  assert.deepEqual(strongRuns([run('2026-09-13', 21, 4.9)], today), [], 'no heart rate, no guess');
});
