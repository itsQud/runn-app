import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../auth.ts';
import { t } from '../i18n.ts';

type Handler = (req: Request, res: Response) => unknown | Promise<unknown>;

/** Wraps an async handler so thrown errors reach the error middleware. */
export const route = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve()
    .then(() => fn(req, res))
    .catch(next);
};

export function str(value: unknown, field: string, opts: { max?: number; optional?: boolean } = {}): string {
  if (value == null || value === '') {
    if (opts.optional) return '';
    throw new HttpError(400, t('{field} is required.', { field: t(field) }));
  }
  if (typeof value !== 'string') throw new HttpError(400, t('{field} must be text.', { field: t(field) }));
  const s = value.trim();
  if (opts.max && s.length > opts.max) throw new HttpError(400, t('{field} is too long.', { field: t(field) }));
  return s;
}

export function num(value: unknown, field: string, opts: { min?: number; max?: number; optional?: boolean } = {}): number | null {
  if (value == null || value === '') {
    if (opts.optional) return null;
    throw new HttpError(400, t('{field} is required.', { field: t(field) }));
  }
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) throw new HttpError(400, t('{field} must be a number.', { field: t(field) }));
  if (opts.min != null && n < opts.min) throw new HttpError(400, t('{field} is too small.', { field: t(field) }));
  if (opts.max != null && n > opts.max) throw new HttpError(400, t('{field} is too large.', { field: t(field) }));
  return n;
}

export const param = (req: Request, name: string) => String(req.params[name]);
