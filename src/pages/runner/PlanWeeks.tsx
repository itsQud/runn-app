// The plan preview is a real, selectable workout calendar: tapping a session shows its purpose,
// target and instructions. The rest of the block remains in the runner's calendar after starting.
import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import type { AiPlan, WorkoutKind } from '../../lib/api';
import { addDays, formatDate, formatDistance, formatPace, KIND_META, metresToUnit } from '../../lib/format';
import { stored, t } from '../../i18n/i18n';

const SHOW_WEEKS = 6;
const KIND_ORDER: WorkoutKind[] = ['easy', 'recovery', 'long', 'tempo', 'intervals', 'race'];

const PURPOSE: Record<WorkoutKind, () => string> = {
  easy: () => t('Build aerobic endurance with relaxed, conversational running.'),
  recovery: () => t('Very easy running after harder work. Keep it shorter and gentler than a normal easy run.'),
  long: () => t('Build endurance with a longer, controlled run. Keep it conversational; this is not a race.'),
  tempo: () => t('Develop the ability to hold a faster effort. The work should feel controlled, not all-out.'),
  intervals: () => t('Practise controlled faster repetitions with easy recoveries. Keep the repetitions consistent.'),
  race: () => t('Follow the race plan and keep the opening controlled. Use goal pace only when current training supports it.'),
  rest: () => t('No run is planned. Rest or choose light mobility.'),
};

function plannedSeconds(w: AiPlan['workouts'][number]): { seconds: number; estimated: boolean } | null {
  if (w.durationS != null && Number.isFinite(w.durationS) && w.durationS > 0) {
    return { seconds: w.durationS, estimated: false };
  }
  // The target pace is the main-set pace for tempo and intervals, so it cannot estimate
  // the total session time. Only estimate steady easy, recovery or long runs.
  if (
    w.distanceM == null ||
    w.paceSPerKm == null ||
    w.distanceM <= 0 ||
    w.paceSPerKm <= 0 ||
    !['easy', 'recovery', 'long'].includes(w.kind)
  ) {
    return null;
  }
  return { seconds: (w.distanceM / 1000) * w.paceSPerKm, estimated: true };
}

function humanDuration(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours && minutes) return t('{hours} h {minutes} min', { hours, minutes });
  if (hours) return t('{n} h', { n: hours });
  return t('{n} min', { n: totalMinutes });
}

function durationLabel(w: AiPlan['workouts'][number]): string | null {
  const value = plannedSeconds(w);
  if (!value) return null;
  const duration = humanDuration(value.seconds);
  return value.estimated ? t('About {duration}', { duration }) : duration;
}

function compactDuration(w: AiPlan['workouts'][number]): string | null {
  const value = plannedSeconds(w);
  if (!value) return null;
  const totalMinutes = Math.max(1, Math.round(value.seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const label = hours ? String(hours) + 'h' + (minutes ? String(minutes) : '') : String(totalMinutes) + '′';
  return value.estimated ? '~' + label : label;
}

function compactDistance(distanceM: number, units: 'km' | 'mi'): string {
  const value = metresToUnit(distanceM, units);
  const digits = Math.abs(value - Math.round(value)) > 0.05 ? 1 : 0;
  return formatDistance(distanceM, units, digits);
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface-container-low px-3 py-2">
      <p className="text-[11px] font-medium text-on-surface-variant">{label}</p>
      <p className="mt-0.5 font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export function PlanWeeks({ plan }: { plan: Pick<AiPlan, 'weeks' | 'workouts' | 'from' | 'to'> }) {
  const me = useMe();
  const workouts = plan.workouts.filter((w) => w.kind !== 'rest');
  const [selectedDate, setSelectedDate] = useState(workouts[0]?.date ?? '');
  const selected = workouts.find((w) => w.date === selectedDate) ?? workouts[0];
  const byDate = new Map(workouts.map((w) => [w.date, w]));
  const weeks = (plan.weeks.length ? plan.weeks.map((w) => w.weekStart) : [plan.from]).slice(0, SHOW_WEEKS);
  const used = new Set(workouts.map((w) => w.kind));
  const selectedWeek = selected ? plan.weeks.find((week) => week.weekStart === selected.date.slice(0, 8) + '01') : undefined;
  const selectedWeekByStart = selected
    ? plan.weeks.find((week) => week.weekStart === addDays(selected.date, -((new Date(selected.date + 'T00:00:00Z').getUTCDay() + 6) % 7)))
    : selectedWeek;

  return (
    <div className="space-y-3 text-left">
      <p className="text-center text-xs text-on-surface-variant">{t('Choose a workout to see its details.')}</p>

      <div className="grid grid-cols-[2rem_repeat(7,minmax(0,1fr))] gap-1 px-1 text-center text-on-surface-variant">
        <span />
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="truncate">
            {formatDate(addDays(weeks[0], i), { weekday: 'narrow' })}
          </span>
        ))}
      </div>

      <ul className="space-y-1.5">
        {weeks.map((start, wi) => (
          <li key={start} className="wizard-rise grid grid-cols-[2rem_repeat(7,minmax(0,1fr))] items-center gap-1" style={{ ['--d' as string]: String(0.2 + wi * 0.05) + 's' }}>
            <span className="text-xs font-semibold text-on-surface">
              {wi + 1}
              <span className="block font-normal text-on-surface-variant">{t('wk')}</span>
            </span>
            {Array.from({ length: 7 }, (_, d) => {
              const date = addDays(start, d);
              const w = byDate.get(date);
              const out = date < plan.from || date > plan.to;
              if (!w) {
                return (
                  <span key={date} aria-hidden="true" className={'flex aspect-square min-h-10 items-center justify-center rounded-xl ' + (out ? '' : 'bg-surface-container-low')}>
                    {!out && <span className="h-1 w-1 rounded-full bg-on-surface/20" />}
                  </span>
                );
              }
              const active = selected?.date === date;
              const time = compactDuration(w);
              const distance = w.distanceM != null ? compactDistance(w.distanceM, me.units) : '';
              const accessibleLabel = [
                formatDate(date, { weekday: 'long', month: 'long', day: 'numeric' }),
                stored(w.title),
                KIND_META[w.kind].label,
                w.distanceM != null ? compactDistance(w.distanceM, me.units) : '',
                durationLabel(w) ?? '',
              ].filter(Boolean).join(', ');
              return (
                <button
                  key={date}
                  type="button"
                  aria-label={accessibleLabel}
                  aria-pressed={active}
                  onClick={() => setSelectedDate(date)}
                  className={
                    'flex aspect-square min-h-10 w-full flex-col items-center justify-center rounded-xl border transition ' +
                    KIND_META[w.kind].chip +
                    (active
                      ? ' border-primary ring-2 ring-primary ring-offset-2 ring-offset-surface'
                      : ' border-transparent hover:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary')
                  }
                >
                  <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: 17 }}>
                    {KIND_META[w.kind].icon}
                  </span>
                  <span className="max-w-full truncate px-0.5 text-[9px] font-semibold leading-none tabular-nums">
                    {time ?? distance}
                  </span>
                </button>
              );
            })}
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 pt-1 text-xs text-on-surface-variant">
        {KIND_ORDER.filter((kind) => used.has(kind)).map((kind) => (
          <span key={kind} className="inline-flex items-center gap-1.5">
            <span className={'h-3 w-3 rounded ' + KIND_META[kind].dot} aria-hidden="true" />
            {KIND_META[kind].label}
          </span>
        ))}
      </div>

      {selected && (
        <section
          role="region"
          aria-live="polite"
          aria-labelledby={'plan-workout-' + selected.date}
          className="space-y-3 rounded-2xl border border-outline-variant/30 bg-surface-container-low p-3 text-left md:p-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className={'rounded-full px-2.5 py-1 text-xs font-semibold ' + KIND_META[selected.kind].chip}>
              {KIND_META[selected.kind].label}
            </span>
            <span className="text-xs text-on-surface-variant">
              {formatDate(selected.date, { weekday: 'long', month: 'long', day: 'numeric' })}
            </span>
          </div>
          <h3 id={'plan-workout-' + selected.date} className="text-base font-semibold">
            {stored(selected.title)}
          </h3>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {selected.distanceM != null && <Metric label={t('Distance')} value={compactDistance(selected.distanceM, me.units)} />}
            {durationLabel(selected) && (
              <Metric
                label={selected.durationS != null ? t('Duration') : t('Estimated duration')}
                value={durationLabel(selected)!}
              />
            )}
            {selected.paceSPerKm != null && (
              <Metric
                label={selected.kind === 'tempo' || selected.kind === 'intervals' ? t('Main-set pace') : t('Target pace')}
                value={formatPace(selected.paceSPerKm, me.units)}
              />
            )}
            {selectedWeekByStart && selectedWeekByStart.targetKm > 0 && (
              <Metric
                label={t('Weekly target')}
                value={compactDistance(selectedWeekByStart.targetKm * 1000, me.units)}
              />
            )}
          </div>

          {selectedWeekByStart?.focus && (
            <div>
              <p className="text-[11px] font-medium text-on-surface-variant">{t('Week focus')}</p>
              <p className="text-sm">{stored(selectedWeekByStart.focus)}</p>
            </div>
          )}

          <div>
            <p className="text-[11px] font-medium text-on-surface-variant">{t('Purpose')}</p>
            <p className="text-sm">{PURPOSE[selected.kind]()}</p>
          </div>

          {selected.notes && (
            <div>
              <p className="text-[11px] font-medium text-on-surface-variant">{t('How to run it')}</p>
              <p className="text-sm leading-relaxed">{stored(selected.notes)}</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
