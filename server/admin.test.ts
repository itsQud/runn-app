import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { createGroup, hiddenSections, setGroupSections, setUserGroups, userGroups } from './admin.ts';
import { adminSetRunnTrainer, hasRunnTrainer } from './subscription.ts';
import { addDays, todayLocal } from './analytics/dates.ts';

process.env.RUNN_TRAINER = '1'; // removed from the app; the server code still has its tests

test('a card is hidden only when every group of the user hides it', () => {
  const r = createAccount({ name: 'Group Runner', email: `grp-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  assert.deepEqual(userGroups(r), ['runners']);
  setGroupSections('runners', { 'today.week': false, 'today.goal': false });
  assert.deepEqual(hiddenSections(r).sort(), ['today.goal', 'today.week']);

  const beta = createGroup('Beta testers');
  setUserGroups(r.id, [beta]);
  setGroupSections(beta, { 'today.goal': false });
  assert.deepEqual(hiddenSections(r), ['today.goal'], 'the custom group still sees "this week"');
  setGroupSections('runners', { 'today.week': true, 'today.goal': true });
});

test('admin-given Runn trainer lasts until the chosen day', () => {
  const r = createAccount({ name: 'Gift Runner', email: `gift-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  assert.equal(hasRunnTrainer(r), false);
  adminSetRunnTrainer(r.id, true, addDays(todayLocal(), 10));
  assert.equal(hasRunnTrainer(r), true);
  assert.ok(userGroups(r).includes('runn_trainer'));
  adminSetRunnTrainer(r.id, true, addDays(todayLocal(), -1));
  assert.equal(hasRunnTrainer(r), false, 'expired');
  adminSetRunnTrainer(r.id, true, null);
  assert.equal(hasRunnTrainer(r), true, 'open-ended');
  adminSetRunnTrainer(r.id, false, null);
  assert.equal(hasRunnTrainer(r), false);
});
