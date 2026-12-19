import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizePlan, planWindow, type AiPlanRaw } from './aiCoach.ts';

const base: AiPlanRaw = {
  assessment: 'You ran about 30 km a week.',
  message: 'Build steadily.',
  weeks: [{ weekStart: '2026-12-07', focus: 'Base', targetKm: 32.04 }],
  workouts: [],
};
const w = (date: string, kind: AiPlanRaw['workouts'][number]['kind'], distanceKm: number | null = 8, paceSPerKm: number | null = 330) => ({
  date,
  kind,
  title: `${kind} run`,
  distanceKm,
  paceSPerKm,
  notes: 'Steady.',
});

test('plan window stops at the race', () => {
  assert.deepEqual(planWindow('2026-12-01', 4), { from: '2026-12-02', to: '2027-01-03' }); // ends on a Sunday
  assert.deepEqual(planWindow('2026-11-29', 2), { from: '2026-11-30', to: '2026-12-13' });
  assert.deepEqual(planWindow('2026-12-01', 4, '2026-12-20'), { from: '2026-12-02', to: '2026-12-20' });
});

test('drops dates outside the window, duplicates and can\'t-train days', () => {
  const plan = normalizePlan(
    { ...base, workouts: [w('2026-12-01', 'easy'), w('2026-12-03', 'easy'), w('2026-12-03', 'long'), w('2026-12-04', 'tempo'), w('2027-01-30', 'easy')] },
    { from: '2026-12-02', to: '2026-12-29', availability: [{ date: '2026-12-04', status: 'unavailable' }] },
  );
  assert.deepEqual(
    plan.workouts.map((x) => [x.date, x.kind]),
    [['2026-12-03', 'easy']],
  );
  assert.equal(plan.adjustments.length, 1);
});

test('low-intensity days become short recovery runs', () => {
  const plan = normalizePlan(
    { ...base, workouts: [w('2026-12-05', 'intervals', 12, 240), w('2026-12-06', 'easy', 5)] },
    { from: '2026-12-02', to: '2026-12-29', availability: [{ date: '2026-12-05', status: 'low' }, { date: '2026-12-06', status: 'low' }] },
  );
  assert.equal(plan.workouts[0].kind, 'recovery');
  assert.equal(plan.workouts[0].distanceM, 6000);
  assert.equal(plan.workouts[0].paceSPerKm, undefined);
  assert.equal(plan.workouts[1].kind, 'easy'); // already easy: left alone
});

test('race only on race day, distances and paces clamped', () => {
  const plan = normalizePlan(
    { ...base, workouts: [w('2026-12-10', 'race', 80, 30), w('2026-12-20', 'race', 21.1, 290)] },
    { from: '2026-12-02', to: '2026-12-20', availability: [], raceDate: '2026-12-20' },
  );
  assert.equal(plan.workouts[0].kind, 'tempo');
  assert.equal(plan.workouts[0].distanceM, 45000);
  assert.equal(plan.workouts[0].paceSPerKm, undefined);
  assert.equal(plan.workouts[1].kind, 'race');
  assert.equal(plan.weeks[0].targetKm, 32);
});

test('an empty plan is an error', () => {
  assert.throws(() => normalizePlan(base, { from: '2026-12-02', to: '2026-12-29', availability: [] }));
});

test('long runs respect all selected weekdays, unavailable days and a fixed goal race', () => {
  const plan=normalizePlan({...base,workouts:[
    w('2026-12-03','long'), w('2026-12-04','easy'),
    w('2026-12-05','long'), w('2026-12-06','long'),
    w('2026-12-12','long'), w('2026-12-13','long'),
    w('2026-12-16','race'),
  ]},{from:'2026-12-02',to:'2026-12-16',availability:[{date:'2026-12-05',status:'unavailable'}],raceDate:'2026-12-16',allowedLongRunDays:[5,6]});
  assert.deepEqual(plan.workouts.filter(x=>x.kind==='long').map(x=>x.date),['2026-12-06','2026-12-12']);
  assert.equal(plan.adjustments.length,3,'selected weekdays must not create two long runs in one week');
  assert(plan.workouts.some(x=>x.kind==='race'&&x.date==='2026-12-16'));
});
