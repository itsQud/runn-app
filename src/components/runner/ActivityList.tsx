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

function Metric({ label, value, wideOnly }: { label: string; value?: string | false; wideOnly?: boolean }) {
  if (!value) return null;
  return (
    <div className={wideOnly ? 'hidden sm:block' : ''}>
      <dt className="text-[10px] font-label uppercase tracking-wide text-on-surface-variant">{label}</dt>
      <dd className="font-headline text-sm sm:text-base text-on-surface whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  );
}

// Tiny coloured dot per data source; the name shows on hover and to screen readers.
const SOURCE_DOT: Record<Source, string> = { garmin: 'bg-[#007cc3]', strava: 'bg-[#fc5200]' };

export function ActivityCard({ a, onOpen }: { a: LabeledActivity; onOpen?: () => void }) {
  const me = useMe();
  const u = me.units;
  return (
    <Card as="li" className={`relative p-3 sm:p-4 md:p-5 ${onOpen ? 'transition-colors hover:border-primary/40 hover:bg-primary-fixed/10' : ''}`}>
      {onOpen && (
        // Stretched button: the whole card opens the details, without nesting content inside a button.
        <button type="button" onClick={onOpen} className="absolute inset-0 z-10 rounded-2xl focus-visible:outline-2 focus-visible:outline-primary" aria-label={t('Open details: {name}', { name: stored(a.name) })} />
      )}
      <div className="flex items-center gap-3">
        {/* The icon shows the activity type, so it isn't written out. */}
        <span className="w-10 h-10 flex-shrink-0 rounded-full bg-surface-container flex items-center justify-center text-primary" title={tMaybe(a.type)}>
          <Icon name={typeIcon(a.type)} className="text-xl" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-headline text-base sm:text-lg text-on-surface leading-snug truncate">{stored(a.name)}</h3>
          <p className="flex items-center gap-1.5 text-[11px] font-label text-on-surface-variant tabular-nums">
            {formatDate(a.date, { month: 'numeric', day: 'numeric' })} {a.start.slice(11, 16)}
            {a.sources.map((s) => (
              <span key={s} role="img" aria-label={SOURCE_LABEL[s]} title={SOURCE_LABEL[s]} className={`inline-block h-1.5 w-1.5 rounded-full ${SOURCE_DOT[s]}`} />
            ))}
          </p>
        </div>
        <ActivityLabelPill label={a.plan.label} />
        {onOpen && <Icon name="chevron_right" className="text-lg text-on-surface-variant -mr-1" />}
      </div>
      <dl className="grid grid-cols-4 sm:grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2 sm:gap-3 mt-3 pt-2.5 border-t border-outline-variant/15">
        <Metric label={t('Distance')} value={a.distanceM != null && formatDistance(a.distanceM, u, 2)} />
        <Metric label={t('Time')} value={a.durationS != null && formatDuration(a.durationS)} />
        <Metric label={t('Pace')} value={a.paceSPerKm != null && formatPace(a.paceSPerKm, u)} />
        <Metric label={t('Avg HR')} value={a.avgHr != null && String(Math.round(a.avgHr))} />
        <Metric label={t('Elevation')} value={a.elevationM != null && `${Math.round(u === 'mi' ? a.elevationM * 3.28084 : a.elevationM)} ${u === 'mi' ? 'ft' : 'm'}`} wideOnly />
        <Metric label={t('Calories')} value={a.calories != null && String(Math.round(a.calories))} wideOnly />
      </dl>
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
          <p className="hidden sm:block text-sm font-label text-on-surface-variant">
            {tn(activities.length, 'Last {n} activity', 'Last {n} activities')} · {tn(runs, '{matched} of {n} run matched the plan', '{matched} of {n} runs matched the plan', { matched: onPlan })}
          </p>
          <ul className="space-y-2 sm:space-y-3">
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
