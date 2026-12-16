// One Anthropic account for the whole app: the Runn trainer's key lives only in the server
// environment (ANTHROPIC_API_KEY). Runners never see or supply a key; they pay the subscription.

import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import { HttpError } from './auth.ts';
import { getSetting } from './db.ts';
import { currentLang, t } from './i18n.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { logRequest } from './requestLog.ts';

export const AI_MODEL = 'claude-opus-5-5';

let cached: Anthropic | null = null;

// Counts the HTTP attempts of one askClaude call (the SDK retries 429s, 5xx and timeouts by itself).
const attemptCounter = new AsyncLocalStorage<{ attempts: number }>();
const countingFetch: typeof fetch = (input, init) => {
  const c = attemptCounter.getStore();
  if (c) c.attempts++;
  return fetch(input, init);
};

// Earlier versions let a user save a key in Settings; it is still read as the app's key when the
// environment has none, but nobody can set or change it from the app any more.
const LEGACY_KEY = 'anthropicApiKey';
const apiKey = () => process.env.ANTHROPIC_API_KEY || getSetting<string>(LEGACY_KEY) || null;

export function aiConfigured() {
  return Boolean(apiKey());
}

function client(): Anthropic {
  const key = apiKey();
  if (!key) {
    console.error('[runn-trainer] ANTHROPIC_API_KEY is not set: the Runn trainer cannot run.');
    throw new HttpError(503, t('The Runn trainer is not available right now. Try again later.'));
  }
  // Personal keys (not scoped to a workspace) need the workspace named on every request.
  const workspace = process.env.ANTHROPIC_WORKSPACE_ID;
  cached ??= new Anthropic({ apiKey: key, timeout: 5 * 60 * 1000, fetch: countingFetch, ...(workspace ? { defaultHeaders: { 'anthropic-workspace-id': workspace } } : {}) });
  return cached;
}

/** Text appended to prompts so every text field comes back in the runner's language. */
export function languageNote() {
  return currentLang() === 'lt'
    ? '\n\nWrite every text field in Lithuanian, with natural Lithuanian running terms. Address the runner politely as "jūs".'
    : '\n\nWrite every text field in plain English. Address the runner as "you".';
}

/**
 * One structured Claude call. The response is validated against the Zod schema.
 * Problems on our side (no credit, bad key) are logged for us and shown to the runner as "not available".
 */
export async function askClaude<S extends z.ZodType>(opts: { schema: S; system: string; prompt: string; effort?: 'low' | 'medium' | 'high'; maxTokens?: number; tag: string; userId?: string }): Promise<z.infer<S>> {
  const counter = { attempts: 0 };
  const started = performance.now();
  const effort = opts.effort ?? 'medium';
  const maxTokens = opts.maxTokens ?? 16000;
  const userContent = opts.prompt + languageNote();
  // What the admin request log shows for this call (never the key).
  const log = (e: { ok: boolean; status?: number | null; response?: unknown; error?: string; usage?: { input_tokens?: number | null; output_tokens?: number | null } | null }) =>
    logRequest({
      kind: 'claude',
      service: 'claude',
      operation: opts.tag,
      ...(opts.userId ? { userId: opts.userId } : {}),
      ok: e.ok,
      status: e.status ?? null,
      durationMs: performance.now() - started,
      attempts: Math.max(1, counter.attempts),
      request: { model: AI_MODEL, effort, max_output: maxTokens, system: opts.system, prompt: userContent },
      response: e.response,
      error: e.error ?? null,
      inputTokens: e.usage?.input_tokens ?? null,
      outputTokens: e.usage?.output_tokens ?? null,
    });

  let response;
  try {
    response = await attemptCounter.run(counter, () =>
      client().beta.messages.parse({
        model: AI_MODEL,
        max_tokens: maxTokens,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort, format: betaZodOutputFormat(opts.schema) },
        system: opts.system,
        messages: [{ role: 'user', content: userContent }],
      }),
    );
  } catch (err) {
    const status = err instanceof Anthropic.APIError ? (err.status ?? null) : null;
    const detail = err instanceof Anthropic.APIError ? ((err.error as { error?: { message?: string } } | undefined)?.error?.message ?? err.message) : err instanceof Error ? err.message : String(err);
    log({ ok: false, status, error: detail });
    if (err instanceof HttpError) throw err;
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, t('The Runn trainer is busy right now. Try again in a minute.'));
    if (err instanceof Anthropic.APIConnectionError) throw new HttpError(502, t('Couldn’t reach the Runn trainer. Try again in a moment.'));
    if (err instanceof Anthropic.APIError) {
      console.error(`[runn-trainer:${opts.tag}]`, err.status, detail);
      throw new HttpError(503, t('The Runn trainer is not available right now. Try again later.'));
    }
    throw err;
  }
  const answer = { model: response.model, stop_reason: response.stop_reason, output: response.parsed_output ?? null };
  if (response.stop_reason === 'refusal') {
    log({ ok: false, status: 200, response: answer, usage: response.usage, error: 'refusal' });
    throw new HttpError(422, t('The Runn trainer couldn’t answer this one. Try again.'));
  }
  if (!response.parsed_output) {
    log({ ok: false, status: 200, response: answer, usage: response.usage, error: `no parsed output (${response.stop_reason})` });
    console.error(`[runn-trainer:${opts.tag}] no parsed output`, response.stop_reason);
    throw new HttpError(502, t('The Runn trainer’s answer was incomplete. Try again.'));
  }
  log({ ok: true, status: 200, response: answer, usage: response.usage });
  return response.parsed_output;
}
