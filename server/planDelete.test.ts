import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express, { type ErrorRequestHandler } from 'express';
import { authRouter } from './routes/auth.ts';
import { runnersRouter } from './routes/runners.ts';
import { HttpError } from './auth.ts';
import { all, run } from './db.ts';
import { addDays, todayLocal } from './analytics/dates.ts';

test('deleting the plan can stop at a last day, and a bad date deletes nothing', async () => {
  assert.equal(process.env.RUNN_DB, ':memory:');
  const app = express();
  app.use(express.json(), authRouter, runnersRouter);
  const errors: ErrorRequestHandler = (e, _req, res, _next) => {
    void _next;
    res.status(e instanceof HttpError ? e.status : 500).json({ error: e.message });
  };
  app.use(errors);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const signup = await fetch(`${base}/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'plan-delete@example.invalid', name: 'Synthetic runner', password: 'synthetic-only-password' }),
    });
    const id = ((await signup.json()) as { user: { id: string } }).user.id;
    const headers = { Cookie: signup.headers.get('set-cookie')!.split(';')[0] };
    const today = todayLocal();
    const offsets = [-1, 0, 1, 3, 10];
    for (const n of offsets) {
      run('INSERT INTO workouts (id,runner_id,date,kind,title,updated_at) VALUES (?,?,?,?,?,?)', `w${n}`, id, addDays(today, n), 'easy', 'Easy run', new Date().toISOString());
    }
    const left = () => all<{ date: string }>('SELECT date FROM workouts WHERE runner_id = ? ORDER BY date', id).map((w) => w.date);
    const remove = (query: string) => fetch(`${base}/runners/${id}/plan${query}`, { method: 'DELETE', headers });

    for (const bad of ['?to=', '?to=soon', `?to=${addDays(today, 3)}&to=${addDays(today, 10)}`]) assert.equal((await remove(bad)).status, 400);
    assert.equal(left().length, offsets.length);

    const period = await remove(`?from=${addDays(today, 1)}&to=${addDays(today, 6)}`);
    assert.deepEqual(await period.json(), { deleted: 2 });
    assert.deepEqual(left(), [-1, 0, 10].map((n) => addDays(today, n)));

    assert.deepEqual(await (await remove('')).json(), { deleted: 1 });
    assert.deepEqual(left(), [-1, 0].map((n) => addDays(today, n)), 'today and the past stay');
  } finally {
    server.close();
  }
});
