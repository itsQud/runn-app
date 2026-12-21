import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { get, run } from './db.ts';
import { adminSetRunnTrainer, hasRunnTrainer, leaveRunnTrainer, rejoinRunnTrainer, subscriptionInfo, trialAvailable } from './subscription.ts';
import type { User } from './auth.ts';

process.env.RUNN_TRAINER = '1'; // removed from the app; the server code still has its tests

const addWorkout = (runnerId: string, date: string) =>
  run("INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, updated_at) VALUES (?, ?, ?, 'easy', 'Easy run', 8000, ?)", `${runnerId}-${date}`, runnerId, date, new Date().toISOString());
const count = (runnerId: string) => get<{ n: number }>('SELECT COUNT(*) AS n FROM workouts WHERE runner_id = ?', runnerId)!.n;

test('leaving turns the Runn trainer off, even while it is free for everyone, and clears its plan from tomorrow', () => {
  process.env.RUNN_TRAINER_FREE = '1';
  try {
    const r = createAccount({ name: 'Leaver', email: `leave-${Date.now()}@example.com`, role: 'runner', password: 'password1' }) as User;
    run('UPDATE users SET auto_mode = 1 WHERE id = ?', r.id);
    assert.equal(hasRunnTrainer(r), true);
    ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-20'].forEach((d) => addWorkout(r.id, d));

    const { removed } = leaveRunnTrainer(r, { clearPlan: true, today: '2026-12-13' });
    assert.equal(removed, 2, 'tomorrow and later');
    assert.equal(count(r.id), 2, 'yesterday and today stay');
    assert.equal(hasRunnTrainer(r), false);
    const info = subscriptionInfo(r);
    assert.equal(info.active, false);
    assert.equal(info.left, true);
    assert.equal(info.autoMode, false, 'Auto mode off');
    assert.equal(trialAvailable(r), false, 'no free-month offers after leaving');

    rejoinRunnTrainer(r.id);
    assert.equal(hasRunnTrainer(r), true, 'back on while it is free for everyone');
  } finally {
    delete process.env.RUNN_TRAINER_FREE;
  }
});

test('with a personal trainer, their plan stays; an admin grant brings the Runn trainer back', () => {
  const coach = createAccount({ name: 'Coach', email: `coach-${Date.now()}@example.com`, role: 'trainer', password: 'password1' });
  const r = createAccount({ name: 'Coached', email: `coached-${Date.now()}@example.com`, role: 'runner', password: 'password1' }) as User;
  run('UPDATE users SET coach_id = ? WHERE id = ?', coach.id, r.id);
  adminSetRunnTrainer(r.id, true, null);
  addWorkout(r.id, '2026-12-20');
  const { removed } = leaveRunnTrainer({ ...r, coach_id: coach.id }, { clearPlan: true, today: '2026-12-13' });
  assert.equal(removed, 0);
  assert.equal(count(r.id), 1, 'the personal trainer’s session stays');
  assert.equal(hasRunnTrainer(r), false, 'off, although the admin had given it');
  adminSetRunnTrainer(r.id, true, null);
  assert.equal(hasRunnTrainer(r), true);
});
