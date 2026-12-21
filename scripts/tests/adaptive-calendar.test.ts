import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adaptiveCalendarLabel, visibleAdaptiveCalendarSessions, type AdaptiveCalendarPreview } from '../../src/lib/adaptiveCalendar.ts';

const today = '2027-01-05';
const day = (date: string, activities: {isRun: boolean}[] = [], status?: string) =>
  ({date, activities, availability: status ? {status} : null});
const days = [
  day('2027-01-04'), day(today), day('2027-01-06', [{isRun: true}]), day('2027-01-07', [], 'unavailable'),
  day('2027-01-08'), day('2027-01-09'), day('2027-01-10'),
];
const sessions = [
  {date: '2027-01-04', kind: 'easy', minutes: 24},
  {date: today, kind: 'run_walk', minutes: 11},
  {date: '2027-01-06', kind: 'easy', minutes: 25},
  {date: '2027-01-07', kind: 'long', minutes: 40},
  {date: '2027-01-08', kind: 'easy', minutes: 0},
  {date: '2027-01-09', kind: 'race_review', minutes: 0},
  {date: '2027-01-10', kind: 'rest', minutes: 0},
  {date: '2027-01-11', kind: 'easy', minutes: 25},
];
const response: AdaptiveCalendarPreview = {profile: {}, plan: {date: today, status: 'conservative', sessions}};

test('shows only this week’s future positive running suggestions on available days without a recorded run', () => {
  const result = visibleAdaptiveCalendarSessions(response, today, days);
  assert.deepEqual([...result.values()], [{date: today, kind: 'run_walk', minutes: 11}]);
  assert.equal(adaptiveCalendarLabel('run_walk', true), 'Lengvas bėgimas su ėjimu');
});

test('rejects held, unconfigured, stale, or unknown plan statuses', () => {
  const plan = response.plan!;
  for (const data of [
    undefined,
    {...response, profile: null},
    {...response, plan: {...plan, status: 'hold'}},
    {...response, plan: {...plan, status: 'unknown'}},
    {...response, plan: {...plan, date: '2027-01-04'}},
  ]) assert.equal(visibleAdaptiveCalendarSessions(data, today, days).size, 0);
});

test('rejects unsupported kinds and invalid durations, does not overwrite existing calendar items', () => {
  const workout = Object.freeze({id: 'manual-1', title: 'Saved prior workout'});
  const displayedDay = Object.freeze({...day(today), workout});
  const result = visibleAdaptiveCalendarSessions({
    profile: {},
    plan: {date: today, status: 'normal', sessions: [
      {date: today, kind: '__proto__', minutes: 20},
      {date: today, kind: 'intervals', minutes: Number.NaN},
      {date: today, kind: 'tempo', minutes: -5},
      {date: today, kind: 'easy', minutes: 25},
      {date: today, kind: 'long', minutes: 50},
    ]},
  }, today, [displayedDay]);
  assert.deepEqual([...result.values()], [], 'a saved workout takes precedence over a preview');
  assert.equal(displayedDay.workout, workout);
});
