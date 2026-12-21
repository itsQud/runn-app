import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { createAccount } from './accounts.ts';
import { demoRecording, kmSplits } from './activityDetails.ts';
import { get, run } from './db.ts';
import { applyRecommendation, sanitizeRecommendation, summarizeRecording, undoRecommendation } from './runnTrainer.ts';
import { cancelTestSubscription, handleStripeEvent, hasRunnTrainer, startTestSubscription, subscriptionInfo, verifyStripeSignature } from './subscription.ts';
import type { Workout } from './analytics/compliance.ts';

process.env.RUNN_TRAINER = '1'; // removed from the app; the server code still has its tests

test('recording digest is computed from every sample', () => {
  const base = demoRecording({ id: 'demo-a', name: 'Tempo', distanceM: 10000, durationS: 2700, avgHr: 158, maxHr: 186 });
  const d = { ...base, splits: kmSplits(base) };
  const s = summarizeRecording(d, 190);
  assert.equal(s.samples, d.time.length);
  const hr = s.metrics.heartRate as { avg: number; samples: number; firstHalfAvg: number };
  assert.ok(Math.abs(hr.avg - 158) < 2);
  assert.equal(hr.samples, d.series.heartRate.filter((v) => v != null).length, 'all heart-rate samples counted');
  assert.equal(s.kmSplits.length, 10);
  assert.equal(s.profile.length, 20);
  const zones = Object.values(s.hrZonesPctOfTime!);
  assert.ok(Math.abs(zones.reduce((a, b) => a + b, 0) - 100) <= 2);
  assert.ok(s.aerobicDecouplingPct != null);
  assert.ok((s.metrics.pace as { avg: string }).avg.includes(':'));
});

test('recommendations are checked against the calendar before they can be applied', () => {
  const planned: Workout = { id: 'w', date: '2026-12-01', kind: 'intervals', title: '6 × 800 m', distanceM: 10000 };
  const base = { headline: 'h', reason: 'r', todayWorkout: { kind: 'easy' as const, title: 'Easy run', distanceKm: 30, paceSPerKm: 20, notes: 'n' }, moveTo: null };
  // A move to a day that isn't free becomes "easier".
  const moved = sanitizeRecommendation({ ...base, decision: 'move', moveTo: '2026-12-02' }, { today: '2026-12-01', planned, freeDays: ['2026-12-03'] });
  assert.equal(moved.decision, 'easier');
  assert.equal(moved.moveTo, null);
  // Never longer than planned; nonsense pace dropped.
  assert.equal(moved.todayWorkout?.distanceKm, 10);
  assert.equal(moved.todayWorkout?.paceSPerKm, null);
  // A valid move is kept.
  assert.equal(sanitizeRecommendation({ ...base, decision: 'move', moveTo: '2026-12-03' }, { today: '2026-12-01', planned, freeDays: ['2026-12-03'] }).moveTo, '2026-12-03');
  // Rest day: advice only.
  assert.equal(sanitizeRecommendation({ ...base, decision: 'rest' }, { today: '2026-12-01', freeDays: [] }).decision, 'keep');
});

test('apply moves the session and undo restores it', () => {
  const runner = createAccount({ name: 'Rec Test', email: `rec-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  const now = new Date().toISOString();
  run(`INSERT INTO workouts (id, runner_id, date, kind, title, distance_m, updated_at) VALUES ('w1', ?, '2026-12-01', 'intervals', '6 × 800 m', 10000, ?)`, runner.id, now);
  const rec = { decision: 'move', headline: 'Slept 5 h: intervals on Thursday.', reason: 'r', todayWorkout: { kind: 'recovery', title: 'Recovery run', distanceKm: 5, paceSPerKm: 400, notes: 'Easy.' }, moveTo: '2026-12-03' };
  run(`INSERT INTO daily_recommendations (runner_id, date, language, data, status, created_at) VALUES (?, '2026-12-01', 'en', ?, 'suggested', ?)`, runner.id, JSON.stringify(rec), now);

  applyRecommendation(runner.id, '2026-12-01', 'auto_applied');
  const today = get<{ kind: string; distance_m: number }>(`SELECT kind, distance_m FROM workouts WHERE runner_id = ? AND date = '2026-12-01'`, runner.id);
  const thu = get<{ title: string }>(`SELECT title FROM workouts WHERE runner_id = ? AND date = '2026-12-03'`, runner.id);
  assert.equal(today?.kind, 'recovery');
  assert.equal(today?.distance_m, 5000);
  assert.equal(thu?.title, '6 × 800 m');
  assert.throws(() => applyRecommendation(runner.id, '2026-12-01', 'applied'), /already handled/);

  undoRecommendation(runner.id, '2026-12-01');
  assert.equal(get<{ kind: string }>(`SELECT kind FROM workouts WHERE runner_id = ? AND date = '2026-12-01'`, runner.id)?.kind, 'intervals');
  assert.equal(get(`SELECT 1 FROM workouts WHERE runner_id = ? AND date = '2026-12-03'`, runner.id), undefined);
});

test('subscription: test mode, Stripe events and signature check', () => {
  const runner = createAccount({ name: 'Sub Test', email: `sub-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  assert.equal(hasRunnTrainer(runner), false);
  startTestSubscription(runner);
  assert.equal(hasRunnTrainer(runner), true);
  cancelTestSubscription(runner);
  assert.equal(hasRunnTrainer(runner), false);

  handleStripeEvent({ type: 'checkout.session.completed', data: { object: { client_reference_id: runner.id, customer: 'cus_1', subscription: 'sub_1' } } });
  assert.equal(hasRunnTrainer(runner), true);
  handleStripeEvent({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', current_period_end: Math.floor(Date.now() / 1000) - 60 } } });
  assert.equal(hasRunnTrainer(runner), false, 'access ends with the paid period');

  const payload = Buffer.from('{"id":"evt_1"}');
  const ts = Math.floor(Date.now() / 1000);
  const sig = createHmac('sha256', 'whsec_test').update(`${ts}.`).update(payload).digest('hex');
  assert.equal(verifyStripeSignature(payload, `t=${ts},v1=${sig}`, 'whsec_test'), true);
  assert.equal(verifyStripeSignature(payload, `t=${ts},v1=${sig}`, 'whsec_other'), false);
  assert.equal(verifyStripeSignature(payload, `t=${ts - 3600},v1=${sig}`, 'whsec_test'), false, 'old signatures are rejected');
});

test('RUNN_TRAINER_FREE gives every runner the Runn trainer, not trainers', () => {
  const runner = createAccount({ name: 'Beta Runner', email: `beta-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  const trainer = createAccount({ name: 'Beta Trainer', email: `beta-t-${Date.now()}@example.com`, role: 'trainer', password: 'password1' });
  assert.equal(hasRunnTrainer(runner), false);
  process.env.RUNN_TRAINER_FREE = '1';
  try {
    assert.equal(hasRunnTrainer(runner), true);
    assert.equal(hasRunnTrainer(trainer), false);
    const info = subscriptionInfo(runner);
    assert.equal(info.provider, 'beta');
    assert.equal(info.active, true);
  } finally {
    delete process.env.RUNN_TRAINER_FREE;
  }
  assert.equal(hasRunnTrainer(runner), false);
});

test('new runners get one free month of the Runn trainer', async () => {
  const { startTrial, trialAvailable, hasRunnTrainer: has } = await import('./subscription.ts');
  const r = createAccount({ name: 'Trial Runner', email: `trial-${Date.now()}@example.com`, role: 'runner', password: 'password1' });
  assert.equal(trialAvailable(r), true);
  startTrial(r);
  assert.equal(has(r), true);
  assert.equal(trialAvailable(r), false, 'only once');
  run("UPDATE subscriptions SET current_period_end = ? WHERE user_id = ?", new Date(Date.now() - 1000).toISOString(), r.id);
  assert.equal(has(r), false, 'ends after 30 days');
});
