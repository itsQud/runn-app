// The Runn trainer is gone from the app: nobody has it, nobody can start it, and an old payment can still be ended.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, type User } from './auth.ts';
import { get, run } from './db.ts';
import { adminSetRunnTrainer, handleStripeEvent, hasRunnTrainer, startTestSubscription, startTrial, stillPaying, subscriptionInfo, trialAvailable } from './subscription.ts';

delete process.env.RUNN_TRAINER;
process.env.RUNN_TRAINER_FREE = '1'; // even a server that gave it away for free

function runner(): User {
  const id = randomUUID();
  run('INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)', id, `${id}@example.invalid`, 'x', 'Runner', 'runner', new Date().toISOString());
  return get<User>('SELECT * FROM users WHERE id = ?', id)!;
}

test('nobody has the Runn trainer or can start it', () => {
  const u = runner();
  assert.equal(hasRunnTrainer(u), false);
  assert.equal(subscriptionInfo(u).active, false);
  assert.equal(trialAvailable(u), false);
  assert.throws(() => startTrial(u));
  assert.throws(() => startTestSubscription(u), /no longer offered/);
  assert.throws(() => adminSetRunnTrainer(u.id, true, null), /no longer offered/);
});

test('an old Stripe subscription is shown as still paying until it is canceled', () => {
  const u = runner();
  const event = (cancel: boolean) => ({ type: 'customer.subscription.updated', data: { object: { id: `sub_${u.id}`, customer: `cus_${u.id}`, status: 'active', cancel_at_period_end: cancel, current_period_end: Date.now() / 1000 + 86400, metadata: { user_id: u.id } } } });
  assert.equal(stillPaying(u.id), false);
  assert.equal(handleStripeEvent(event(false)), true);
  assert.equal(stillPaying(u.id), true);
  assert.equal(hasRunnTrainer(u), false);
  handleStripeEvent(event(true));
  assert.equal(stillPaying(u.id), false);
});
