import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { clearAvailability, setAvailability } from './availabilityPlan.ts';
import { addDays, todayLocal } from './analytics/dates.ts';
import { get, run } from './db.ts';

function plan(runnerId: string, date: string, kind: string, km: number | null, title: string) {
  run(
    "INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, duration_s, pace_s_per_km, notes, updated_at) VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, NULL, '')",
    `${runnerId}-${date}`,
    runnerId,
    date,
    kind,
    title,
    km != null ? km * 1000 : null,
  );
}
const on = (runnerId: string, date: string) => get<{ kind: string; title: string; distance_m: number | null }>('SELECT kind, title, distance_m FROM workouts WHERE runner_id = ? AND date = ?', runnerId, date);

test("can't train moves the session to the nearest free day, clearing puts it back", () => {
  const r = createAccount({ name: 'Flag Runner', email: `flag-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  const d = addDays(todayLocal(), 2);
  plan(r.id, d, 'tempo', 9, 'Tempo run');
  plan(r.id, addDays(d, 1), 'easy', 8, 'Easy run');
  plan(r.id, addDays(d, -1), 'rest', null, 'Rest');

  const change = setAvailability(r.id, d, 'unavailable', null);
  assert.deepEqual(change, { kind: 'moved', to: addDays(d, -1) }, 'next day is taken, so the day before');
  assert.equal(on(r.id, d)?.kind, 'rest');
  assert.equal(on(r.id, addDays(d, -1))?.title, 'Tempo run');

  clearAvailability(r.id, d);
  assert.equal(on(r.id, d)?.title, 'Tempo run');
  assert.equal(on(r.id, addDays(d, -1))?.title, 'Rest', 'the free day gets its rest back');
});

test('low intensity turns a long run into a shorter easy run; switching flags restores first', () => {
  const r = createAccount({ name: 'Low Runner', email: `low-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  const d = todayLocal();
  plan(r.id, d, 'long', 24, 'Long run');

  assert.deepEqual(setAvailability(r.id, d, 'low', null), { kind: 'easier' });
  const easy = on(r.id, d)!;
  assert.equal(easy.kind, 'easy');
  assert.equal(easy.distance_m, 14000);

  setAvailability(r.id, d, 'unavailable', null);
  assert.equal(on(r.id, d)?.kind, 'rest');
  const moved = on(r.id, addDays(d, 1));
  assert.equal(moved?.title, 'Long run', 'the original long run moves, not the softened one');

  clearAvailability(r.id, d);
  assert.equal(on(r.id, d)?.title, 'Long run');
  assert.equal(on(r.id, addDays(d, 1)), undefined);
});
