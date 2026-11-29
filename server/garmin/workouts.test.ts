import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { run, saveIntegration } from '../db.ts';
import { addDays, todayLocal } from '../analytics/dates.ts';
import { pushToGarmin, syncStatus, toGarminWorkout } from './workouts.ts';

const runner = randomUUID();
const today = todayLocal();
const realFetch = globalThis.fetch;
const calls: { method: string; path: string; body?: unknown }[] = [];
let nextId = 1000;

function addWorkout(offset: number, kind: string, title: string, distanceM: number | null, pace: number | null = 330) {
  run(
    `INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
     ON CONFLICT(runner_id, date) DO UPDATE SET kind = excluded.kind, title = excluded.title, distance_m = excluded.distance_m, pace_s_per_km = excluded.pace_s_per_km`,
    randomUUID(), runner, addDays(today, offset), kind, title, distanceM, pace, 'Conversational pace.', new Date().toISOString(),
  );
}

before(() => {
  run(`INSERT INTO users (id, email, name, role, password_hash, created_at) VALUES (?, ?, 'Garmin Tester', 'runner', 'x', ?)`, runner, `${runner}@example.test`, new Date().toISOString());
  saveIntegration(runner, 'garmin', {
    tokens: { oauth1: { oauth_token: 'a', oauth_token_secret: 'b' }, oauth2: { access_token: 'token', expires_at: Date.now() / 1000 + 3600 } },
    displayName: 'tester',
    mcpToken: 'm',
  });
  addWorkout(1, 'easy', 'Easy run', 8000);
  addWorkout(2, 'rest', 'Rest', null, null); // rest days are never sent
  addWorkout(3, 'tempo', 'Tempo run', 10000, 290);
  addWorkout(-2, 'easy', 'Old run', 5000); // past days are never sent
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.hostname, 'connectapi.garmin.com');
    const method = init?.method ?? 'GET';
    calls.push({ method, path: url.pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (method === 'POST' && url.pathname === '/workout-service/workout') return new Response(JSON.stringify({ workoutId: nextId++ }), { status: 200 });
    if (method === 'POST' && url.pathname.startsWith('/workout-service/schedule/')) return new Response(JSON.stringify({ workoutScheduleId: 1 }), { status: 200 });
    if (method === 'DELETE') return new Response(null, { status: 204 });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
});
after(() => {
  globalThis.fetch = realFetch;
});

test('Garmin workout JSON: distance end condition and a pace window in m/s', () => {
  const g = toGarminWorkout({ date: today, kind: 'tempo', title: 'Tempo run', distanceM: 10000, paceSPerKm: 290, notes: 'Warm up first.' });
  const step = g.workoutSegments[0].workoutSteps[0] as Record<string, unknown>;
  assert.equal(g.workoutName, 'Runn · Tempo run');
  assert.equal(g.description, 'Warm up first.');
  assert.deepEqual(step.endCondition, { conditionTypeId: 3, conditionTypeKey: 'distance' });
  assert.equal(step.endConditionValue, 10000);
  assert.equal(step.targetValueOne, +(1000 / 300).toFixed(3)); // 5:00/km, the slower edge
  assert.equal(step.targetValueTwo, +(1000 / 280).toFixed(3)); // 4:40/km, the faster edge
  const noPace = toGarminWorkout({ date: today, kind: 'easy', title: 'Easy', durationS: 1800 });
  assert.equal((noPace.workoutSegments[0].workoutSteps[0] as Record<string, unknown>).endConditionValue, 1800);
});

test('first send creates and schedules only upcoming training days', async () => {
  assert.deepEqual(syncStatus(runner).counts, { new: 2, changed: 0, removed: 0, synced: 0 });
  const r = await pushToGarmin(runner);
  assert.deepEqual({ created: r.created, updated: r.updated, removed: r.removed, errors: r.errors }, { created: 2, updated: 0, removed: 0, errors: [] });
  assert.deepEqual(
    calls.map((c) => `${c.method} ${c.path}`),
    ['POST /workout-service/workout', 'POST /workout-service/schedule/1000', 'POST /workout-service/workout', 'POST /workout-service/schedule/1001'],
  );
  assert.deepEqual(calls[1].body, { date: addDays(today, 1) });
  assert.deepEqual(syncStatus(runner).counts, { new: 0, changed: 0, removed: 0, synced: 2 });
});

test('edits, removals and additions show as changes and only those are re-sent', async () => {
  calls.length = 0;
  addWorkout(1, 'easy', 'Easy run', 10000); // longer → changed
  run('DELETE FROM workouts WHERE runner_id = ? AND date = ?', runner, addDays(today, 3)); // removed
  addWorkout(5, 'long', 'Long run', 18000); // new
  const status = syncStatus(runner);
  assert.deepEqual(status.counts, { new: 1, changed: 1, removed: 1, synced: 0 });
  assert.equal(status.items.find((i) => i.status === 'removed')?.title, 'Tempo run');

  const r = await pushToGarmin(runner);
  assert.deepEqual({ created: r.created, updated: r.updated, removed: r.removed }, { created: 1, updated: 1, removed: 1 });
  const seq = calls.map((c) => `${c.method} ${c.path}`);
  assert.ok(seq.includes('DELETE /workout-service/workout/1001'), 'removed day deleted in Garmin');
  assert.ok(seq.includes('DELETE /workout-service/workout/1000'), 'changed day replaced');
  assert.equal(seq.filter((s) => s === 'POST /workout-service/workout').length, 2);
  assert.deepEqual(syncStatus(runner).counts, { new: 0, changed: 0, removed: 0, synced: 2 });

  // Nothing changed → nothing sent.
  calls.length = 0;
  await pushToGarmin(runner);
  assert.equal(calls.length, 0);
});
