// Request log for the admin: every call to Garmin and Strava during a sync, and every Claude call
// the Runn trainer makes, with what was asked, what came back and how many times it was tried.
//
//   kind 'sync'   – one row per HTTP call to Garmin or Strava. `retry` says which background retry
//                   of the sleep and HRV import it belonged to (0 = the sync itself); a summary row
//                   ("Sleep & HRV retries") records how many retries a morning took in all.
//   kind 'claude' – one row per askClaude call. `attempts` counts the HTTP attempts the Anthropic
//                   SDK made (1 = answered first time; more = the SDK retried on 429/5xx/timeouts).
//
// Secrets never reach the log: values under keys that look like tokens, passwords, keys or cookies
// are replaced, as are bearer tokens and token-like query parameters. Bodies are cut to a size limit.
// Rows older than RUNN_REQUEST_LOG_DAYS (30) are deleted, and at most RUNN_REQUEST_LOG_MAX (20000) kept.

import { AsyncLocalStorage } from 'node:async_hooks';
import { all, get, run } from './db.ts';

run(`CREATE TABLE IF NOT EXISTS request_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  kind TEXT NOT NULL,
  service TEXT NOT NULL,
  operation TEXT NOT NULL,
  user_id TEXT,
  trigger TEXT,
  retry INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 1,
  ok INTEGER NOT NULL,
  status INTEGER,
  duration_ms INTEGER,
  request TEXT,
  response TEXT,
  error TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER
)`);
run('CREATE INDEX IF NOT EXISTS request_log_kind_id ON request_log (kind, id)');
run('CREATE INDEX IF NOT EXISTS request_log_at ON request_log (at)');

export type LogKind = 'sync' | 'claude';

// ---------- Context: who and what a request belongs to ----------

export interface LogContext {
  userId?: string;
  /** What started the work: 'manual', 'daily', 'wellness-retry'… */
  trigger?: string;
  /** Which retry of the job this is (0 = first run). */
  retry?: number;
}

const context = new AsyncLocalStorage<LogContext>();

/** Runs fn with these details added to every request it logs (nested calls add to the outer ones). */
export function withLogContext<T>(ctx: LogContext, fn: () => T): T {
  return context.run({ ...context.getStore(), ...ctx }, fn);
}

export const logContext = (): LogContext => context.getStore() ?? {};

// ---------- Redaction ----------

const SECRET_KEY = /(token|secret|password|passwd|authori[sz]ation|api[-_]?key|cookie|^session$|sessionid|signature|ticket|verifier|^code$|credential|mfa)/i;
const MAX_TEXT = Number(process.env.RUNN_REQUEST_LOG_TEXT ?? 20000);

/** Replaces secrets in a string: bearer tokens, token-like query parameters and JSON fields. */
export function redactText(s: string): string {
  return s
    .replace(/(Bearer|Basic|OAuth)\s+[^\s"',]+/gi, '$1 [redacted]')
    .replace(/([?&;]\s*[\w-]*(?:token|secret|password|key|code|ticket|signature|verifier)[\w-]*=)[^&\s"';]+/gi, '$1[redacted]')
    .replace(/("[\w-]*(?:token|secret|password|api[-_]?key|cookie|signature|ticket|verifier)[\w-]*"\s*:\s*)"(?:\\.|[^"\\])*"/gi, '$1"[redacted]"')
    .replace(/sk-ant-[\w-]+/g, '[redacted]');
}

/** A copy of value with secret-looking fields replaced. */
export function redact(value: unknown, depth = 0): unknown {
  if (value == null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return redactText(value);
  if (depth > 12) return '[…]';
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, SECRET_KEY.test(k) && !/tokens$/i.test(k) && v != null && typeof v !== 'boolean' ? '[redacted]' : redact(v, depth + 1)]));
  }
  return String(value);
}

/** Redacted text for storage: objects become JSON, JSON strings are parsed first; long text is cut. */
export function forLog(value: unknown, max = MAX_TEXT): string | null {
  if (value === undefined || value === null || value === '') return null;
  let v = value;
  if (typeof v === 'string') {
    const s = v.trim();
    if ((s.startsWith('{') || s.startsWith('[')) && s.length < 2_000_000) {
      try {
        v = JSON.parse(s);
      } catch {
        /* not JSON: keep the text */
      }
    }
  }
  const text = typeof v === 'string' ? redactText(v) : JSON.stringify(redact(v), null, 1);
  return text.length > max ? `${text.slice(0, max)}\n… (${text.length - max} more characters cut)` : text;
}

// ---------- Writing ----------

export interface LogEntry {
  kind: LogKind;
  service: string;
  operation: string;
  ok: boolean;
  status?: number | null;
  durationMs?: number | null;
  attempts?: number;
  request?: unknown;
  response?: unknown;
  error?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  /** Overrides the context. */
  userId?: string | null;
  trigger?: string | null;
  retry?: number;
}

const KEEP_DAYS = Number(process.env.RUNN_REQUEST_LOG_DAYS ?? 30);
const KEEP_ROWS = Number(process.env.RUNN_REQUEST_LOG_MAX ?? 20000);
let writes = 0;

export function pruneRequestLog() {
  run('DELETE FROM request_log WHERE at < ?', new Date(Date.now() - KEEP_DAYS * 86400_000).toISOString());
  const edge = get<{ id: number }>('SELECT id FROM request_log ORDER BY id DESC LIMIT 1 OFFSET ?', KEEP_ROWS);
  if (edge) run('DELETE FROM request_log WHERE id <= ?', edge.id);
}

/** Saves one entry. Never throws: logging must not break a sync or a Claude call. */
export function logRequest(e: LogEntry) {
  try {
    const ctx = logContext();
    run(
      `INSERT INTO request_log (at, kind, service, operation, user_id, trigger, retry, attempts, ok, status, duration_ms, request, response, error, input_tokens, output_tokens)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      new Date().toISOString(),
      e.kind,
      e.service,
      redactText(e.operation).slice(0, 300),
      e.userId !== undefined ? e.userId : (ctx.userId ?? null),
      e.trigger !== undefined ? e.trigger : (ctx.trigger ?? null),
      e.retry ?? ctx.retry ?? 0,
      e.attempts ?? 1,
      e.ok ? 1 : 0,
      e.status ?? null,
      e.durationMs == null ? null : Math.round(e.durationMs),
      forLog(e.request),
      forLog(e.response),
      e.error ? redactText(e.error).slice(0, 2000) : null,
      e.inputTokens ?? null,
      e.outputTokens ?? null,
    );
    if (++writes % 200 === 0) pruneRequestLog();
  } catch (err) {
    console.error('[request-log]', err instanceof Error ? err.message : err);
  }
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * fetch() for Garmin and Strava that logs the call: method, path (secrets redacted), request body,
 * status, response body and time. `init` may be a function, so that failing to get a fresh access
 * token is logged as a failed call too. Returns the response and its body text.
 */
export async function loggedFetch(
  service: string,
  url: string,
  init: RequestInit | (() => Promise<RequestInit>) = {},
  opts: { logBody?: unknown; logResponse?: boolean } = {},
): Promise<{ res: Response; text: string }> {
  const started = performance.now();
  const u = new URL(url);
  let method = 'GET';
  const base = { kind: 'sync' as const, service, request: service === 'garmin' ? undefined : opts.logBody };
  try {
    const options = typeof init === 'function' ? await init() : init;
    method = options.method ?? 'GET';
    const res = await fetch(url, options);
    const text = await res.text();
    // Garmin responses can contain private health/workout details. Keep status only.
    const keepResponse = service !== 'garmin';
    logRequest({
      ...base,
      operation: `${method} ${u.pathname}${u.search}`,
      ok: res.ok,
      status: res.status,
      durationMs: performance.now() - started,
      response: !keepResponse ? null : opts.logResponse === false ? (res.ok ? null : text) : text,
      error: res.ok ? null : `HTTP ${res.status}`,
    });
    return { res, text };
  } catch (err) {
    logRequest({ ...base, operation: `${method} ${u.pathname}${u.search}`, ok: false, durationMs: performance.now() - started, error: service === 'garmin' ? 'Garmin request or legacy token refresh failed before a status was received' : errorMessage(err) });
    throw err;
  }
}

// ---------- Reading (admin) ----------

interface Row {
  id: number;
  at: string;
  kind: LogKind;
  service: string;
  operation: string;
  user_id: string | null;
  user_name: string | null;
  trigger: string | null;
  retry: number;
  attempts: number;
  ok: number;
  status: number | null;
  duration_ms: number | null;
  request: string | null;
  response: string | null;
  error: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
}

const shape = (r: Row) => ({
  id: r.id,
  at: r.at,
  kind: r.kind,
  service: r.service,
  operation: r.operation,
  user: r.user_id ? { id: r.user_id, name: r.user_name ?? r.user_id } : null,
  trigger: r.trigger,
  retry: r.retry,
  attempts: r.attempts,
  ok: Boolean(r.ok),
  status: r.status,
  durationMs: r.duration_ms,
  error: r.error,
  inputTokens: r.input_tokens,
  outputTokens: r.output_tokens,
});

export interface LogFilter {
  kind: LogKind;
  errorsOnly?: boolean;
  userId?: string;
  before?: number;
  limit?: number;
}

/** Newest entries first, without the full bodies (those come one at a time from requestLogEntry). */
export function listRequestLog(f: LogFilter) {
  const where = ['l.kind = ?'];
  const params: (string | number)[] = [f.kind];
  if (f.errorsOnly) where.push('l.ok = 0');
  if (f.userId) {
    where.push('l.user_id = ?');
    params.push(f.userId);
  }
  if (f.before) {
    where.push('l.id < ?');
    params.push(f.before);
  }
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 500);
  const rows = all<Row>(
    `SELECT l.id, l.at, l.kind, l.service, l.operation, l.user_id, u.name AS user_name, l.trigger, l.retry, l.attempts, l.ok, l.status, l.duration_ms,
            NULL AS request, substr(l.response, 1, 400) AS response, l.error, l.input_tokens, l.output_tokens
       FROM request_log l LEFT JOIN users u ON u.id = l.user_id
      WHERE ${where.join(' AND ')} ORDER BY l.id DESC LIMIT ?`,
    ...params,
    limit + 1,
  );
  return { entries: rows.slice(0, limit).map((r) => ({ ...shape(r), responsePreview: r.response ? r.response.replace(/\s+/g, ' ').slice(0, 160) : null })), more: rows.length > limit };
}

export function requestLogEntry(id: number) {
  const r = get<Row>('SELECT l.*, u.name AS user_name FROM request_log l LEFT JOIN users u ON u.id = l.user_id WHERE l.id = ?', id);
  return r ? { ...shape(r), request: r.request, response: r.response } : null;
}

/** Garmin paths carry dates and ids: group them so "GET /wellness-service/…/2026-12-16" counts as one kind of request. */
export const operationGroup = (op: string) =>
  op
    .replace(/\?.*$/, '')
    .replace(/\d{4}-\d{2}-\d{2}/g, '{date}')
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '/{id}')
    .replace(/\/\d+(?=\/|$)/g, '/{id}');

/** Per kind of request over the last `days` days: how many, how many failed, retries, time and tokens. */
export function requestLogSummary(kind: LogKind, days = 7) {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const rows = all<{ service: string; operation: string; ok: number; retry: number; attempts: number; duration_ms: number | null; input_tokens: number | null; output_tokens: number | null; at: string }>(
    'SELECT service, operation, ok, retry, attempts, duration_ms, input_tokens, output_tokens, at FROM request_log WHERE kind = ? AND at >= ?',
    kind,
    since,
  );
  const groups = new Map<string, { service: string; operation: string; calls: number; errors: number; retried: number; extraAttempts: number; totalMs: number; timed: number; inputTokens: number; outputTokens: number; lastAt: string }>();
  for (const r of rows) {
    const op = kind === 'sync' ? operationGroup(r.operation) : r.operation;
    const key = `${r.service} ${op}`;
    const g = groups.get(key) ?? { service: r.service, operation: op, calls: 0, errors: 0, retried: 0, extraAttempts: 0, totalMs: 0, timed: 0, inputTokens: 0, outputTokens: 0, lastAt: r.at };
    g.calls++;
    if (!r.ok) g.errors++;
    if (r.retry > 0 || r.attempts > 1) g.retried++;
    g.extraAttempts += Math.max(0, r.attempts - 1);
    if (r.duration_ms != null) {
      g.totalMs += r.duration_ms;
      g.timed++;
    }
    g.inputTokens += r.input_tokens ?? 0;
    g.outputTokens += r.output_tokens ?? 0;
    if (r.at > g.lastAt) g.lastAt = r.at;
    groups.set(key, g);
  }
  return {
    days,
    total: rows.length,
    errors: rows.filter((r) => !r.ok).length,
    rows: [...groups.values()]
      .sort((a, b) => b.calls - a.calls)
      .map(({ totalMs, timed, ...g }) => ({ ...g, avgMs: timed ? Math.round(totalMs / timed) : null })),
  };
}
