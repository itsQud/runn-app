import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../auth.ts';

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
    throw new HttpError(400, `${field} is required.`);
  }
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be text.`);
  const s = value.trim();
  if (opts.max && s.length > opts.max) throw new HttpError(400, `${field} is too long.`);
  return s;
}

export function num(value: unknown, field: string, opts: { min?: number; max?: number; optional?: boolean } = {}): number | null {
  if (value == null || value === '') {
    if (opts.optional) return null;
    throw new HttpError(400, `${field} is required.`);
  }
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) throw new HttpError(400, `${field} must be a number.`);
  if (opts.min != null && n < opts.min) throw new HttpError(400, `${field} is too small.`);
  if (opts.max != null && n > opts.max) throw new HttpError(400, `${field} is too large.`);
  return n;
}

export const param = (req: Request, name: string) => String(req.params[name]);
