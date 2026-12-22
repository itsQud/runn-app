import { useState, type ReactNode } from 'react';
import './ritmas-features.css';
import { useMe } from '../../auth/AuthContext';
import type { LabeledActivity, Source } from '../../lib/api';
import { formatDate, formatDistance, formatDuration, formatMonth, formatPace } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { ParticleOrb } from '../ParticleOrb';
import { Card, EmptyState, ErrorNote, Icon, Loading } from '../ui';
import { btn } from '../styles';
import { MetricTile } from '../VisualEvidence';
import { ActivityLabelPill } from './status';
import { typeIcon } from './statusMeta';
import { ActivityDrawer } from './ActivityDrawer';
import { stored, t, tMaybe, useLang } from '../../i18n/i18n';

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
  const metric = (label: string, value: string | null, delta: { text: string } | null) =>
    value && <MetricTile label={label} value={value} extra={delta?.text}/>;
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
          dPace != null && Math.abs(dPace) >= 1 ? { text: `${sign(dPace)}${mmss(dPace)} · ${dPace < 0 ? t('faster') : t('slower')}` } : dPace != null ? { text: t('same pace') } : null,
        )}
        {metric(t('Avg HR'), a.avgHr != null ? Math.round(a.avgHr)+' '+t('bpm') : null, dHr != null ? { text: `${sign(dHr)}${Math.abs(dHr)} ${t('bpm')}` } : null)}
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
  const u=useMe().units;
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(10);
  const [runningOnly, setRunningOnly] = useState(false);
  const lithuanian = useLang() === 'lt';
  const runsLabel = lithuanian ? 'Bėgimai' : 'Runs';
  const { data, error, loading, reload } = useApi<{ activities: LabeledActivity[] }>(`/api/runners/${runnerId}/activities?limit=${limit}`);
  const activities = data?.activities ?? [];
  const visible = runningOnly ? activities.filter((a) => a.isRun) : activities;
  const [latest, ...history] = visible;
  const runs=visible.filter(a=>a.isRun);
  const recentRuns=runs.slice(0,12).reverse();
  const assessedRuns=runs.filter(r=>r.plan.label==='on_plan'||r.plan.label==='partial'||r.plan.label==='off_plan');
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
            prev={history.find((item) => item.type === latest.type)}
            onOpen={() => setOpenId(latest.id)} /> : <EmptyState icon="directions_run" title={lithuanian ? 'Tarp įkeltų veiklų bėgimų nėra' : 'No runs in the loaded activities'} />}
          <dl className="grid grid-cols-3 gap-2" aria-live="polite">
            <MetricTile label={lithuanian?'Rodoma veiklų':'Activities shown'} value={visible.length}/>
            <MetricTile label={runsLabel} value={runs.length}/>
            <MetricTile label={lithuanian?'Pagal planą':'On plan'} value={assessedRuns.length?assessedRuns.filter(r=>r.plan.label==='on_plan').length+' / '+assessedRuns.length:'–'}/>
          </dl>
          {recentRuns.some(r=>r.distanceM!=null&&Number.isFinite(r.distanceM)&&r.distanceM>0)&&<Card className="space-y-2 p-3 sm:p-4">
            <h3 className="font-headline text-sm">{lithuanian?'Naujausių bėgimų atstumas':'Recent run distances'}</h3>
            <div className="flex h-24 items-end gap-1" role="group" aria-label={lithuanian?'Pasirink bėgimą':'Select a run'}>
              {(()=>{
                const peak=Math.max(1,...recentRuns.map(r=>Number.isFinite(r.distanceM)?r.distanceM!:0));
                return recentRuns.map(r=>{
                  const distance=r.distanceM!=null&&Number.isFinite(r.distanceM)&&r.distanceM>=0?r.distanceM:null;
                  const caption=formatDate(r.date)+' · '+stored(r.name)+' · '+(distance===null?(lithuanian?'Atstumas nežinomas':'Distance unknown'):formatDistance(distance,u));
                  return <button key={r.id} type="button" className="flex h-full min-w-0 flex-1 items-end justify-center rounded px-px hover:bg-surface-container-high focus-visible:outline-2 focus-visible:outline-primary"
                    aria-label={caption} title={caption} onClick={()=>setOpenId(r.id)}>
                    <span aria-hidden="true" className={distance===null?'w-full border-t border-dashed border-outline-variant':'w-full rounded-t-sm bg-primary'}
                      style={{height:distance===null?'1px':100*distance/peak+'%'}}/>
                  </button>;
                });
              })()}
            </div>
          </Card>}
          {[...monthly].map(([month, items]) => (
            <section key={month} className="ritmas-history-group" aria-labelledby={`ritmas-history-${runnerId}-${month}`}>
              <h3 id={`ritmas-history-${runnerId}-${month}`} className="ritmas-group-title">{formatMonth(month)}</h3>
              <ul>{items.map((a) => <ActivityCard key={a.id} a={a} onOpen={() => setOpenId(a.id)} />)}</ul>
            </section>
          ))}
          {activities.length >= limit && (
            <div className="text-center">
              <button type="button" className={btn.secondary} disabled={loading} onClick={() => setLimit((l) => l + 20)}>
                {loading && <ParticleOrb size={16} />}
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
