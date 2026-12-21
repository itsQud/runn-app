import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { get, run } from './db.ts';
import { adminSetRunnTrainer } from './subscription.ts';
import { DELAY_MS, KEEP, pruneRecipes, queueAfterMorningData, recentRecipes } from './nutrition.ts';

process.env.RUNN_TRAINER = '1'; // removed from the app; the server code still has its tests

const runner = (name: string) => createAccount({ name, email: `${name}-${Date.now()}-${Math.random()}@example.com`, role: 'runner', password: 'password1' });
const dueAt = (id: string, day: string) => get<{ due_at: string }>('SELECT due_at FROM nutrition_queue WHERE user_id = ? AND day = ?', id, day)?.due_at;

test('the dish is queued 10 minutes after the morning data, only with the Runn trainer', () => {
  const now = Date.parse('2026-12-13T05:00:00Z');
  const day = '2026-12-13';
  const off = runner('nofood');
  assert.equal(queueAfterMorningData(off, day, now), false, 'no Runn trainer, no dish');

  const r = runner('food');
  adminSetRunnTrainer(r.id, true, null);
  run("INSERT INTO integrations (user_id, provider, data, connected_at) VALUES (?, 'garmin', '{}', ?)", r.id, new Date().toISOString());
  assert.equal(queueAfterMorningData(r, day, now), false, 'Garmin connected, but last night not in yet');
  run('INSERT INTO wellness (user_id, date, sleep_s, updated_at) VALUES (?, ?, 27000, ?)', r.id, day, new Date().toISOString());
  assert.equal(queueAfterMorningData(r, day, now), true);
  assert.equal(dueAt(r.id, day), new Date(now + DELAY_MS).toISOString(), '10 minutes later');
  queueAfterMorningData(r, day, now + 5 * 60_000);
  assert.equal(dueAt(r.id, day), new Date(now + DELAY_MS).toISOString(), 'a second sync does not push it back');
});

test('only the last 10 dishes are kept', () => {
  const r = runner('keep');
  const recipe = JSON.stringify({ title: 'Dish', meal: 'lunch', nutrition: { kcal: 500, proteinG: 30, carbsG: 60, fatG: 15, fiberG: 8 } });
  for (let i = 0; i < 13; i++) {
    run('INSERT INTO nutrition_recipes (id, user_id, date, language, data, image, created_at) VALUES (?, ?, ?, ?, ?, NULL, ?)', `${r.id}-${i}`, r.id, `2026-12-${String(i + 1).padStart(2, '0')}`, 'lt', recipe, new Date(Date.UTC(2026, 11, i + 1)).toISOString());
  }
  pruneRecipes(r.id);
  const kept = recentRecipes(r.id);
  assert.equal(kept.length, KEEP);
  assert.equal(kept[0].date, '2026-12-13', 'newest first');
  assert.equal(kept.at(-1)!.date, '2026-12-04', 'the three oldest are gone');
});
