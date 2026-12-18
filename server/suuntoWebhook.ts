import express, { Router } from 'express';
import { saveActivities, fromSuunto, type SuuntoRaw } from './activities.ts';
import { parseSuuntoWellness, saveSuuntoWellness, type SuuntoRecoveryEntry, type SuuntoSample, type SuuntoSleepEntry } from './wellness.ts';
import { runnerForSuuntoUser, suuntoApp, suuntoGet, verifySuuntoSignature } from './suunto.ts';
import { logRequest, withLogContext } from './requestLog.ts';

// Suunto pushes new workouts, sleep and Resources here (set this URL and the notification secret in
// the API Zone OAuth settings). It waits only 2 seconds and pauses all notifications for the app
// after too many failures, so the answer comes first and the work happens afterwards.

export interface SuuntoNotification {
  type?: string;
  username?: string;
  workout?: SuuntoRaw;
  samples?: SuuntoSample<unknown>[];
  // Legacy workout notification (form body)
  workoutid?: string;
}

/** Applies one notification. Returns what it did, for the log and tests. */
export async function handleSuuntoNotification(n: SuuntoNotification): Promise<string> {
  const userId = n.username ? runnerForSuuntoUser(n.username) : undefined;
  if (!userId) return 'unknown user';
  return withLogContext({ userId, trigger: 'suunto webhook' }, async () => {
    switch (n.type) {
      case 'WORKOUT_CREATED':
      case undefined: {
        let w = n.workout;
        if (!w?.workoutKey && n.workoutid) w = (await suuntoGet<{ payload?: SuuntoRaw }>(userId, `/v3/workouts/${encodeURIComponent(n.workoutid)}`))?.payload;
        if (!w?.workoutKey || !w.startTime) return 'no workout';
        saveActivities(userId, [fromSuunto(w)]);
        return 'workout saved';
      }
      case 'SUUNTO_247_SLEEP_CREATED':
        return `sleep: ${saveSuuntoWellness(userId, parseSuuntoWellness((n.samples ?? []) as SuuntoSample<SuuntoSleepEntry>[], []))} days`;
      case 'SUUNTO_247_RECOVERY_CREATED':
        return `resources: ${saveSuuntoWellness(userId, parseSuuntoWellness([], (n.samples ?? []) as SuuntoSample<SuuntoRecoveryEntry>[]))} days`;
      default:
        return 'ignored';
    }
  });
}

export function suuntoWebhookRouter() {
  const r = Router();
  r.post('/suunto/webhook', express.raw({ type: () => true, limit: '2mb' }), (req, res) => {
    const secret = suuntoApp()?.webhookSecret;
    if (!secret) return res.status(503).json({ error: 'Suunto webhooks are not configured.' });
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!verifySuuntoSignature(raw, req.header('x-hmac-sha256-signature'), secret)) return res.status(401).json({ error: 'Bad signature.' });
    let n: SuuntoNotification;
    try {
      const text = raw.toString('utf8');
      n = /^\s*[{[]/.test(text) ? (JSON.parse(text) as SuuntoNotification) : (Object.fromEntries(new URLSearchParams(text)) as SuuntoNotification);
    } catch {
      return res.status(400).json({ error: 'Bad body.' });
    }
    res.json({ ok: true });
    const started = performance.now();
    const who = { userId: (n.username && runnerForSuuntoUser(n.username)) || null, trigger: 'suunto webhook' };
    handleSuuntoNotification(n)
      .then((result) => logRequest({ kind: 'sync', service: 'suunto', ...who, operation: `webhook ${n.type ?? 'workout'}`, ok: true, durationMs: performance.now() - started, response: result }))
      .catch((err: unknown) => {
        console.error('[suunto] webhook', err);
        logRequest({ kind: 'sync', service: 'suunto', ...who, operation: `webhook ${n.type ?? 'workout'}`, ok: false, durationMs: performance.now() - started, error: err instanceof Error ? err.message : String(err) });
      });
  });
  return r;
}
