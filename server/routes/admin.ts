import { Router } from 'express';
import { HttpError, requireAdmin, requireUser, userFromRequest, type User, USER_COLUMNS } from '../auth.ts';
import { get, run } from '../db.ts';
import { adminStats, createGroup, deleteGroup, listGroups, listUsers, recordVisit, setGroupSections, setUserGroups } from '../admin.ts';
import { adminSetRunnTrainer } from '../subscription.ts';
import { getIntensity, resetIntensity, saveIntensity } from '../trainerSettings.ts';
import { t } from '../i18n.ts';
import { listRequestLog, requestLogEntry, requestLogSummary, type LogKind } from '../requestLog.ts';
import { param, route, str } from './util.ts';
import { versionInfo } from '../version.ts';

export const adminRouter = Router();

// Anyone (signed in or not) opening the app counts as a visitor; nothing identifying is stored.
adminRouter.post(
  '/visit',
  route((req, res) => {
    recordVisit(req.ip ?? '', String(req.headers['user-agent'] ?? ''), Boolean(userFromRequest(req)));
    res.status(204).end();
  }),
);

adminRouter.use('/admin', requireUser, requireAdmin);

adminRouter.get('/admin/version', route((_req, res) => res.json(versionInfo())));
adminRouter.get('/admin/stats', route((_req, res) => res.json(adminStats())));
adminRouter.get('/admin/users', route((_req, res) => res.json({ users: listUsers(), groups: listGroups() })));
adminRouter.get('/admin/groups', route((_req, res) => res.json({ groups: listGroups() })));

adminRouter.post(
  '/admin/groups',
  route((req, res) => {
    const name = str(req.body?.name, 'Name', { max: 60 });
    res.status(201).json({ id: createGroup(name), groups: listGroups() });
  }),
);

adminRouter.delete(
  '/admin/groups/:id',
  route((req, res) => {
    deleteGroup(param(req, 'id'));
    res.json({ groups: listGroups() });
  }),
);

adminRouter.put(
  '/admin/groups/:id/sections',
  route((req, res) => {
    const sections = req.body?.sections;
    if (!sections || typeof sections !== 'object') throw new HttpError(400, t('Nothing to save.'));
    setGroupSections(param(req, 'id'), Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, Boolean(v)])));
    res.json({ groups: listGroups() });
  }),
);

function targetUser(id: string) {
  const u = get<User>(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`, id);
  if (!u) throw new HttpError(404, t('Not found.'));
  return u;
}

adminRouter.put(
  '/admin/users/:id/groups',
  route((req, res) => {
    const u = targetUser(param(req, 'id'));
    const ids = Array.isArray(req.body?.groupIds) ? (req.body.groupIds as unknown[]).filter((x): x is string => typeof x === 'string') : [];
    setUserGroups(u.id, ids);
    res.json({ users: listUsers(), groups: listGroups() });
  }),
);

adminRouter.put(
  '/admin/users/:id/admin',
  route((req, res) => {
    const u = targetUser(param(req, 'id'));
    if (u.id === req.user!.id && !req.body?.isAdmin) throw new HttpError(400, t('You can’t remove your own admin rights.'));
    run('UPDATE users SET is_admin = ? WHERE id = ?', req.body?.isAdmin ? 1 : 0, u.id);
    res.json({ users: listUsers(), groups: listGroups() });
  }),
);

adminRouter.put(
  '/admin/users/:id/runn-trainer',
  route((req, res) => {
    const u = targetUser(param(req, 'id'));
    if (u.role !== 'runner') throw new HttpError(400, t('Only runners can have the Runn trainer.'));
    const until = typeof req.body?.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.body.until) ? (req.body.until as string) : null;
    adminSetRunnTrainer(u.id, Boolean(req.body?.active), until);
    res.json({ users: listUsers(), groups: listGroups() });
  }),
);

adminRouter.get('/admin/trainer-settings', route((_req, res) => res.json({ levels: getIntensity() })));
adminRouter.put('/admin/trainer-settings', route((req, res) => res.json({ levels: saveIntensity(req.body?.levels) })));
adminRouter.delete('/admin/trainer-settings', route((_req, res) => res.json({ levels: resetIntensity() })));

// Request log: Garmin/Strava sync requests and Claude calls, with what came back and the retries.
const logKind = (v: unknown): LogKind => (v === 'claude' ? 'claude' : 'sync');
adminRouter.get(
  '/admin/logs',
  route((req, res) => {
    const q = req.query;
    const days = [1, 7, 30].includes(Number(q.days)) ? Number(q.days) : 7;
    const kind = logKind(q.kind);
    res.json({
      ...listRequestLog({
        kind,
        errorsOnly: q.errors === '1',
        userId: typeof q.user === 'string' && q.user ? q.user : undefined,
        before: Number(q.before) || undefined,
        limit: Number(q.limit) || 100,
      }),
      summary: requestLogSummary(kind, days),
    });
  }),
);
adminRouter.get(
  '/admin/logs/:id',
  route((req, res) => {
    const entry = requestLogEntry(Number(param(req, 'id')));
    if (!entry) throw new HttpError(404, t('Not found.'));
    res.json(entry);
  }),
);
