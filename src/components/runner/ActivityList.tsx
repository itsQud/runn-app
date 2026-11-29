import { useState, type ReactNode } from 'react';
import { useMe } from '../../auth/AuthContext';
import type { LabeledActivity, Source } from '../../lib/api';
import { formatDate, formatDistance, formatDuration, formatPace } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { Card, EmptyState, ErrorNote, Icon, Loading } from '../ui';
import { btn } from '../styles';
import { ActivityLabelPill } from './status';
import { typeIcon } from './statusMeta';
import { ActivityDrawer } from './ActivityDrawer';
import { stored, t, tMaybe, tn } from '../../i18n/i18n';

const SOURCE_LABEL: Record<Source, string> = { garmin: 'Garmin', strava: 'Strava' };

function Metric({ label, value }: { label: string; value?: string | false }) {
  if (!value) return null;
  return (
    <div>
      <dt className="text-[11px] font-label text-on-surface-variant">{label}</dt>
      <dd className="font-headline text-on-surface whitespace-nowrap">{value}</dd>
    </div>
  );
}

export function ActivityCard({ a, onOpen }: { a: LabeledActivity; onOpen?: () => void }) {
  const me = useMe();
  const u = me.units;
  return (
    <Card as="li" className={`relative p-4 md:p-5 ${onOpen ? 'transition-colors hover:border-primary/40 hover:bg-primary-fixed/10' : ''}`}>
      {onOpen && (
        // Stretched button: the whole card opens the details, without nesting content inside a button.
        <button type="button" onClick={onOpen} className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-2 focus-visible:outline-primary" aria-label={t('Open details: {name}', { name: stored(a.name) })} />
      )}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-11 h-11 flex-shrink-0 rounded-full bg-surface-container flex items-center justify-center text-primary">
            <Icon name={typeIcon(a.type)} />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-label text-on-surface-variant">
              {formatDate(a.date)} · {a.start.slice(11, 16)} · {tMaybe(a.type)}
            </p>
            <h3 className="font-headline text-lg text-on-surface leading-snug break-words">{stored(a.name)}</h3>
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {a.sources.map((s) => (
                <span key={s} className="px-2 py-0.5 rounded-md bg-surface-container text-[11px] font-label text-on-surface-variant">
                  {SOURCE_LABEL[s]}
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-start sm:items-end gap-1">
          <ActivityLabelPill label={a.plan.label} />
          <span className="text-xs font-label text-on-surface-variant sm:text-right max-w-60">
            {a.plan.planned && a.plan.label !== 'cross_training' ? `${stored(a.plan.planned)} · ` : ''}
            {a.plan.detail}
          </span>
        </div>
      </div>
      <dl className="grid grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-3 mt-4 pt-3 border-t border-outline-variant/15">
        <Metric label={t('Distance')} value={a.distanceM != null && formatDistance(a.distanceM, u, 2)} />
        <Metric label={t('Time')} value={a.durationS != null && formatDuration(a.durationS)} />
        <Metric label={t('Pace')} value={a.paceSPerKm != null && formatPace(a.paceSPerKm, u)} />
        <Metric label={t('Avg HR')} value={a.avgHr != null && t('{n} bpm', { n: Math.round(a.avgHr) })} />
        <Metric label={t('Elevation')} value={a.elevationM != null && `${Math.round(u === 'mi' ? a.elevationM * 3.28084 : a.elevationM)} ${u === 'mi' ? 'ft' : 'm'}`} />
        <Metric label={t('Calories')} value={a.calories != null && String(Math.round(a.calories))} />
      </dl>
      {onOpen && (
        <p className="mt-3 flex items-center gap-1 text-xs font-label font-semibold text-primary">
          {t('Details and charts')} <Icon name="chevron_right" className="text-base" />
        </p>
      )}
    </Card>
  );
}

export function ActivityList({ runnerId, emptyHint }: { runnerId: string; emptyHint?: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(10);
  const { data, error, loading, reload } = useApi<{ activities: LabeledActivity[] }>(`/api/runners/${runnerId}/activities?limit=${limit}`);
  const activities = data?.activities ?? [];
  const onPlan = activities.filter((a) => a.plan.label === 'on_plan').length;
  const runs = activities.filter((a) => a.isRun).length;

  return (
    <div className="space-y-4">
      <ErrorNote message={error} onRetry={reload} />
      {loading && !data && <Loading label={t('Loading activities…')} />}
      {data && activities.length === 0 && (
        <EmptyState icon="directions_run" title={t('No activities yet')}>
          {emptyHint}
        </EmptyState>
      )}
      {activities.length > 0 && (
        <>
          <p className="text-sm font-label text-on-surface-variant">
            {tn(activities.length, 'Last {n} activity', 'Last {n} activities')} · {tn(runs, '{matched} of {n} run matched the plan', '{matched} of {n} runs matched the plan', { matched: onPlan })}
          </p>
          <ul className="space-y-3">
            {activities.map((a) => (
              <ActivityCard key={a.id} a={a} onOpen={() => setOpenId(a.id)} />
            ))}
          </ul>
          {activities.length >= limit && (
            <div className="text-center">
              <button type="button" className={btn.secondary} disabled={loading} onClick={() => setLimit((l) => l + 20)}>
                {loading ? t('Loading…') : t('Show more')}
              </button>
            </div>
          )}
        </>
      )}
      {openId && <ActivityDrawer runnerId={runnerId} activityId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
