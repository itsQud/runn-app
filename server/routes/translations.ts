import { Router } from 'express';
import { HttpError, requireAdmin, requireUser } from '../auth.ts';
import { t } from '../i18n.ts';
import { overrides, saveOverride } from '../translations.ts';
import { route } from './util.ts';

export const translationsRouter = Router();

// Public: the app loads these on start so admin edits show for everyone.
translationsRouter.get('/translations', route((_req, res) => res.json(overrides())));

translationsRouter.put(
  '/admin/translations',
  requireUser,
  requireAdmin,
  route((req, res) => {
    const scope = req.body?.scope === 'server' ? 'server' : req.body?.scope === 'app' ? 'app' : null;
    const key = typeof req.body?.key === 'string' ? (req.body.key as string) : '';
    if (!scope || !key) throw new HttpError(400, t('Nothing to save.'));
    if (!saveOverride(scope, key, req.body?.value ?? null)) throw new HttpError(400, t('The translation can’t be empty.'));
    res.json(overrides());
  }),
);
