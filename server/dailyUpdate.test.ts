import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { run } from './db.ts';
import { adminSetRunnTrainer } from './subscription.ts';
import { dailyQueue, planEmailFor, zonedNow } from './dailyUpdate.ts';
import { setPlanEmails, unsubscribe, unsubscribeUrl, wantsPlanEmails } from './email.ts';
import type { DailyRecommendation } from './runnTrainer.ts';

process.env.RUNN_TRAINER = '1'; // removed from the app; the server code still has its tests

test('the daily hour is read in Vilnius time, not the server’s UTC', () => {
  // 05:30 UTC in December is 07:30 in Vilnius.
  assert.deepEqual(zonedNow(new Date('2026-12-12T05:30:00Z'), 'Europe/Vilnius'), { day: '2026-12-12', hour: 7 });
  // 22:30 UTC is already the next day in Vilnius.
  assert.deepEqual(zonedNow(new Date('2026-12-12T22:30:00Z'), 'Europe/Vilnius'), { day: '2026-12-13', hour: 0 });
});

test('the queue: Auto mode first, nobody without anything to update, nobody twice a day', () => {
  const stamp = Date.now();
  const plain = createAccount({ name: 'No sources', email: `q1-${stamp}@example.com`, role: 'runner', password: 'password1' });
  const trainer = createAccount({ name: 'Trainer user', email: `q2-${stamp}@example.com`, role: 'runner', password: 'password1' });
  const auto = createAccount({ name: 'Auto user', email: `q3-${stamp}@example.com`, role: 'runner', password: 'password1' });
  adminSetRunnTrainer(trainer.id, true, null);
  adminSetRunnTrainer(auto.id, true, null);
  run('UPDATE users SET auto_mode = 1 WHERE id = ?', auto.id);

  const day = '2026-12-12';
  const ids = dailyQueue(day).map((u) => u.id);
  assert.ok(!ids.includes(plain.id), 'no connected service, no Runn trainer: nothing to update');
  assert.ok(ids.indexOf(auto.id) < ids.indexOf(trainer.id), 'Auto mode runners come first');

  run('UPDATE users SET is_demo = 1 WHERE id = ?', trainer.id);
  assert.ok(!dailyQueue(day).some((u) => u.id === trainer.id), 'a demo account without a watch is left out');
  run("INSERT INTO integrations (user_id, provider, data, connected_at) VALUES (?, 'suunto', '{}', ?)", trainer.id, new Date().toISOString());
  assert.ok(dailyQueue(day).some((u) => u.id === trainer.id), 'a demo account with a real connection is updated');

  run('INSERT INTO daily_update_done (user_id, day) VALUES (?, ?)', auto.id, day);
  assert.ok(!dailyQueue(day).some((u) => u.id === auto.id), 'already updated today');
  assert.ok(dailyQueue('2026-12-13').some((u) => u.id === auto.id), 'back in the queue the next day');
});

const rec = (over: Partial<DailyRecommendation>): DailyRecommendation => ({
  decision: 'easier',
  headline: 'Easy 5 km today instead of the intervals.',
  reason: 'Short night and resting heart rate above normal.',
  todayWorkout: { kind: 'easy', title: 'Easy run', distanceKm: 5, paceSPerKm: 400, notes: '' },
  moveTo: null,
  date: '2026-12-12',
  status: 'auto_applied',
  planned: { kind: 'intervals', title: 'Intervals', distanceM: 8000 },
  movedTo: null,
  createdAt: '',
  decidedAt: null,
  ...over,
});

test('an email only when the plan changed or a change is suggested, once', () => {
  const changed = planEmailFor(null, rec({}));
  assert.equal(changed?.changed, true);
  assert.equal(changed?.change, 'Intervals 8,0 km → Easy run 5,0 km');
  assert.equal(planEmailFor(rec({}), rec({})), null, 'already changed before this update: no second email');
  assert.equal(planEmailFor(null, rec({ decision: 'keep', status: 'suggested', todayWorkout: null })), null, 'keep the plan: no email');
  assert.equal(planEmailFor(null, rec({ status: 'suggested' }))?.changed, false, 'a suggestion (no Auto mode) is emailed too');
  assert.equal(planEmailFor(null, null), null);
});

test('plan emails are on by default and the link turns them off', () => {
  const r = createAccount({ name: 'Mail Runner', email: `mail-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  assert.equal(wantsPlanEmails(r.id), true);
  const token = new URL(unsubscribeUrl(r.id)).searchParams.get('t')!;
  assert.equal(unsubscribe(r.id, 'wrong-token-wrong-token'), false);
  assert.equal(wantsPlanEmails(r.id), true);
  assert.equal(unsubscribe(r.id, token), true);
  assert.equal(wantsPlanEmails(r.id), false);
  setPlanEmails(r.id, true);
  assert.equal(wantsPlanEmails(r.id), true);
});
