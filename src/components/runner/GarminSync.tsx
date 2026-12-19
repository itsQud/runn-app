// "Send to Garmin": pushes upcoming planned workouts to the runner's Garmin calendar and shows
// what has changed since the last send.
import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import { api, errorText } from '../../lib/api';
import { formatDate, formatDistance, timeAgo } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { href } from '../../router';
import { stored, t, tn } from '../../i18n/i18n';
import { Card, ErrorNote, Icon } from '../ui';
import { btn } from '../styles';

type Status = 'new' | 'changed' | 'removed' | 'synced';
interface SyncState {
  connected: boolean;
  from: string;
  to: string;
  lastSentAt: string | null;
  counts: Record<Status, number>;
  items: { date: string; status: Status; title: string; kind: string; distanceM?: number; previousTitle?: string }[];
}
interface PushResult {
  created: number;
  updated: number;
  removed: number;
  errors: { date: string; message: string }[];
  status: SyncState;
}

const STATUS_META: Record<Status, { label: () => string; icon: string; cls: string }> = {
  new: { label: () => t('New'), icon: 'add_circle', cls: 'bg-primary-fixed text-on-primary-fixed-variant' },
  changed: { label: () => t('Changed'), icon: 'edit', cls: 'bg-warning-container text-on-warning-container' },
  removed: { label: () => t('Removed'), icon: 'remove_circle', cls: 'bg-error-container text-on-error-container' },
  synced: { label: () => t('On watch'), icon: 'check_circle', cls: 'bg-secondary-container text-on-secondary-container' },
};

export function GarminSyncCard({ planVersion = 0 }: { planVersion?: number }) {
  const me = useMe();
  const state = useApi<SyncState>(`/api/runners/${me.id}/garmin/plan-sync?v=${planVersion}`);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();

  const s = state.data;
  if (!s) return state.error ? <ErrorNote message={state.error} onRetry={state.reload} /> : null;

  const pending = s.counts.new + s.counts.changed + s.counts.removed;

  const send = async () => {
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const r = await api<PushResult>(`/api/runners/${me.id}/garmin/plan-sync`, { method: 'POST' });
      state.setData(r.status);
      const done = r.created + r.updated + r.removed;
      setNotice(done ? tn(done, 'Sent {n} change to Garmin.', 'Sent {n} changes to Garmin.') : t('Garmin was already up to date.'));
      if (r.errors.length) setError(t('Some days could not be sent: {days}', { days: r.errors.map((e) => `${formatDate(e.date)} (${e.message})`).join('; ') }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (!s.connected)
    return (
      <Card className="p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <span className="w-11 h-11 rounded-xl bg-surface-container flex items-center justify-center text-primary">
          <Icon name="watch" />
        </span>
        <div className="flex-1">
          <p className="font-headline text-on-surface">{t('Send your plan to your Garmin watch')}</p>
          <p className="text-sm font-body text-on-surface-variant">{t('Connect Garmin and your planned workouts appear in Garmin Connect and on your watch.')}</p>
        </div>
        <a href={href.dataSources} className={btn.secondary}>
          {t('Connect Garmin')}
        </a>
      </Card>
    );

  return (
    <Card className="p-5">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <span className={`w-11 h-11 rounded-xl flex items-center justify-center ${pending ? 'bg-warning-container text-on-warning-container' : 'bg-secondary-container text-on-secondary-container'}`}>
          <Icon name={pending ? 'sync_problem' : 'watch'} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="font-headline text-on-surface">
            {pending ? tn(pending, '{n} change since the last send to Garmin', '{n} changes since the last send to Garmin') : t('Garmin is up to date')}
          </p>
          <p className="text-sm font-label text-on-surface-variant">
            {[
              s.counts.new && tn(s.counts.new, '{n} new', '{n} new'),
              s.counts.changed && tn(s.counts.changed, '{n} changed', '{n} changed'),
              s.counts.removed && tn(s.counts.removed, '{n} removed', '{n} removed'),
              s.counts.synced && tn(s.counts.synced, '{n} on your watch', '{n} on your watch'),
            ]
              .filter(Boolean)
              .join(' · ') || t('No planned workouts in the next 6 weeks.')}
            {' · '}
            {s.lastSentAt ? t('last sent {ago}', { ago: timeAgo(s.lastSentAt) }) : t('never sent')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {s.items.length > 0 && (
            <button type="button" className={btn.ghost} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {open ? t('Hide details') : t('Show details')}
            </button>
          )}
          <button type="button" className={btn.primary} disabled={busy || !pending} onClick={() => void send()}>
            <Icon name="send_to_mobile" className="text-base" />
            {busy ? t('Sending…') : t('Send to Garmin')}
          </button>
        </div>
      </div>

      {open && (
        <ul className="mt-4 divide-y divide-outline-variant/20 rounded-xl border border-outline-variant/30">
          {s.items.map((i) => {
            const m = STATUS_META[i.status];
            return (
              <li key={`${i.date}-${i.status}`} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className="w-24 text-xs font-label text-on-surface-variant">{formatDate(i.date)}</span>
                <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-label font-semibold ${m.cls}`}>
                  <Icon name={m.icon} className="text-sm" /> {m.label()}
                </span>
                <span className={`flex-1 min-w-0 text-sm font-label ${i.status === 'removed' ? 'line-through text-on-surface-variant' : 'text-on-surface'}`}>
                  {stored(i.title)}
                  {i.distanceM != null && i.status !== 'removed' && <span className="text-on-surface-variant"> · {formatDistance(i.distanceM, me.units)}</span>}
                  {i.status === 'changed' && i.previousTitle && i.previousTitle !== i.title && (
                    <span className="text-on-surface-variant"> · {t('was {title}', { title: stored(i.previousTitle) })}</span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm font-label text-secondary flex items-center gap-1.5">
          <Icon name="check_circle" className="text-base" filled /> {notice}
        </p>
      )}
      <div className="mt-3">
        <ErrorNote message={error} />
      </div>
    </Card>
  );
}
