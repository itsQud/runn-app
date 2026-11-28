import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import type { Insights } from '../../lib/api';
import { formatDate, formatRaceTime, metresToUnit, percent, unitLabel } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { GroupedBarChart, Legend, LineChart, Ring } from '../charts';
import { SERIES } from '../styles';
import { Card, CardTitle, ErrorNote, Loading, Stat } from '../ui';
import { GoalCard } from './GoalCard';
import { GoalEditor } from './GoalEditor';

export function ProgressView({ runnerId, canEditGoal }: { runnerId: string; canEditGoal: boolean }) {
  const me = useMe();
  const u = me.units;
  const { data, error, loading, reload } = useApi<Insights>(`/api/runners/${runnerId}/insights`);
  const [editingGoal, setEditingGoal] = useState(false);

  if (loading && !data) return <Loading label="Crunching the numbers…" />;
  if (!data) return <ErrorNote message={error} onRetry={reload} />;

  const a = data.adherence6w;
  const weekLabel = (d: string) => formatDate(d, { day: 'numeric', month: 'short' });

  return (
    <div className="space-y-6">
      <ErrorNote message={error} onRetry={reload} />
      <GoalCard insights={data} canEdit={canEditGoal} onEdit={() => setEditingGoal(true)} />

      {/* Headline numbers */}
      <Card className="p-6">
        <div className="flex flex-col md:flex-row gap-6 md:items-center">
          <div className="flex items-center gap-4">
            <Ring value={a.rate} label={`Plan adherence ${percent(a.rate)}`} />
            <div>
              <p className="font-headline text-lg text-on-surface">Plan adherence</p>
              <p className="text-xs font-label text-on-surface-variant">Last 6 weeks</p>
              <p className="text-xs font-label text-on-surface-variant mt-1">
                {a.completed} done · {a.partial} partly · {a.missed} missed{a.excused ? ` · ${a.excused} excused` : ''}
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1 md:pl-6 md:border-l border-outline-variant/20">
            <Stat label="Avg per week" value={`${metresToUnit(data.avgWeeklyKm * 1000, u).toFixed(0)} ${unitLabel(u)}`} hint="last 6 weeks" />
            <Stat label="Longest run" value={`${metresToUnit(data.longestRunKm * 1000, u).toFixed(1)} ${unitLabel(u)}`} hint="last 6 weeks" />
            <Stat
              label="Fitness score"
              value={data.fitness ? data.fitness.vdot.toFixed(1) : '–'}
              hint={data.fitness ? `VDOT · ${data.fitness.method === 'heart_rate' ? 'from heart rate' : 'from pace'}` : 'needs runs of 20+ min'}
            />
            <Stat label="Unplanned runs" value={a.unplanned} hint="last 6 weeks" />
          </dl>
        </div>
      </Card>

      <div className="grid lg:grid-cols-2 gap-6 [&>*]:min-w-0">
        <Card className="p-6">
          <CardTitle action={<Legend items={[{ label: 'Planned', color: SERIES.planned }, { label: 'Ran', color: SERIES.actual }]} />}>Weekly distance</CardTitle>
          <GroupedBarChart
            ariaLabel="Planned versus actual distance per week"
            unit={unitLabel(u)}
            data={data.weeks.map((w) => ({
              label: weekLabel(w.weekStart),
              values: [
                { key: 'planned', name: 'Planned', value: metresToUnit(w.plannedDistanceM, u), color: SERIES.planned },
                { key: 'actual', name: 'Ran', value: metresToUnit(w.actualDistanceM, u), color: SERIES.actual },
              ],
              tooltip: (
                <>
                  <p className="font-semibold">Week of {weekLabel(w.weekStart)}</p>
                  <p>
                    Planned {metresToUnit(w.plannedDistanceM, u).toFixed(1)} {unitLabel(u)}
                  </p>
                  <p>
                    Ran {metresToUnit(w.actualDistanceM, u).toFixed(1)} {unitLabel(u)}
                  </p>
                  <p>Adherence {percent(w.adherence.rate)}</p>
                </>
              ),
            }))}
          />
        </Card>

        <Card className="p-6">
          <CardTitle>Fitness trend</CardTitle>
          {data.vdotTrend.some((p) => p.vdot != null) ? (
            <LineChart
              ariaLabel="Fitness score (VDOT) per week over the last 12 weeks"
              points={data.vdotTrend.map((p) => ({
                label: weekLabel(p.weekStart),
                value: p.vdot,
                tooltip: (
                  <>
                    <p className="font-semibold">Week of {weekLabel(p.weekStart)}</p>
                    <p>Fitness score {p.vdot?.toFixed(1)}</p>
                  </>
                ),
              }))}
              reference={data.prediction ? { value: data.prediction.requiredVdot, label: `Needed for goal ${data.prediction.requiredVdot.toFixed(1)}` } : undefined}
            />
          ) : (
            <p className="text-sm font-body text-on-surface-variant py-10 text-center">Not enough runs of 20+ minutes yet to show a trend.</p>
          )}
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6 [&>*]:min-w-0">
        <Card className="p-6">
          <CardTitle>Weekly adherence</CardTitle>
          <ul className="space-y-2.5">
            {data.weeks.map((w) => (
              <li key={w.weekStart} className="grid grid-cols-[72px_1fr_48px] items-center gap-3 text-xs font-label">
                <span className="text-on-surface-variant">{weekLabel(w.weekStart)}</span>
                <span className="h-2.5 rounded-full bg-surface-container-high overflow-hidden" role="img" aria-label={`Adherence ${percent(w.adherence.rate)}`}>
                  <span className="block h-full rounded-full bg-[#0055d8]" style={{ width: `${(w.adherence.rate ?? 0) * 100}%` }} />
                </span>
                <span className="text-right text-on-surface font-semibold">{w.adherence.rate == null ? 'no plan' : percent(w.adherence.rate)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-6">
          <CardTitle>Race predictions today</CardTitle>
          {data.predictions ? (
            <table className="w-full text-sm font-label">
              <caption className="sr-only">Predicted race times from current fitness</caption>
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
            <p className="text-sm font-body text-on-surface-variant py-10 text-center">Predictions appear after a few runs of 20+ minutes.</p>
          )}
          <p className="text-xs font-label text-on-surface-variant mt-3">From current fitness, assuming race-specific training.</p>
        </Card>
      </div>

      {editingGoal && <GoalEditor runnerId={runnerId} goal={data.goal} onClose={() => setEditingGoal(false)} onSaved={reload} />}
    </div>
  );
}
