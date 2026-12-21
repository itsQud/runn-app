import { useState } from 'react';
import './ritmas-features.css';
import { useMe } from '../../auth/AuthContext';
import type { Insights } from '../../lib/api';
import { formatDate, formatDistance, formatRaceTime, metresToUnit, percent, unitLabel } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GroupedBarChart, Legend, LineChart, Ring } from '../charts';
import { SERIES } from '../styles';
import { Card, CardTitle, ErrorNote, Loading, Stat } from '../ui';
import { AthleteEvidencePanel } from './AthleteEvidencePanel';
import { RaceForecastPanel } from './RaceForecastPanel';
import { GoalCard } from './GoalCard';
import { useSection } from '../../lib/sections';
import { GoalEditor } from './GoalEditor';
import { num, t, useLang } from '../../i18n/i18n';

export function ProgressView({ runnerId, canEditGoal }: { runnerId: string; canEditGoal: boolean }) {
  const show = {
    goal: useSection('progress.goal'),
    adherence: useSection('progress.adherence'),
    weekly: useSection('progress.weekly'),
    fitness: useSection('progress.fitness'),
    weeklyAdherence: useSection('progress.weeklyAdherence'),
    predictions: useSection('progress.predictions'),
  };
  const me = useMe();
  const u = me.units;
  const { data, error, loading, reload } = useApi<Insights>(`/api/runners/${runnerId}/insights`);
  const [editingGoal, setEditingGoal] = useState(false);
  const lithuanian = useLang() === 'lt';

  const ownerRunnCoach=runnerId===me.id && me.runnCoachEnabled===true;
  const forecast=show.predictions&&data?.raceForecast?.deviceHistoryEnabled===false?data.raceForecast:undefined;
  const evidence=ownerRunnCoach?<AthleteEvidencePanel forecast={forecast} targetM={data?.goal?.distanceM}
    forecastDetails={forecast?<RaceForecastPanel data={forecast} runnerId={runnerId} reload={reload}/>:undefined}/>:null;
  if (loading && !data) return <>{evidence}<Loading label={t('Crunching the numbers…')} /></>;
  if (!data) return <>{evidence}<ErrorNote message={error} onRetry={reload} /></>;

  const a = data.adherence6w;
  const weekLabel = (d: string) => formatDate(d, { day: 'numeric', month: 'short' });

  return (
    <div className="ritmas-feature ritmas-progress">
      <header className="ritmas-feature-head">
        <div>
          <p className="ritmas-kicker">{t('Progress')}</p>
          <h2 className="ritmas-feature-title">{lithuanian ? 'Tavo bėgimo pažanga' : 'Your running progress'}</h2>
        </div>
      </header>
      {evidence}
      <ErrorNote message={error} onRetry={reload} />

      {/* Observed activity and plan adherence precede projections. */}
      {show.adherence && (
      <Card className="ritmas-progress-facts">
        <div className="ritmas-progress-facts-inner">
          <div className="ritmas-progress-ring flex items-center gap-4">
            <Ring value={a.rate} label={t('Plan adherence {pct}', { pct: percent(a.rate) })} />
            <div>
              <p className="font-headline text-lg text-on-surface">{t('Plan adherence')}</p>
              <p className="text-xs font-label text-on-surface-variant">{t('Last 6 weeks')}</p>
              <p className="text-xs font-label text-on-surface-variant mt-1">
                {t('{done} done · {partly} partly · {missed} missed', { done: a.completed, partly: a.partial, missed: a.missed })}{a.excused ? ` · ${t('{n} excused', { n: a.excused })}` : ''}
              </p>
            </div>
          </div>
          <dl className="ritmas-progress-stat-grid">
            <Stat label={t('Avg per week')} value={`${num(metresToUnit(data.avgWeeklyKm * 1000, u), 0)} ${unitLabel(u)}`} hint={t('last 6 weeks')} />
            <Stat label={t('Longest run')} value={`${num(metresToUnit(data.longestRunKm * 1000, u), 1)} ${unitLabel(u)}`} hint={t('last 6 weeks')} />
            <Stat label={t('Unplanned runs')} value={a.unplanned} hint={t('last 6 weeks')} />
            <Stat
              label={lithuanian ? 'Bėgimo pajėgumo įvertis' : 'Estimated running fitness'}
              value={data.fitness ? num(data.fitness.vdot, 1) : '–'}
              hint={data.fitness ? undefined : t('needs runs of 20+ min')}
            />
          </dl>
        </div>
      </Card>
      )}

      <div className="ritmas-progress-grid">
        {show.weekly && (
        <Card className="ritmas-progress-panel">
          <CardTitle action={<Legend items={[{ label: t('Planned'), color: SERIES.planned }, { label: t('Ran'), color: SERIES.actual }]} />}>{t('Weekly distance')}</CardTitle>
          <GroupedBarChart
            ariaLabel={t('Planned versus actual distance per week')}
            unit={unitLabel(u)}
            data={data.weeks.map((w) => ({
              label: weekLabel(w.weekStart),
              values: [
                { key: 'planned', name: t('Planned'), value: metresToUnit(w.plannedDistanceM, u), color: SERIES.planned },
                { key: 'actual', name: t('Ran'), value: metresToUnit(w.actualDistanceM, u), color: SERIES.actual },
              ],
              tooltip: (
                <>
                  <p className="font-semibold">{t('Week of {date}', { date: weekLabel(w.weekStart) })}</p>
                  <p>{t('Planned {distance}', { distance: formatDistance(w.plannedDistanceM, u) })}</p>
                  <p>{t('Ran {distance}', { distance: formatDistance(w.actualDistanceM, u) })}</p>
                  <p>{t('Adherence {pct}', { pct: percent(w.adherence.rate) })}</p>
                </>
              ),
            }))}
          />
        </Card>
        )}

        {show.fitness && (
        <Card className="ritmas-progress-panel">
          <CardTitle>{lithuanian ? 'Bėgimo pajėgumo tendencija' : 'Estimated running fitness trend'}</CardTitle>
          {data.vdotTrend.some((p) => p.vdot != null) ? (
            <LineChart
              ariaLabel={lithuanian ? 'Bėgimo pajėgumo įverčiai per 12 savaičių' : 'Estimated running fitness over 12 weeks'}
              points={data.vdotTrend.map((p) => ({
                label: weekLabel(p.weekStart),
                value: p.vdot,
                tooltip: (
                  <>
                    <p className="font-semibold">{t('Week of {date}', { date: weekLabel(p.weekStart) })}</p>
                    <p>{(lithuanian ? 'Bėgimo pajėgumo įvertis: ' : 'Estimated running fitness: ') + (p.vdot != null ? num(p.vdot, 1) : '–')}</p>
                  </>
                ),
              }))}
            />
          ) : (
            <p className="text-sm font-body text-on-surface-variant py-10 text-center">{t('Not enough runs of 20+ minutes yet to show a trend.')}</p>
          )}
        </Card>
        )}
      </div>

      <div className="ritmas-progress-grid">
        {show.weeklyAdherence && (
        <Card className="ritmas-progress-panel">
          <CardTitle>{t('Weekly adherence')}</CardTitle>
          <ul className="space-y-2.5">
            {data.weeks.map((w) => (
              <li key={w.weekStart} className="grid grid-cols-[72px_1fr_48px] items-center gap-3 text-xs font-label">
                <span className="text-on-surface-variant">{weekLabel(w.weekStart)}</span>
                <span className="h-2.5 rounded-full bg-surface-container-high overflow-hidden" role="img" aria-label={t('Adherence {pct}', { pct: percent(w.adherence.rate) })}>
                  <span className="block h-full rounded-full bg-[var(--color-chart)]" style={{ width: `${(w.adherence.rate ?? 0) * 100}%` }} />
                </span>
                <span className="text-right text-on-surface font-semibold">{w.adherence.rate == null ? t('no plan') : percent(w.adherence.rate)}</span>
              </li>
            ))}
          </ul>
        </Card>
        )}

        {show.predictions && !data.raceForecast && (
        <Card className="ritmas-progress-panel">
          <p className="ritmas-kicker">{lithuanian ? 'Įvertis' : 'Estimate'}</p>
          <CardTitle>{t('Race predictions today')}</CardTitle>
          {data.predictions ? (
            <table className="w-full text-sm font-label">
              <caption className="sr-only">{t('Predicted race times from current fitness')}</caption>
              <tbody>
                {data.predictions.map((p) => (
                  <tr key={p.key} className="border-b border-outline-variant/15 last:border-0">
                    <th scope="row" className="text-left font-normal text-on-surface-variant py-2.5">
                      {p.label}
                    </th>
                    <td className="text-right font-headline text-lg text-on-surface tabular-nums">{formatRaceTime(p.timeS)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm font-body text-on-surface-variant py-10 text-center">{t('Predictions appear after a few runs of 20+ minutes.')}</p>
          )}
          <p className="text-xs font-label text-on-surface-variant mt-3">{t('From current fitness, assuming race-specific training.')}</p>
        </Card>
        )}
      </div>

      {show.predictions && data.raceForecast && (!ownerRunnCoach || !forecast) && <RaceForecastPanel data={data.raceForecast} runnerId={runnerId} reload={reload} />}
      {show.goal && <GoalCard insights={data} canEdit={canEditGoal} onEdit={() => setEditingGoal(true)} />}
      {editingGoal && <GoalEditor runnerId={runnerId} goal={data.goal} onClose={() => setEditingGoal(false)} onSaved={reload} />}
    </div>
  );
}
