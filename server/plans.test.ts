import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { get, run } from './db.ts';
import type { User } from './auth.ts';
import {
  approvePlan,
  catalog,
  choosePlan,
  cleanStyle,
  createPlan,
  defaultStyle,
  planFitsGoal,
  ratePlan,
  rejectPlan,
  runnerPlan,
  setPlanHidden,
  styleProblem,
  submitPlan,
  updatePlan,
  type PlanStyle,
} from './plans.ts';
import { handleMissedSessions, moveTarget, sessionType } from './missedSessions.ts';
import { buildCoachContext } from './aiCoach.ts';
import { levelForPlan } from './runnerLevel.ts';
import { cleanTestRunner, previewContext } from './planPreview.ts';
import type { Workout } from './analytics/compliance.ts';

let n = 0;
const account = (role: 'runner' | 'trainer' = 'runner') =>
  createAccount({ name: `P${++n}`, email: `plans-${Date.now()}-${n}@example.com`, role, password: 'password1' }) as User;

const sprintStyle = (): PlanStyle => ({
  ...defaultStyle(),
  name: 'Short & sharp',
  pitch: '15-20 minute sprint sessions',
  mix: { easy: 20, long: 0, tempo: 0, intervals: 20, sprints: 50, hills: 0, strides: 10 },
  lengths: { ...defaultStyle().lengths, sprints: [15, 20], long: [30, 40] },
  intensity: 5,
});

const longEasy = (): PlanStyle => ({
  ...defaultStyle(),
  name: 'Long & easy',
  pitch: 'Mostly easy, one long run',
  mix: { easy: 55, long: 30, tempo: 15, intervals: 0, sprints: 0, hills: 0, strides: 0 },
  lengths: { ...defaultStyle().lengths, long: [70, 150] },
});

test('cleanStyle keeps valid values and clamps the rest', () => {
  const s = cleanStyle({ name: '  Mixed  ', intensity: 9, mix: { easy: 150 }, rules: { easy: { priority: 'key', ifMissed: 'nope' } }, lengths: { long: [120, 60] }, signature: ['3 km WU + 6x800m @ Z4 / 60s + 3 km CD'] });
  assert.equal(s.name, 'Mixed');
  assert.equal(s.intensity, 5);
  assert.equal(s.mix.easy, 100);
  assert.deepEqual(s.rules.easy, { priority: 'key', ifMissed: 'skip' });
  assert.deepEqual(s.lengths.long, [60, 120], 'min and max swap into order');
  assert.equal(s.signature.length, 1);
});

test('a plan needs a name, a pitch and a mix of 100% before review', () => {
  assert.match(styleProblem({ ...defaultStyle(), name: 'ab' })!, /name/);
  assert.match(styleProblem({ ...defaultStyle(), name: 'Plan', pitch: '' })!, /pitch/);
  assert.match(styleProblem({ ...defaultStyle(), name: 'Plan', pitch: 'x', mix: { ...defaultStyle().mix, easy: 10 } })!, /100%/);
  assert.equal(styleProblem(sprintStyle()), null);
});

test('goal fit comes from the sliders: sprints don’t fit a marathon, long & easy does', () => {
  assert.equal(planFitsGoal(sprintStyle(), 42195), false);
  assert.equal(planFitsGoal(sprintStyle(), 21097), false);
  assert.equal(planFitsGoal(sprintStyle(), 5000), true);
  assert.equal(planFitsGoal(sprintStyle(), null), true, 'no goal always fits');
  assert.equal(planFitsGoal(longEasy(), 42195), true);
});

test('draft → pending → approved; edits stay off the catalog until approved again', () => {
  const author = account('trainer');
  const admin = account();
  run('UPDATE users SET is_admin = 1 WHERE id = ?', admin.id);
  const runner = account();

  const p = createPlan(author, sprintStyle());
  assert.equal(p.status, 'draft');
  assert.equal(catalog(runner, null).some((c) => c.id === p.id), false, 'drafts are not in the catalog');

  assert.equal(submitPlan(author, p.id).status, 'pending');
  assert.equal(rejectPlan(p.id, 'Too hard').reviewNote, 'Too hard');
  submitPlan(author, p.id);
  const approved = approvePlan(p.id);
  assert.equal(approved.status, 'approved');
  assert.equal(catalog(runner, null).find((c) => c.id === p.id)?.style.name, 'Short & sharp');

  // Editing an approved plan makes a new version; the approved copy stays live.
  const edited = updatePlan(author, p.id, { ...sprintStyle(), name: 'Short & sharper' });
  assert.equal(edited.status, 'draft');
  assert.equal(edited.version, 2);
  assert.equal(catalog(runner, null).find((c) => c.id === p.id)?.style.name, 'Short & sharp');
  submitPlan(author, p.id);
  approvePlan(p.id);
  assert.equal(catalog(runner, null).find((c) => c.id === p.id)?.style.name, 'Short & sharper');

  // Someone else can't edit it; an admin can.
  assert.throws(() => updatePlan(account('trainer'), p.id, sprintStyle()), /own plans/);
  assert.doesNotThrow(() => updatePlan({ ...admin, is_admin: 1 }, p.id, { ...sprintStyle(), name: 'Admin edit' }));

  setPlanHidden(p.id, true);
  assert.equal(catalog(runner, null).some((c) => c.id === p.id), false, 'hidden plans leave the catalog');
});

test('runners pick an approved plan; the catalog marks plans that don’t fit their goal', () => {
  const author = account('trainer');
  const runner = account();
  const p = createPlan(author, sprintStyle());
  assert.throws(() => choosePlan(runner, p.id), /not in the catalog/);
  submitPlan(author, p.id);
  approvePlan(p.id);
  choosePlan(runner, p.id);
  assert.equal(runnerPlan(runner.id)?.id, p.id);
  assert.equal(catalog(runner, 42195).find((c) => c.id === p.id)?.fitsGoal, false);
  choosePlan(runner, null);
  assert.equal(runnerPlan(runner.id), null);
});

test('ratings: only after 2 weeks on the plan, one per runner, split by level once there are enough', () => {
  const author = account('trainer');
  const p = createPlan(author, longEasy());
  submitPlan(author, p.id);
  approvePlan(p.id);
  const runner = account();
  choosePlan(runner, p.id);
  assert.throws(() => ratePlan(runner, p.id, 5, 'beginner'), /after 2 weeks/);
  run('UPDATE users SET plan_since = ? WHERE id = ?', '2020-01-01T00:00:00Z', runner.id);
  assert.throws(() => ratePlan(runner, p.id, 9, 'beginner'), /1 to 5/);
  ratePlan(runner, p.id, 4, 'beginner');
  const summary = ratePlan(runner, p.id, 5, 'beginner');
  assert.equal(summary.count, 1, 'rating again replaces the old one');
  assert.equal(summary.average, 5);
  assert.deepEqual(summary.byLevel, [], 'a level needs 5 ratings before its own average shows');
  for (let i = 0; i < 4; i++) {
    const r = account();
    choosePlan(r, p.id);
    run('UPDATE users SET plan_since = ? WHERE id = ?', '2020-01-01T00:00:00Z', r.id);
    ratePlan(r, p.id, 3, 'beginner');
  }
  const after = ratePlan(runner, p.id, 5, 'beginner');
  assert.equal(after.byLevel[0].level, 'beginner');
  assert.equal(after.byLevel[0].count, 5);
});

test('the plan writer gets the style, and the level only scales the amount', () => {
  const author = account('trainer');
  const runner = account();
  const p = createPlan(author, sprintStyle());
  submitPlan(author, p.id);
  approvePlan(p.id);
  const without = buildCoachContext(runner, { engine: 'ai', weeks: 2, daysPerWeek: 3, longRunDay: null, quality: 'mixed', notes: '' }, '2026-12-01');
  // No catalog plan: the trainer writes from Runn's own balanced plan.
  assert.equal(without.context.trainingPlan.name, 'Balanced (default)');
  assert.ok(without.context.trainingPlan.signatureWorkouts.some((w) => /800 m/.test(w)));
  assert.match(String(without.context.runnerLevel.guidance), /run-walk/);

  choosePlan(runner, p.id);
  const ctx = buildCoachContext(runner, { engine: 'ai', weeks: 2, daysPerWeek: 3, longRunDay: null, quality: 'mixed', notes: '' }, '2026-12-01');
  assert.equal(ctx.context.trainingPlan?.name, 'Short & sharp');
  assert.ok(ctx.context.trainingPlan?.sessionMix.some((m) => m.type === 'short sprints' && m.sharePct === 50 && m.priority === 'key'));
  const level = levelForPlan(runner.id, { withPlan: true });
  assert.doesNotMatch(level.guidance, /run-walk/, 'no walk breaks forced by the level');
  assert.equal('qualitySessions' in level.limits, false, 'quality sessions come from the plan, not the level');
});

test('the preview builds 4 weeks for a test runner, with unavailable days blocked', () => {
  const tr = cleanTestRunner({ level: 'beginner', goal: 'half', weeksToRace: 8, days: [1, 3, 6] });
  const { context, from, to, availability } = previewContext(longEasy(), tr, '2026-12-16');
  assert.equal(from, '2026-12-21');
  assert.equal(to, '2027-01-17');
  assert.equal(availability.length, 28 - 12);
  assert.equal(context.trainingPlan.name, 'Long & easy');
  assert.equal(context.runnerLevel.level, 'beginner');
  assert.throws(() => cleanTestRunner({ days: [1] }), /2 available days/);
});

const w = (date: string, kind: Workout['kind'], title: string): Workout => ({ id: date, date, kind, title });

test('session types are read from the calendar workout', () => {
  assert.equal(sessionType(w('2026-12-01', 'intervals', 'Sprints 10 × 100 m')), 'sprints');
  assert.equal(sessionType(w('2026-12-01', 'intervals', 'Hills 8 × 60 s')), 'hills');
  assert.equal(sessionType(w('2026-12-01', 'easy', 'Easy run with strides')), 'strides');
  assert.equal(sessionType(w('2026-12-01', 'long', 'Long run')), 'long');
  assert.equal(sessionType(w('2026-12-01', 'race', 'Race')), null);
});

test('a missed key session moves to the next free day, never next to another hard day', () => {
  const style = longEasy();
  // Mon 2026-12-14 intervals missed; Tue tempo; Wed free (next to Tue tempo); Thu free; Sat long.
  const plan = [w('2026-12-14', 'intervals', 'Intervals'), w('2026-12-15', 'tempo', 'Tempo'), w('2026-12-19', 'long', 'Long run')];
  assert.equal(moveTarget(plan[0], style, plan, new Set(), '2026-12-15'), '2026-12-17', 'Wed sits next to Tue tempo');
  assert.equal(moveTarget(plan[0], { ...style, allowHardBackToBack: true }, plan, new Set(), '2026-12-15'), '2026-12-16');
  assert.equal(moveTarget(plan[0], style, plan, new Set(['2026-12-17']), '2026-12-15'), null, 'Fri is next to the Sat long run');
});

test('missed sessions follow the plan’s rules, once each', () => {
  const author = account('trainer');
  const p = createPlan(author, { ...longEasy(), rules: { ...defaultStyle().rules, easy: { priority: 'optional', ifMissed: 'skip' }, long: { priority: 'key', ifMissed: 'move' } } });
  submitPlan(author, p.id);
  approvePlan(p.id);
  const runner = account();
  choosePlan(runner, p.id);
  const add = (date: string, kind: string, title: string) =>
    run("INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, updated_at) VALUES (?, ?, ?, ?, ?, 8000, ?)", `${runner.id}-${date}`, runner.id, date, kind, title, new Date().toISOString());
  add('2026-12-14', 'easy', 'Easy run'); // Mon, missed → skip
  add('2026-12-15', 'long', 'Long run'); // Tue, missed → move
  const out = handleMissedSessions(runner.id, '2026-12-16');
  assert.deepEqual(out, [
    { date: '2026-12-14', action: 'skipped' },
    { date: '2026-12-15', action: 'moved', movedTo: '2026-12-16' },
  ]);
  const moved = get<{ kind: string; notes: string }>('SELECT kind, notes FROM workouts WHERE runner_id = ? AND date = ?', runner.id, '2026-12-16');
  assert.equal(moved?.kind, 'long');
  assert.match(moved!.notes, /Moved from/);
  assert.ok(get('SELECT 1 FROM workouts WHERE runner_id = ? AND date = ?', runner.id, '2026-12-15'), 'the missed day stays as missed');
  assert.deepEqual(handleMissedSessions(runner.id, '2026-12-16'), [], 'handled once');
});

test('runners cannot create or edit plans; trainers can', () => {
  const runner = account();
  assert.throws(() => createPlan(runner, sprintStyle()), /Only trainers can create plans/);
  const trainer = account('trainer');
  const p = createPlan(trainer, sprintStyle());
  assert.throws(() => updatePlan(runner, p.id, sprintStyle()), /Only trainers can create plans/);
  assert.throws(() => submitPlan(runner, p.id), /Only trainers can create plans/);
});
