import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { randomUUID } from './auth.ts';
import { get, run } from './db.ts';
import { recordingsRouter } from './routes/recordings.ts';

test('private GPS recordings: verified owner, bounded scoped uploads, exact retries, deletion', async () => {
  assert.equal(process.env.RUNN_DB, ':memory:');
  const app = express();
  // Same ordering as production: recording parser is scoped and runs first.
  app.use('/api/recordings', recordingsRouter);
  app.use(express.json({ limit: '200kb' }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/recordings`;
  const start = Date.now() - 3_600_000;
  function account(role: 'runner' | 'trainer', coach: string | null = null) {
    const id = randomUUID();
    const token = randomUUID();
    run('INSERT INTO users (id, email, name, role, password_hash, coach_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id, id + '@example.invalid', 'Synthetic GPS test', role, 'test-user-only', coach, new Date(start).toISOString());
    run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', token, id, Date.now() + 60_000);
    return { id, cookie: 'runn_session=' + token };
  }
  const coach = account('trainer');
  const a = account('runner', coach.id);
  const b = account('runner');
  const id = randomUUID();
  const data = {
    id, sport: 'run', startedAt: start, activeMs: 1_800_000,
    points: Array.from({ length: 6000 }, (_, i) => ({
      lat: 54.123456 + i / 3_100_000, lon: 25.123456 + i / 1_700_000,
      t: start + i * 250, accuracy: 3.25, altitude: 128,
    })),
  };
  const path = '/' + id;
  const call = (p: string, method: string, cookie?: string, payload?: string) => fetch(base + p, {
    method,
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(payload === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: payload,
  });
  const post = (v: unknown, cookie = a.cookie) => call('', 'POST', cookie, JSON.stringify(v));
  try {
    assert.equal((await call('', 'GET')).status, 401);
    assert.equal((await call('', 'POST', undefined, JSON.stringify(data))).status, 401);
    assert.equal((await call('', 'GET', coach.cookie)).status, 403);
    assert(JSON.stringify(data).length > 200 * 1024);
    const created = await post(data);
    assert.equal(created.status, 201, await created.clone().text());
    assert.match(created.headers.get('cache-control') ?? '', /private.*no-store/);
    assert.deepEqual(await created.json(), { id });
    assert.equal((await post(data)).status, 200);
    assert.equal((await post({ ...data, sport: 'walk' })).status, 409);
    assert.equal((await call(path, 'GET', b.cookie)).status, 404);
    assert.equal((await call(path, 'DELETE', b.cookie)).status, 404);
    assert.equal((await call(path, 'GET', coach.cookie)).status, 403);
    assert.deepEqual(await (await call('', 'GET', b.cookie)).json(), { recordings: [] });
    assert.deepEqual(await (await call('', 'GET', a.cookie)).json(), {
      recordings: [{ id, sport: 'run', startedAt: start, activeMs: data.activeMs, pointCount: 6000 }],
    });
    assert.deepEqual(await (await call(path, 'GET', a.cookie)).json(), { recording: data });
    assert.equal((await post({ ...data, id: randomUUID(), points: [data.points[1], data.points[0]] })).status, 400);
    assert.equal((await post({ ...data, id: randomUUID(), points: [data.points[0], { ...data.points[1], lat: 91 }] })).status, 400);
    assert.equal((await post({ ...data, id: randomUUID(), points: [data.points[0], { ...data.points[1], t: Date.now() + 120_000 }] })).status, 400);
    assert.equal((await post({ ...data, id: randomUUID(), points: [data.points[0], data.points[0]] })).status, 400);
    assert.equal((await call('', 'POST', a.cookie, '{\"lat\":54.4321')).status, 400);
    const tooLarge = await call('', 'POST', a.cookie, '\"' + 'x'.repeat(2_600_000) + '\"');
    assert.equal(tooLarge.status, 413);
    assert.equal((await call(path, 'DELETE', a.cookie)).status, 204);
    assert.equal((await call(path, 'GET', a.cookie)).status, 404);
    assert.deepEqual(await (await call('', 'GET', a.cookie)).json(), { recordings: [] });
    assert.equal((await post(data)).status, 201);
    run('DELETE FROM users WHERE id = ?', a.id);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM activity_recordings WHERE owner_id = ?', a.id)?.n, 0);
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  }
});
