import { useState, type ReactNode } from 'react';
import './ritmas-features.css';
import { useMe } from '../../auth/AuthContext';
import type { LabeledActivity, Source } from '../../lib/api';
import { formatDate, formatDistance, formatDuration, formatMonth, formatPace } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { Card, EmptyState, ErrorNote, Icon, Loading } from '../ui';
import { btn } from '../styles';
import { ActivityLabelPill } from './status';
import { typeIcon } from './statusMeta';
import { ActivityDrawer } from './ActivityDrawer';
import { stored, t, tMaybe, tn, useLang } from '../../i18n/i18n';

const SOURCE_LABEL: Record<Source, string> = { garmin: 'Garmin', strava: 'Strava', suunto: 'Suunto', whoop: 'WHOOP', oura: 'Oura' };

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
const SOURCE_DOT: Record<Source, string> = { garmin: 'bg-[#007cc3]', strava: 'bg-[#fc5200]', suunto: 'bg-[#4a6b8a]', whoop: 'bg-[#1a1a1a] dark:bg-[#e5e5e5]', oura: 'bg-[#8a7a5c]' };

export function ActivityCard({ a, onOpen }: { a: LabeledActivity; onOpen?: () => void }) {
  const me = useMe();
  const u = me.units;
  return (
    <Card as="li" className={`ritmas-activity-row relative p-3 sm:p-4 md:p-5 ${onOpen ? 'transition-colors hover:border-primary/40 hover:bg-primary-fixed/10' : ''}`}>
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
          <h3 className="ritmas-activity-name font-headline text-base sm:text-lg text-on-surface leading-snug truncate">{stored(a.name)}</h3>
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
      <dl className="ritmas-activity-metrics grid grid-cols-4 sm:grid-cols-[repeat(auto-fill,minmax(88px,1fr))] gap-2 sm:gap-3 mt-3 pt-2.5 border-t border-outline-variant/15">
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


const mmss = (s: number) => `${Math.floor(Math.abs(s) / 60)}:${String(Math.round(Math.abs(s) % 60)).padStart(2, '0')}`;

/** Activities' main card: the latest activity, bigger, with each number compared with the previous one of the same kind. */
function LatestActivity({ a, prev, onOpen }: { a: LabeledActivity; prev?: LabeledActivity; onOpen: () => void }) {
  const me = useMe();
  const u = me.units;
  const metric = (label: string, value: string | null, delta: { text: string; better?: boolean } | null) =>
    value && (
      <div>
        <dt className="text-[10px] md:text-[11px] font-label uppercase tracking-wide text-on-surface-variant">{label}</dt>
        <dd className="font-headline text-2xl md:text-3xl text-on-surface tabular-nums leading-tight">{value}</dd>
        {delta && (
          <dd className={`text-[11px] font-label tabular-nums ${delta.better == null ? 'text-on-surface-variant' : delta.better ? 'text-secondary' : 'text-[#8a4b00]'}`}>{delta.text}</dd>
        )}
      </div>
    );
  const sign = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '±');
  const dDist = prev?.distanceM != null && a.distanceM != null ? a.distanceM - prev.distanceM : null;
  const dTime = prev?.durationS != null && a.durationS != null ? a.durationS - prev.durationS : null;
  const dPace = prev?.paceSPerKm != null && a.paceSPerKm != null ? a.paceSPerKm - prev.paceSPerKm : null;
  const dHr = prev?.avgHr != null && a.avgHr != null ? Math.round(a.avgHr - prev.avgHr) : null;
  return (
    <Card className="ritmas-activity-feature relative p-4 md:p-6">
      <button type="button" onClick={onOpen} className="absolute inset-0 z-10 rounded-3xl focus-visible:outline-2 focus-visible:outline-primary" aria-label={t('Open details: {name}', { name: stored(a.name) })} />
      <div className="ritmas-activity-feature-header flex items-center gap-3">
        <span className="w-12 h-12 flex-shrink-0 rounded-2xl bg-primary text-on-primary flex items-center justify-center" title={tMaybe(a.type)}>
          <Icon name={typeIcon(a.type)} className="text-2xl" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-label font-bold uppercase tracking-widest text-primary">{t('Latest activity')}</p>
          <h2 className="ritmas-activity-name font-headline text-xl md:text-2xl text-on-surface leading-tight">{stored(a.name)}</h2>
          <p className="text-[11px] font-label text-on-surface-variant tabular-nums">
            {formatDate(a.date, { weekday: 'short', month: 'numeric', day: 'numeric' })} {a.start.slice(11, 16)}
          </p>
        </div>
        <ActivityLabelPill label={a.plan.label} />
      </div>
      <dl className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-3">
        {metric(t('Distance'), a.distanceM != null ? formatDistance(a.distanceM, u, 2) : null, dDist != null ? { text: `${sign(dDist)}${formatDistance(Math.abs(dDist), u, 1)}` } : null)}
        {metric(t('Time'), a.durationS != null ? formatDuration(a.durationS) : null, dTime != null ? { text: `${sign(dTime)}${mmss(dTime)}` } : null)}
        {metric(
          t('Pace'),
          a.paceSPerKm != null ? formatPace(a.paceSPerKm, u) : null,
          dPace != null && Math.abs(dPace) >= 1 ? { text: `${sign(dPace)}${mmss(dPace)} · ${dPace < 0 ? t('faster') : t('slower')}`, better: dPace < 0 } : dPace != null ? { text: t('same pace') } : null,
        )}
        {metric(t('Avg HR'), a.avgHr != null ? String(Math.round(a.avgHr)) : null, dHr != null ? { text: `${sign(dHr)}${Math.abs(dHr)} ${t('bpm')}` } : null)}
      </dl>
      {prev && (
        <p className="mt-3 flex items-center gap-1 text-[11px] font-label text-on-surface-variant">
          <Icon name="compare_arrows" className="text-sm" />
          {t('Compared with {name}, {date}', { name: stored(prev.name), date: formatDate(prev.date, { month: 'numeric', day: 'numeric' }) })}
        </p>
      )}
    </Card>
  );
}

export function ActivityList({ runnerId, emptyHint }: { runnerId: string; emptyHint?: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(10);
  const [runningOnly, setRunningOnly] = useState(false);
  const lithuanian = useLang() === 'lt';
  const runsLabel = lithuanian ? 'Bėgimai' : 'Runs';
  const { data, error, loading, reload } = useApi<{ activities: LabeledActivity[] }>(`/api/runners/${runnerId}/activities?limit=${limit}`);
  const activities = data?.activities ?? [];
  const onPlan = activities.filter((a) => a.plan.label === 'on_plan').length;
  const runs = activities.filter((a) => a.isRun).length;
  const visible = runningOnly ? activities.filter((a) => a.isRun) : activities;
  const [latest, ...history] = visible;
  const monthly = new Map<string, LabeledActivity[]>();
  for (const activity of history) {
    const month = `${activity.date.slice(0, 7)}-01`;
    const group = monthly.get(month) ?? [];
    group.push(activity);
    monthly.set(month, group);
  }

  return (
    <div className="ritmas-feature ritmas-history">
      <header className="ritmas-feature-head">
        <div>
          <p className="ritmas-kicker">{t('Activities')}</p>
          <h2 className="ritmas-feature-title">{lithuanian ? 'Treniruočių istorija' : 'Training history'}</h2>
        </div>
        {activities.length > 0 && <div className="ritmas-segment">
          <button type="button" aria-pressed={!runningOnly} onClick={() => setRunningOnly(false)}>{t('All activities')}</button>
          <button type="button" aria-pressed={runningOnly} onClick={() => setRunningOnly(true)}>{runsLabel}</button>
        </div>}
      </header>
      <ErrorNote message={error} onRetry={reload} />
      {loading && !data && <Loading label={t('Loading activities…')} />}
      {data && activities.length === 0 && (
        <EmptyState icon="directions_run" title={t('No activities yet')}>
          {emptyHint}
        </EmptyState>
      )}
      {activities.length > 0 && (
        <>
          {latest ? <LatestActivity a={latest}
            prev={history.find((item) => item.type === latest.type) ?? (latest.isRun ? history.find((item) => item.isRun) : undefined)}
            onOpen={() => setOpenId(latest.id)} /> : <EmptyState icon="directions_run" title={lithuanian ? 'Tarp įkeltų veiklų bėgimų nėra' : 'No runs in the loaded activities'} />}
          <p className="ritmas-history-summary" aria-live="polite">
            {tn(activities.length, 'Last {n} activity', 'Last {n} activities')} · {tn(runs, '{matched} of {n} run matched the plan', '{matched} of {n} runs matched the plan', { matched: onPlan })}
          </p>
          {[...monthly].map(([month, items]) => (
            <section key={month} className="ritmas-history-group" aria-labelledby={`ritmas-history-${runnerId}-${month}`}>
              <h3 id={`ritmas-history-${runnerId}-${month}`} className="ritmas-group-title">{formatMonth(month)}</h3>
              <ul>{items.map((a) => <ActivityCard key={a.id} a={a} onOpen={() => setOpenId(a.id)} />)}</ul>
            </section>
          ))}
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
