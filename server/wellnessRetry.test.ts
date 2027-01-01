import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { run } from './db.ts';
import { lateDelay, missingNight, retryDelays, retryUntilNight, WELLNESS_RETRIES, type RetryDeps } from './wellnessRetry.ts';

const runner = (name: string) => createAccount({ name, email: `${name}-${Date.now()}-${Math.random()}@example.com`, role: 'runner', password: 'password1' });
const withGarmin = (name: string) => {
  const r = runner(name);
  run("INSERT INTO integrations (user_id, provider, data, connected_at) VALUES (?, 'garmin', '{}', ?)", r.id, new Date().toISOString());
  return r;
};
const night = (id: string, day: string, sleep: number | null, hrv: number | null) =>
  run(
    `INSERT INTO wellness (user_id, date, sleep_s, hrv_ms, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(user_id, date) DO UPDATE SET sleep_s = excluded.sleep_s, hrv_ms = excluded.hrv_ms`,
    id,
    day,
    sleep,
    hrv,
    new Date().toISOString(),
  );

const day = '2026-12-16';
const deps = (over: Partial<RetryDeps>): RetryDeps & { waits: number[]; logs: string[]; arrivals: number } => {
  const d = {
    waits: [] as number[],
    logs: [] as string[],
    arrivals: 0,
    delays: retryDelays(1000),
    wait: async (ms: number) => void d.waits.push(ms),
    sync: async () => {},
    missing: (id: string) => missingNight(id, day),
    arrived: async () => void d.arrivals++,
    log: (m: string) => void d.logs.push(m),
    ...over,
  };
  return d;
};

test('five retries, each waiting twice as long as the one before', () => {
  assert.equal(WELLNESS_RETRIES, 5);
  assert.deepEqual(retryDelays(1000), [1000, 2000, 4000, 8000, 16000]);
});

test('what of last night is missing', () => {
  const r = runner('missing');
  assert.deepEqual(missingNight(r.id, day), ['sleep', 'hrv']);
  night(r.id, day, 27000, null);
  assert.deepEqual(missingNight(r.id, day), ['hrv']);
  night(r.id, day, 27000, 55);
  assert.deepEqual(missingNight(r.id, day), []);
});

test('nothing missing: no retries', async () => {
  const r = withGarmin('complete');
  night(r.id, day, 27000, 55);
  const d = deps({});
  assert.deepEqual(await retryUntilNight(r, d), { tries: 0, complete: true });
  assert.deepEqual(d.waits, []);
});

test('retries stop as soon as sleep and HRV are in', async () => {
  const r = withGarmin('late');
  let calls = 0;
  const d = deps({
    sync: async (id) => {
      calls++;
      if (calls === 2) night(id, day, 27000, null); // sleep first…
      if (calls === 3) night(id, day, 27000, 58); // …HRV a bit later
    },
  });
  assert.deepEqual(await retryUntilNight(r, d), { tries: 3, complete: true });
  assert.deepEqual(d.waits, [1000, 2000, 4000]);
  assert.equal(d.arrivals, 2, 'the trainer reads the night when sleep comes in and again with HRV');
});

test('gives up after five retries, a failing Garmin call included', async () => {
  const r = withGarmin('never');
  let calls = 0;
  const d = deps({
    sync: async () => {
      calls++;
      if (calls === 1) throw new Error('Garmin 503');
    },
  });
  assert.deepEqual(await retryUntilNight(r, d), { tries: 5, complete: false });
  assert.equal(calls, 5);
  assert.equal(d.arrivals, 0);
  assert.ok(d.logs.some((l) => l.includes('Garmin 503')));
});

test('stops when Garmin is disconnected meanwhile', async () => {
  const r = withGarmin('gone');
  const d = deps({ sync: async (id) => void run("DELETE FROM integrations WHERE user_id = ? AND provider = 'garmin'", id) });
  assert.deepEqual(await retryUntilNight(r, d), { tries: 1, complete: false });
});

test('late tries run every half hour from 7:00 to noon', () => {
  const at = (iso: string) => lateDelay(new Date(iso), 'Europe/Vilnius');
  assert.equal(at('2027-01-02T04:59:00Z'), null, '6:59');
  assert.equal(at('2027-01-02T05:00:00Z'), 1800000, '7:00');
  assert.equal(at('2027-01-02T09:30:00Z'), 1800000, '11:30, the last one at 12:00');
  assert.equal(at('2027-01-02T09:31:00Z'), null, '11:31');
  assert.equal(at('2027-01-02T22:30:00Z'), null, 'after midnight');
});

test('a late night is saved without waking the Runn trainer', async () => {
  const r = withGarmin('sleeper');
  let calls = 0;
  const d = deps({
    late: () => 9000,
    sync: async (id) => {
      if (++calls === 7) night(id, day, 27000, 55);
    },
  });
  assert.deepEqual(await retryUntilNight(r, d), { tries: 7, complete: true });
  assert.deepEqual(d.waits.slice(5), [9000, 9000]);
  assert.equal(d.arrivals, 0, 'no Claude call');
});

test('late tries stop at noon, and do not start when only HRV is missing', async () => {
  const r = withGarmin('noon');
  let left = 3;
  assert.deepEqual(await retryUntilNight(r, deps({ late: () => (left-- > 0 ? 1 : null) })), { tries: 8, complete: false });
  const h = withGarmin('nohrv');
  night(h.id, day, 27000, null);
  assert.deepEqual(await retryUntilNight(h, deps({ late: () => 1 })), { tries: 5, complete: false });
});
