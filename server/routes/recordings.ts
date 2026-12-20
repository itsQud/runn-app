import express, { Router, type ErrorRequestHandler, type RequestHandler } from 'express';
import { z } from 'zod';
import { HttpError, requireRole, requireUser } from '../auth.ts';
import { all, get, run, tx } from '../db.ts';
import { recordedRunSummary } from '../adaptiveCoach/recordedRunSummary.ts';
import { param, route } from './util.ts';

const DAY_MS = 86_400_000;
const MIN_TIMESTAMP = Date.UTC(2020, 0, 1);
const CLOCK_TOLERANCE_MS = 60_000;
const PAGE_SIZE = 40;
const MAX_RECORDINGS = 1_000;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const idSchema = z.string().regex(uuidPattern).transform(id => id.toLowerCase());
const timestamp = z.number().int().min(MIN_TIMESTAMP);
const point = z.strictObject({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  t: timestamp,
  accuracy: z.number().gt(0).max(500),
  altitude: z.number().min(-12_000).max(10_000).optional(),
  breakBefore: z.boolean().optional(),
});
const recording = z.strictObject({
  id: idSchema,
  sport: z.enum(['run', 'walk']),
  startedAt: timestamp,
  startedOffsetMinutes: z.number().int().min(-840).max(840).optional(),
  activeMs: z.number().int().gt(0).max(DAY_MS),
  points: z.array(point).min(2).max(16_000),
});
type Recording = z.infer<typeof recording>;
type Summary = Omit<Recording, 'points'|'startedOffsetMinutes'> & { pointCount: number };
type Stored = Summary & { pointsJson: string };
const columns = 'id, sport, started_at AS startedAt, active_ms AS activeMs, point_count AS pointCount';
const invalid = () => new HttpError(400, 'Invalid GPS recording.');
const notFound = () => new HttpError(404, 'Recording not found.');
const matchRequestOwner:RequestHandler=(req,res,next)=>{
  const expected=req.get('x-runn-recording-owner');
  if(expected!==undefined&&expected!==req.user!.id){
    res.status(403).json({error:'Recording account changed.'});
    return;
  }
  next();
};
const ownerGuards = [requireUser, requireRole('runner'), matchRequestOwner];

function validRecording(value: unknown, now: number): Recording {
  const result = recording.safeParse(value);
  if (!result.success) throw invalid();
  const r = result.data;
  if (r.startedAt + r.activeMs > now + CLOCK_TOLERANCE_MS) throw invalid();
  let prev = r.startedAt - 1;
  for (const p of r.points) {
    if (p.t <= prev || p.t > Math.min(r.startedAt + DAY_MS, now + CLOCK_TOLERANCE_MS)) throw invalid();
    prev = p.t;
  }
  return r;
}

function readId(value: string) {
  const result = idSchema.safeParse(value);
  if (!result.success) throw notFound();
  return result.data;
}

export const recordingsRouter = Router();
// Keep raw coordinates out of intermediary caches, and require the actual
// runner's session rather than the trainer/admin/runner dashboards.
recordingsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});

recordingsRouter.get('/', ...ownerGuards, route((req, res) => {
  const owner = req.user!.id;
  const before = req.query.before;
  let rows: Summary[];
  if (before === undefined) {
    rows = all<Summary>(`SELECT ${columns} FROM activity_recordings
      WHERE owner_id = ? ORDER BY started_at DESC, id DESC LIMIT ?`, owner, PAGE_SIZE + 1);
  } else {
    if (typeof before !== 'string') throw invalid();
    const [ts, id, ...extra] = before.split(':');
    if (!ts || !id || extra.length || !/^\d{13}$/.test(ts) || !uuidPattern.test(id)) throw invalid();
    rows = all<Summary>(`SELECT ${columns} FROM activity_recordings
      WHERE owner_id = ? AND (started_at, id) < (?, ?) ORDER BY started_at DESC, id DESC LIMIT ?`,
      owner, Number(ts), id.toLowerCase(), PAGE_SIZE + 1);
  }
  const recordings = rows.slice(0, PAGE_SIZE);
  const last = recordings.at(-1);
  res.json({ recordings, ...(last && rows.length > PAGE_SIZE ? { next: `${last.startedAt}:${last.id}` } : {}) });
}));

recordingsRouter.get('/:id', ...ownerGuards, route((req, res) => {
  const row = get<Stored>(`SELECT ${columns}, points_json AS pointsJson FROM activity_recordings
    WHERE owner_id = ? AND id = ?`, req.user!.id, readId(param(req, 'id')));
  if (!row) throw notFound();
  const { id, sport, startedAt, activeMs, pointsJson } = row;
  res.json({ recording: { id, sport, startedAt, activeMs, points: JSON.parse(pointsJson) } });
}));

// This is the only upload endpoint allowed more than the default app-wide
// 200kb, and only after authentication. Never log the body or a parser error:
// body-parser errors can carry the caller's raw request, including the route.
recordingsRouter.post('/', ...ownerGuards, express.json({ limit: '2500kb', inflate: false }), route((req, res) => {
  const owner = req.user!.id;
  const savedAt=Date.now();
  const recording=validRecording(req.body,savedAt);
  const { id, sport, startedAt, activeMs, points } = recording;
  const pointsJson = JSON.stringify(points);
  const created = tx(() => {
    const row = get<Stored>(`SELECT ${columns}, points_json AS pointsJson FROM activity_recordings
      WHERE owner_id = ? AND id = ?`, owner, id);
    if (row) {
      if (row.sport !== sport || row.startedAt !== startedAt || row.activeMs !== activeMs || row.pointsJson !== pointsJson) {
        throw new HttpError(409, 'Recording ID already exists.');
      }
      return false;
    }
    const count = get<{ n: number }>('SELECT count(*) AS n FROM activity_recordings WHERE owner_id = ?', owner);
    if (count && count.n >= MAX_RECORDINGS) throw new HttpError(409, 'Recording limit reached.');
    run(`INSERT INTO activity_recordings (owner_id, id, sport, started_at, active_ms, point_count, points_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)`, owner, id, sport, startedAt, activeMs, points.length, pointsJson);
    const summary=recordedRunSummary(recording);
    if(summary&&summary.observedThrough<=savedAt)run(`
      INSERT INTO activity_recording_load (owner_id,id,day,started_at,observed_through,saved_at,seconds,distance_m)
      VALUES (?,?,?,?,?,?,?,?)`,owner,id,summary.day,summary.startedAt,summary.observedThrough,savedAt,summary.seconds,summary.distanceM);
    return true;
  });
  res.status(created ? 201 : 200).json({ id });
}));

recordingsRouter.delete('/:id', ...ownerGuards, route((req, res) => {
  const deleted = run('DELETE FROM activity_recordings WHERE owner_id = ? AND id = ?', req.user!.id, readId(param(req, 'id')));
  if (!deleted.changes) throw notFound();
  res.sendStatus(204);
}));

const safeError: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  const status = (err as { status?: unknown } | null)?.status;
  if (status === 413) res.status(413).json({ error: 'Recording upload is too large.' });
  else if (status === 415) res.status(415).json({ error: 'Unsupported recording upload format.' });
  else if (status === 400) res.status(400).json({ error: 'Invalid GPS recording.' });
  else {
    console.error('[recordings] Recording operation failed.');
    res.status(500).json({ error: 'Recording operation failed.' });
  }
};
recordingsRouter.use(safeError);
