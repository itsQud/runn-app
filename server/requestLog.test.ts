import assert from 'node:assert/strict';
import { test } from 'node:test';
import { get } from './db.ts';
import { forLog, listRequestLog, loggedFetch, logRequest, operationGroup, redact, redactText, requestLogEntry, requestLogSummary, withLogContext } from './requestLog.ts';

test('secrets never reach the log', () => {
  assert.deepEqual(redact({ access_token: 'abc', refreshToken: 'def', nested: { password: 'p', Authorization: 'Bearer x' }, sleep: 27000, input_tokens: 12 }), {
    access_token: '[redacted]',
    refreshToken: '[redacted]',
    nested: { password: '[redacted]', Authorization: '[redacted]' },
    sleep: 27000,
    input_tokens: 12,
  });
  assert.equal(redactText('GET /x?access_token=abc123&date=2026-12-16'), 'GET /x?access_token=[redacted]&date=2026-12-16');
  assert.equal(redactText('Authorization: Bearer eyJabc.def'), 'Authorization: Bearer [redacted]');
  assert.equal(redactText('key sk-ant-api03-xyz'), 'key [redacted]');
  assert.match(forLog('{"refresh_token":"r","hrv":55}')!, /"refresh_token": "\[redacted\]"/);
  assert.match(forLog('x'.repeat(50), 10)!, /40 more characters cut/);
});

test('Garmin paths are grouped without dates and ids', () => {
  assert.equal(operationGroup('GET /wellness-service/wellness/dailySleepData/abc?date=2026-12-16'), 'GET /wellness-service/wellness/dailySleepData/abc');
  assert.equal(operationGroup('GET /hrv-service/hrv/2026-12-16'), 'GET /hrv-service/hrv/{date}');
  assert.equal(operationGroup('DELETE /workout-service/workout/123456'), 'DELETE /workout-service/workout/{id}');
});

test('a sync request is logged with the runner, the retry it belonged to and the answer', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response('{"hrv":55,"accessToken":"secret"}', { status: 200 })) as typeof fetch;
  try {
    await withLogContext({ userId: 'u-log', trigger: 'sleep & HRV retry', retry: 2 }, () =>
      loggedFetch('garmin', 'https://connectapi.garmin.com/hrv-service/hrv/2026-12-16?token=zzz', async () => ({ headers: { Authorization: 'Bearer zzz' } })),
    );
    globalThis.fetch = (async () => new Response('busy', { status: 503 })) as typeof fetch;
    await withLogContext({ userId: 'u-log' }, () => loggedFetch('garmin', 'https://connectapi.garmin.com/hrv-service/hrv/2026-12-15'));
    await assert.rejects(
      withLogContext({ userId: 'u-log' }, () =>
        loggedFetch('strava', 'https://www.strava.com/api/v3/athlete/activities', async () => {
          throw new Error('Strava refresh failed');
        }),
      ),
    );
  } finally {
    globalThis.fetch = real;
  }
  const { entries } = listRequestLog({ kind: 'sync', userId: 'u-log' });
  assert.equal(entries.length, 3);
  const [refresh, failed, ok] = entries;
  assert.equal(refresh.ok, false);
  assert.equal(refresh.error, 'Strava refresh failed');
  assert.equal(failed.status, 503);
  assert.equal(failed.retry, 0);
  assert.equal(ok.retry, 2);
  assert.equal(ok.trigger, 'sleep & HRV retry');
  assert.equal(ok.operation, 'GET /hrv-service/hrv/2026-12-16?token=[redacted]');
  const full = requestLogEntry(ok.id)!;
  assert.match(full.response!, /"hrv": 55/);
  assert.doesNotMatch(full.response!, /secret/);
  assert.equal(listRequestLog({ kind: 'sync', userId: 'u-log', errorsOnly: true }).entries.length, 2);
});

test('Claude calls are counted per kind, with extra tries and tokens', () => {
  logRequest({ kind: 'claude', service: 'claude', operation: 'daily', ok: true, attempts: 1, durationMs: 1000, inputTokens: 100, outputTokens: 50, request: { prompt: 'hi' }, response: { output: { decision: 'keep' } } });
  logRequest({ kind: 'claude', service: 'claude', operation: 'daily', ok: true, attempts: 3, durationMs: 3000, inputTokens: 100, outputTokens: 60 });
  logRequest({ kind: 'claude', service: 'claude', operation: 'nutrition', ok: false, status: 529, error: 'overloaded' });
  const s = requestLogSummary('claude', 1);
  const daily = s.rows.find((r) => r.operation === 'daily')!;
  assert.equal(daily.calls, 2);
  assert.equal(daily.extraAttempts, 2);
  assert.equal(daily.retried, 1);
  assert.equal(daily.avgMs, 2000);
  assert.equal(daily.inputTokens, 200);
  assert.equal(s.rows.find((r) => r.operation === 'nutrition')!.errors, 1);
  assert.ok(get('SELECT 1 FROM request_log WHERE kind = ? AND operation = ?', 'claude', 'daily'));
});
