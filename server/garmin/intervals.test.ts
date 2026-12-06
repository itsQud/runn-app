import assert from 'node:assert/strict';
import { test } from 'node:test';
import { garminSteps, parseStructure } from './intervals.ts';
import { toGarminWorkout } from './workouts.ts';

test('Lithuanian interval notes become warm-up, 4 × (1 km + 2 min), cool-down', () => {
  const blocks = parseStructure({ kind: 'intervals', distanceM: 9000, paceSPerKm: 252, notes: 'Apšilimas 2 km · 4 × 1 km 4:12/km tempu su 2 min. lėtu bėgimu · atvėsimas.' })!;
  assert.deepEqual(blocks[0], { type: 'warmup', distanceM: 2000 });
  assert.deepEqual(blocks[1], { repeat: 4, steps: [{ type: 'interval', distanceM: 1000, paceSPerKm: 252 }, { type: 'recovery', durationS: 120 }] });
  // 9 km − 2 km − 4 km − 4 × 2 min (~1.2 km at a jog) ≈ 1.8 km left for the cool-down
  assert.equal(blocks[2].type === 'cooldown' && 'distanceM' in blocks[2] ? blocks[2].distanceM : null, 1800);
});

test('English notes, tempo block and a trainer’s own wording', () => {
  const en = parseStructure({ kind: 'intervals', distanceM: 10000, notes: 'Warm up 2 km · 5 × 1 km at 4:12/km with 2 min jog · cool down.' })!;
  assert.equal((en[1] as { repeat: number }).repeat, 5);
  const tempo = parseStructure({ kind: 'tempo', distanceM: 8000, notes: 'Apšilimas 2 km · 4 km 4:34/km tempu · atvėsimas.' })!;
  assert.deepEqual(tempo[1], { type: 'interval', distanceM: 4000, paceSPerKm: 274 });
  assert.deepEqual(tempo[2], { type: 'cooldown', distanceM: 2000 });
  const own = parseStructure({ kind: 'intervals', notes: '6 x 400 m @ 3:50/km, 90 s recovery' })!;
  assert.deepEqual(own[0], { repeat: 6, steps: [{ type: 'interval', distanceM: 400, paceSPerKm: 230 }, { type: 'recovery', durationS: 90 }] });
  assert.equal(parseStructure({ kind: 'easy', notes: '5 × 1 km' }), null, 'only quality sessions');
  assert.equal(parseStructure({ kind: 'intervals', notes: 'Hills, feel your way.' }), null, 'no structure: single step');
});

test('Garmin JSON: repeat group with nested steps, each step its own lap', () => {
  const g = toGarminWorkout({ date: '2026-12-10', kind: 'intervals', title: 'Intervalai', distanceM: 9000, paceSPerKm: 252, notes: 'Apšilimas 2 km · 4 × 1 km 4:12/km tempu su 2 min. lėtu bėgimu · atvėsimas.' });
  const steps = g.workoutSegments[0].workoutSteps as Record<string, unknown>[];
  assert.deepEqual(steps.map((s) => s.type), ['ExecutableStepDTO', 'RepeatGroupDTO', 'ExecutableStepDTO']);
  const rep = steps[1] as { numberOfIterations: number; stepType: { stepTypeKey: string }; workoutSteps: { stepOrder: number; stepType: { stepTypeKey: string }; endConditionValue: number; targetType: { workoutTargetTypeKey: string } }[] };
  assert.equal(rep.numberOfIterations, 4);
  assert.equal(rep.stepType.stepTypeKey, 'repeat');
  assert.deepEqual(rep.workoutSteps.map((s) => s.stepType.stepTypeKey), ['interval', 'recovery']);
  assert.deepEqual(rep.workoutSteps.map((s) => s.stepOrder), [3, 4]);
  assert.equal(rep.workoutSteps[0].targetType.workoutTargetTypeKey, 'pace.zone');
  assert.equal(rep.workoutSteps[1].endConditionValue, 120);
  assert.equal((steps[2] as { stepOrder: number }).stepOrder, 5);
  assert.equal(garminSteps([{ type: 'cooldown' }])[0].endCondition.conditionTypeKey, 'lap.button');
});
