import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { randomUUID, type User } from './auth.ts';
import { all, get, run } from './db.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { approvePlan, createPlan, defaultStyle, submitPlan } from './plans.ts';
import { buildCoachContext, joinKept, newestRunAt, shortUpdateEnd } from './aiCoach.ts';
import {
  answerRequest,
  applySwitch,
  cancelRequest,
  cancelRequestsForRunner,
  cleanEditedWorkouts,
  createRequest,
  ENFORCE_AFTER_DAYS,
  enforceRequest,
  planStatus,
  remindOpenRequests,
  startDateFor,
  trainerRequests,
  undoSwitch,
  getPreview,
  previewSwitch,
  PLANS_PER_DAY,
} from './planSwitch.ts';

// The approval flow is off by default; these tests cover it switched on, unless they say otherwise.
process.env.RUNN_PLAN_APPROVAL = '1';

let n = 0;
const account = (role: 'runner' | 'trainer' = 'runner') =>
  createAccount({ name: `S${++n} Runner`, email: `switch-${Date.now()}-${n}@example.com`, role, password: 'password1' }) as User;
const reload = (u: User) => get<User>('SELECT * FROM users WHERE id = ?', u.id)!;

function livePlan(author: User, name = 'Long & easy') {
  const p = createPlan(author, {
    ...defaultStyle(),
    name,
    pitch: 'Mostly easy, one long run',
    mix: { easy: 55, long: 30, tempo: 15, intervals: 0, sprints: 0, hills: 0, strides: 0 },
  });
  submitPlan(author, p.id);
  return approvePlan(p.id);
}

/** A draft like the Runn trainer writes it: three sessions from `from`. */
function draft(runner: User, planId: string | null, from = addDays(todayLocal(), 1)) {
  const id = randomUUID();
  const to = addDays(from, 13);
  const workouts = [
    { date: from, kind: 'easy', title: 'Easy run', distanceM: 6000 },
    { date: addDays(from, 2), kind: 'tempo', title: 'Tempo', distanceM: 8000 },
    { date: addDays(from, 6), kind: 'long', title: 'Long run', distanceM: 16000 },
  ];
  run(
    `INSERT INTO ai_plans (id, runner_id, status, from_date, to_date, request, result, model, created_at) VALUES (?, ?, 'draft', ?, ?, ?, ?, 'test', ?)`,
    id,
    runner.id,
    from,
    to,
    JSON.stringify({ engine: 'ai', quality: 'mixed', weeks: 2, daysPerWeek: 3, longRunDay: 6, notes: '', planId, planVersion: planId ? 1 : null }),
    JSON.stringify({ assessment: 'a', message: 'm', weeks: [], workouts, adjustments: [] }),
    new Date().toISOString(),
  );
  return id;
}

const plannedDates = (runner: User) => all<{ date: string; title: string }>('SELECT date, title FROM workouts WHERE runner_id = ? ORDER BY date', runner.id);

test('start dates: tomorrow, or the next Monday', () => {
  assert.equal(startDateFor('tomorrow', '2026-12-19'), '2026-12-20');
  assert.equal(startDateFor('monday', '2026-12-19'), '2026-12-21'); // a Saturday
  assert.equal(startDateFor('monday', '2026-12-21'), '2026-12-28'); // a Monday: the one after
});

test('the plan writer uses the plan being tried on and its start date', () => {
  const author = account('trainer');
  const plan = livePlan(author);
  const runner = account();
  const start = startDateFor('monday');
  const before = get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', runner.id)?.plan_id;
  const { context, window } = buildCoachContext(runner, { engine: 'ai', quality: 'mixed', weeks: 4, daysPerWeek: 4, longRunDay: 6, notes: '', usePlanId: plan.id, startDate: start });
  assert.equal(window.from, start);
  assert.ok(JSON.stringify(context).includes('Long & easy'), 'the tried-on plan is in the prompt');
  assert.equal(get<{ plan_id: string | null }>('SELECT plan_id FROM users WHERE id = ?', runner.id)?.plan_id, before, 'trying it on changes nothing');
});

test('a runner without a trainer switches straight away; the old sessions in the window are replaced', () => {
  const author = account('trainer');
  const plan = livePlan(author);
  const runner = account();
  const from = addDays(todayLocal(), 1);
  run(`INSERT INTO workouts (id, runner_id, date, kind, title, updated_at) VALUES (?, ?, ?, 'intervals', 'Old intervals', ?)`, randomUUID(), runner.id, addDays(from, 3), new Date().toISOString());
  run(`INSERT INTO workouts (id, runner_id, date, kind, title, updated_at) VALUES (?, ?, ?, 'easy', 'Yesterday', ?)`, randomUUID(), runner.id, addDays(todayLocal(), -1), new Date().toISOString());

  const r = applySwitch(runner, runner.id, draft(runner, plan.id, from));
  assert.equal(r.applied, 3);
  const titles = plannedDates(runner).map((w) => w.title);
  assert.ok(titles.includes('Yesterday'), 'the past is never touched');
  assert.ok(!titles.includes('Old intervals'), 'old sessions in the window are gone');
  const status = planStatus(runner, runner.id);
  assert.equal(status.plan.id, plan.id);
  assert.equal(status.plan.name, 'Long & easy');
  assert.equal(status.block?.week, 1);
  assert.equal(status.block?.weeks, 2);
  assert.equal(status.block?.appliedVia, 'runner');
});

test('a runner with a trainer must ask; the trainer approves and the plan goes in', () => {
  const coach = account('trainer');
  const plan = livePlan(coach, 'Sprints');
  const runner = account();
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, runner.id);
  const me = reload(runner);
  const d = draft(me, plan.id);
  assert.throws(() => applySwitch(me, me.id, d), /trainer/i);

  const req = createRequest(me, d, 'More speed before spring');
  assert.equal(req.status, 'pending');
  assert.equal(req.canEnforce, false);
  assert.deepEqual(trainerRequests(coach).map((r) => r.id), [req.id]);
  assert.equal(planStatus(me, me.id).pending?.id, req.id);
  assert.equal(planStatus(coach, me.id).pending?.note, 'More speed before spring', 'the trainer sees the note');

  const other = account('trainer');
  assert.throws(() => answerRequest(other, req.id, { approve: true }), /access/);

  const r = answerRequest(coach, req.id, { approve: true });
  assert.equal(r.request.status, 'approved');
  assert.equal(plannedDates(me).length, 3);
  assert.equal(planStatus(me, me.id).plan.id, plan.id);
  assert.equal(planStatus(me, me.id).lastAnswer?.status, 'approved');
  assert.equal(trainerRequests(coach).length, 0);
  assert.throws(() => answerRequest(coach, req.id, { approve: true }), /already answered/);
});

test('approve with edits keeps only the trainer’s days', () => {
  const coach = account('trainer');
  const runner = account();
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, runner.id);
  const me = reload(runner);
  const from = addDays(todayLocal(), 1);
  const req = createRequest(me, draft(me, null, from), '');
  const r = answerRequest(coach, req.id, { approve: true, workouts: [{ date: from, kind: 'easy', title: 'Short easy', distanceM: 4000 }, { date: addDays(from, 40), kind: 'easy', title: 'Outside the block' }] });
  assert.equal(r.request.status, 'edited');
  assert.deepEqual(plannedDates(me).map((w) => w.title), ['Short easy']);
});

test('decline needs a reason and leaves the calendar alone', () => {
  const coach = account('trainer');
  const runner = account();
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, runner.id);
  const me = reload(runner);
  const d = draft(me, null);
  const req = createRequest(me, d, '');
  assert.throws(() => answerRequest(coach, req.id, { approve: false, reason: '  ' }), /why/);
  const r = answerRequest(coach, req.id, { approve: false, reason: 'Six weeks to the marathon: no changes now.' });
  assert.equal(r.request.status, 'declined');
  assert.equal(plannedDates(me).length, 0);
  assert.equal(get<{ status: string }>('SELECT status FROM ai_plans WHERE id = ?', d)?.status, 'discarded');
  assert.equal(planStatus(me, me.id).lastAnswer?.declineReason, 'Six weeks to the marathon: no changes now.');
  assert.throws(() => enforceRequest(me, req.id), /already answered/, 'no enforce after a decline');
});

test('switch anyway only after 7 days without an answer', () => {
  const coach = account('trainer');
  const runner = account();
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, runner.id);
  const me = reload(runner);
  const req = createRequest(me, draft(me, null), '');
  assert.throws(() => enforceRequest(me, req.id), /7 days/);
  const later = Date.now() + ENFORCE_AFTER_DAYS * 86400_000 + 1000;
  const r = enforceRequest(me, req.id, later);
  assert.equal(r.request.status, 'enforced');
  assert.equal(plannedDates(me).length, 3);
  assert.equal(planStatus(me, me.id).block?.appliedVia, 'enforced');
});

test('one pending request per runner; cancelling and leaving the trainer close it', () => {
  const coach = account('trainer');
  const runner = account();
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, runner.id);
  const me = reload(runner);
  const first = createRequest(me, draft(me, null), '');
  const second = createRequest(me, draft(me, null), '');
  assert.equal(get<{ status: string }>('SELECT status FROM plan_requests WHERE id = ?', first.id)?.status, 'cancelled');
  assert.equal(trainerRequests(coach).length, 1);
  assert.equal(cancelRequest(me, second.id).status, 'cancelled');
  const third = createRequest(me, draft(me, null), '');
  cancelRequestsForRunner(me.id);
  assert.equal(get<{ status: string }>('SELECT status FROM plan_requests WHERE id = ?', third.id)?.status, 'cancelled');
});

test('a trainer applies a plan to their runner without asking', () => {
  const coach = account('trainer');
  const plan = livePlan(coach, 'Hills');
  const runner = account();
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, runner.id);
  const me = reload(runner);
  applySwitch(coach, me.id, draft(me, plan.id));
  const s = planStatus(me, me.id);
  assert.equal(s.plan.id, plan.id);
  assert.equal(s.block?.appliedVia, 'trainer');
  const stranger = account('trainer');
  assert.throws(() => applySwitch(stranger, me.id, draft(me, plan.id)), /access/);
});

test('reminders go out once, 48 hours after a request', async () => {
  const coach = account('trainer');
  const runner = account();
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, runner.id);
  const me = reload(runner);
  const req = createRequest(me, draft(me, null), '');
  const pendingBefore = () => all<{ id: string }>(`SELECT id FROM plan_requests WHERE status = 'pending' AND reminded_at IS NULL`).map((r) => r.id);
  await remindOpenRequests(Date.now());
  assert.ok(pendingBefore().includes(req.id), 'not yet');
  await remindOpenRequests(Date.now() + 49 * 3600_000);
  assert.ok(!pendingBefore().includes(req.id), 'reminded');
});

test('edited workouts: only days inside the block, one per day, sane numbers', () => {
  const w = cleanEditedWorkouts(
    [
      { date: '2027-01-04', kind: 'tempo', title: ' Tempo ', distanceM: 99999, paceSPerKm: 10 },
      { date: '2027-01-04', kind: 'easy', title: 'Duplicate' },
      { date: '2027-02-01', kind: 'easy', title: 'Outside' },
      { date: 'nope' },
      { date: '2027-01-05', kind: 'weird', title: '' },
    ],
    '2027-01-04',
    '2027-01-17',
  );
  assert.equal(w.length, 2);
  assert.equal(w[0].title, 'Tempo');
  assert.equal(w[0].distanceM, 45000);
  assert.equal(w[0].paceSPerKm, undefined);
  assert.equal(w[1].kind, 'easy');
  assert.throws(() => cleanEditedWorkouts('x', '2027-01-04', '2027-01-17'));
});

const put = (runner: User, date: string, kind: string, title: string) =>
  run('INSERT INTO workouts (id, runner_id, date, kind, title, updated_at) VALUES (?, ?, ?, ?, ?, ?)', randomUUID(), runner.id, date, kind, title, new Date().toISOString());

test('without approval a runner with a trainer activates a plan themselves, and an open request closes', () => {
  const coach = account('trainer');
  const plan = livePlan(coach);
  const other = livePlan(coach, 'Other');
  const runner = account();
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, runner.id);
  const me = reload(runner);
  createRequest(me, draft(me, other.id), '');
  process.env.RUNN_PLAN_APPROVAL = '';
  try {
    assert.equal(planStatus(me, me.id).needsApproval, false);
    applySwitch(me, me.id, draft(me, plan.id));
    const status = planStatus(me, me.id);
    assert.equal(status.plan.id, plan.id);
    assert.equal(status.pending, null);
    assert.equal(trainerRequests(coach).length, 0);
  } finally {
    process.env.RUNN_PLAN_APPROVAL = '1';
  }
  assert.equal(planStatus(me, me.id).needsApproval, true);
});

test('activating a plan keeps races, and going back restores what was planned', () => {
  const author = account('trainer');
  const first = livePlan(author, 'First');
  const second = livePlan(author, 'Second');
  const runner = account();
  const from = addDays(todayLocal(), 1);
  applySwitch(runner, runner.id, draft(runner, first.id, from));
  put(runner, addDays(from, 4), 'race', 'Club 10K');
  const before = plannedDates(runner);

  const d = draft(runner, second.id, from);
  assert.equal(getPreview(runner, runner.id, d).replacesCount, 3, 'the race is not counted as replaced');
  applySwitch(runner, runner.id, d);
  assert.ok(plannedDates(runner).some((w) => w.title === 'Club 10K'), 'the race stays');
  assert.equal(planStatus(runner, runner.id).canUndo, true);
  assert.throws(() => undoSwitch(author, runner.id), /access/);

  assert.equal(undoSwitch(runner, runner.id).restored, 3);
  assert.deepEqual(plannedDates(runner), before);
  const status = planStatus(runner, runner.id);
  assert.equal(status.plan.id, first.id);
  assert.equal(status.block?.week, 1, 'the earlier block runs on');
});

test('a race day in the calendar wins over a session of the new plan', () => {
  const author = account('trainer');
  const runner = account();
  const from = addDays(todayLocal(), 1);
  put(runner, from, 'race', 'Park run');
  applySwitch(runner, runner.id, draft(runner, livePlan(author).id, from));
  assert.deepEqual(plannedDates(runner).filter((w) => w.date === from).map((w) => w.title), ['Park run']);
});

test('the preview says which level and goal the weeks were fitted to', () => {
  const author = account('trainer');
  const runner = account();
  const d = draft(runner, livePlan(author).id);
  assert.equal(getPreview(runner, runner.id, d).basis.level, 'beginner');
  assert.equal(getPreview(runner, runner.id, d).basis.goal, null);
  run('INSERT INTO goals (runner_id, race_name, race_date, distance_m, target_time_s, updated_at) VALUES (?, ?, ?, 42195, 14400, ?)', runner.id, 'Marathon', addDays(todayLocal(), 120), new Date().toISOString());
  const goal = getPreview(runner, runner.id, d).basis.goal;
  assert.equal(goal?.name, 'Marathon');
  assert.equal(goal?.fits, true);
});

test('writing plans stops at the daily limit', async () => {
  const runner = account();
  for (let i = 0; i < PLANS_PER_DAY; i++) draft(runner, null);
  await assert.rejects(previewSwitch(runner, runner.id, null, 'tomorrow'), /Come back tomorrow/);
});

test('activating also clears old sessions after the block, and going back restores them', () => {
  const author = account('trainer');
  const runner = account();
  const from = addDays(todayLocal(), 1);
  put(runner, addDays(from, 5), 'long', 'Old long run');
  put(runner, addDays(from, 60), 'long', 'Old long run in two months');
  put(runner, addDays(from, 90), 'race', 'Marathon');
  const before = plannedDates(runner);
  const d = draft(runner, livePlan(author).id, from);
  assert.equal(getPreview(runner, runner.id, d).replacesCount, 2);
  applySwitch(runner, runner.id, d);
  assert.deepEqual(plannedDates(runner).filter((w) => w.date > addDays(from, 13)).map((w) => w.title), ['Marathon']);

  put(runner, addDays(from, 70), 'easy', 'Added since');
  assert.equal(undoSwitch(runner, runner.id).restored, 2);
  assert.deepEqual(plannedDates(runner).filter((w) => w.title !== 'Added since'), before);
  assert.ok(plannedDates(runner).some((w) => w.title === 'Added since'), 'later additions stay');
});

test('running well past the plan is noticed until the weeks are written again', () => {
  const runner = account();
  const today = todayLocal();
  const saveRun = (id: string, date: string, metres: number) =>
    run(`INSERT INTO activities (id, user_id, source, name, type, start_local, date, distance_m, duration_s) VALUES (?, ?, 'garmin', 'Run', 'Running', ?, ?, ?, ?)`, `${id}-${runner.id}`, runner.id, `${date}T19:00:00`, date, metres, metres * 0.36);
  applySwitch(runner, runner.id, draft(runner, null));
  run(`INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, updated_at) VALUES (?, ?, ?, 'long', 'Long run', 6000, ?)`, randomUUID(), runner.id, today, new Date().toISOString());
  assert.equal(planStatus(runner, runner.id).ranMore, null);
  saveRun('a', today, 7000);
  assert.equal(planStatus(runner, runner.id).ranMore, null, 'one kilometre more is nothing to act on');
  saveRun('b', today, 3500);
  assert.deepEqual(planStatus(runner, runner.id).ranMore, { date: today, plannedM: 6000, ranM: 10500 });

  const fresh = draft(runner, null);
  const request = JSON.parse(get<{ request: string }>('SELECT request FROM ai_plans WHERE id = ?', fresh)!.request);
  run('UPDATE ai_plans SET request = ? WHERE id = ?', JSON.stringify({ ...request, lastRunAt: newestRunAt(runner.id) }), fresh);
  applySwitch(runner, runner.id, fresh);
  assert.equal(planStatus(runner, runner.id).ranMore, null, 'the new weeks know about it');
});

/** Answers the plan writer's request with an easy run every other day of the dates it was given. */
async function withWriter(fn: (asked: { dates: string[]; stay?: { weeks: string[] } }[]) => Promise<void>) {
  const realFetch = globalThis.fetch;
  const realKey = process.env.ANTHROPIC_API_KEY;
  const asked: { dates: string[]; stay?: { weeks: string[] } }[] = [];
  process.env.ANTHROPIC_API_KEY = 'test';
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const prompt = (JSON.parse(String(init?.body)) as { messages: { content: string }[] }).messages[0].content;
    const context = JSON.parse(prompt.slice(prompt.indexOf('{'), prompt.lastIndexOf('}') + 1)) as { planDates: { date: string }[]; weeksThatStay?: { weeks: string[] } };
    const dates = context.planDates.map((d) => d.date);
    asked.push({ dates, stay: context.weeksThatStay });
    const workouts = dates.filter((_, i) => i % 2 === 0).map((date) => ({ date, kind: 'easy', title: 'New easy run', distanceKm: 4, paceSPerKm: null, notes: 'Calm.' }));
    const body = { id: 'm', type: 'message', role: 'assistant', model: 'test', stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify({ assessment: 'a', message: 'm', weeks: [], workouts }) }] };
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  try {
    await fn(asked);
  } finally {
    globalThis.fetch = realFetch;
    if (realKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = realKey;
  }
}

test('an update writes only the nearest two weeks and keeps the later ones', async () => {
  const runner = account();
  await withWriter(async (asked) => {
    const full = await previewSwitch(runner, runner.id, null, 'tomorrow', true);
    applySwitch(runner, runner.id, full.id);
    assert.equal(asked[0].dates.at(-1), full.to, 'nothing to keep yet: everything is written');

    const after = shortUpdateEnd(full.from);
    assert.ok(full.to > after);
    run("UPDATE workouts SET title = 'Edited by hand' WHERE runner_id = ? AND date > ?", runner.id, after);
    const short = await previewSwitch(runner, runner.id, null, 'tomorrow', true);
    assert.equal(asked[1].dates.at(-1), after);
    assert.ok(asked[1].stay!.weeks.length > 0, 'the writer knows what comes next');
    assert.equal(short.to, full.to, 'the plan still ends when it did');
    assert.equal(short.workouts.length, full.workouts.length);

    // A day marked off since then loses its session, though its week is kept.
    const off = short.workouts.find((w) => w.date > after)!.date;
    run("INSERT INTO availability (runner_id, date, status) VALUES (?, ?, 'unavailable')", runner.id, off);
    const third = await previewSwitch(runner, runner.id, null, 'tomorrow', true);
    assert.ok(!third.workouts.some((w) => w.date === off));
    applySwitch(runner, runner.id, third.id);
    const later = plannedDates(runner).filter((w) => w.date > after);
    assert.equal(later.length, short.workouts.filter((w) => w.date > after).length - 1);
    assert.ok(later.every((w) => w.title === 'Edited by hand'));
    assert.equal(planStatus(runner, runner.id).block?.to, full.to);

    // Activating, or a new goal, writes everything.
    await previewSwitch(runner, runner.id, null, 'tomorrow');
    assert.equal(asked[3].stay, undefined);
    run("INSERT INTO goals (runner_id, race_name, race_date, distance_m, target_time_s, updated_at) VALUES (?, 'Race', ?, 21097, 6300, ?)", runner.id, addDays(todayLocal(), 120), new Date().toISOString());
    await previewSwitch(runner, runner.id, null, 'tomorrow', true);
    assert.equal(asked[4].stay, undefined);
    assert.ok(asked[4].dates.at(-1)! > after);
  });
});

test('kept weeks may not jump away from the new ones', () => {
  const written = { assessment: '', message: '', weeks: [], adjustments: [], workouts: ['2026-12-22', '2026-12-24', '2026-12-27'].map((date) => ({ date, kind: 'easy' as const, title: 'Run', distanceM: 5000 })) };
  const kept = { after: '2026-12-27', to: '2027-01-03', weeks: [], workouts: ['2026-12-29', '2026-12-31', '2027-01-03'].map((date) => ({ date, kind: 'easy' as const, title: 'Run', distanceM: 12000 })) };
  const { limits } = buildCoachContext(account(), { engine: 'ai', quality: 'mixed', weeks: 4, daysPerWeek: 4, longRunDay: 6, notes: '' });
  const plan = joinKept(written, kept, [], { ...limits, usualWeekKm: 15, longestRecentKm: 12, startWeek: undefined, proven: null, weeklyIncreasePct: 10 }, '2026-12-21');
  const km = plan.workouts.filter((w) => w.date > kept.after).reduce((s, w) => s + w.distanceM! / 1000, 0);
  assert.ok(km > 0 && km <= 17, `${km} km after a 15 km week`);
});
