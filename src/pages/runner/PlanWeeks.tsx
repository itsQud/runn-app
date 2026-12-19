// The first plan at a glance, for the wizard's success page: one row per week, seven day cells.
// A running day shows the session's intensity (colour + icon) and roughly how long it takes.
import type { AiPlan, WorkoutKind } from '../../lib/api';
import { addDays, formatDate, KIND_META } from '../../lib/format';
import { t } from '../../i18n/i18n';

const EASY_PACE_S = 390; // when a session has neither time nor pace: ~6:30/km
const SHOW_WEEKS = 6; // the rest is in the calendar

/** Minutes for a session, rounded to 5. */
function minutes(w: AiPlan['workouts'][number]): number | null {
  const s = w.durationS ?? (w.distanceM ? (w.distanceM / 1000) * (w.paceSPerKm ?? EASY_PACE_S) : null);
  return s ? Math.max(5, Math.round(s / 300) * 5) : null;
}

const INTENSITY: { kinds: WorkoutKind[]; label: () => string }[] = [
  { kinds: ['easy', 'recovery'], label: () => t('Easy') },
  { kinds: ['long'], label: () => t('Long') },
  { kinds: ['tempo', 'intervals', 'race'], label: () => t('Fast') },
];

export function PlanWeeks({ plan }: { plan: Pick<AiPlan, 'weeks' | 'workouts' | 'from' | 'to'> }) {
  const byDate = new Map(plan.workouts.map((w) => [w.date, w]));
  const weeks = (plan.weeks.length ? plan.weeks.map((w) => w.weekStart) : [plan.from]).slice(0, SHOW_WEEKS);
  const used = new Set(plan.workouts.filter((w) => w.kind !== 'rest').map((w) => w.kind));
  return (
    <div className="space-y-3 text-left">
      {/* Weekday header, Monday first */}
      <div className="grid grid-cols-[3.25rem_repeat(7,1fr)] gap-1 md:gap-1.5 px-1 text-center text-on-surface-variant">
        <span />
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="truncate">
            {formatDate(addDays(weeks[0], i), { weekday: 'narrow' })}
          </span>
        ))}
      </div>
      <ul className="space-y-1.5">
        {weeks.map((start, wi) => (
          <li key={start} className="wizard-rise grid grid-cols-[3.25rem_repeat(7,1fr)] items-center gap-1 md:gap-1.5" style={{ ['--d' as string]: `${0.2 + wi * 0.05}s` }}>
            <span className="font-semibold text-on-surface">
              {wi + 1}
              <span className="font-normal text-on-surface-variant"> {t('wk')}</span>
            </span>
            {Array.from({ length: 7 }, (_, d) => {
              const date = addDays(start, d);
              const w = byDate.get(date);
              const run = w && w.kind !== 'rest';
              const out = date < plan.from || date > plan.to;
              return run ? (
                <span key={date} title={`${formatDate(date)} · ${KIND_META[w.kind].label}`} className={`flex aspect-square flex-col items-center justify-center rounded-xl ${KIND_META[w.kind].chip}`}>
                  <span aria-hidden className="material-symbols-outlined" style={{ fontSize: 18 }}>
                    {KIND_META[w.kind].icon}
                  </span>
                  <span className="leading-none tabular-nums" style={{ fontSize: '0.7em' }}>
                    {minutes(w) ? `${minutes(w)}′` : ''}
                  </span>
                </span>
              ) : (
                <span key={date} className={`flex aspect-square items-center justify-center rounded-xl ${out ? '' : 'bg-surface-container-low'}`}>
                  {!out && <span className="h-1 w-1 rounded-[9999px] bg-on-surface/20" />}
                </span>
              );
            })}
          </li>
        ))}
      </ul>
      {/* Legend: what the colours mean */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 pt-1 text-on-surface-variant">
        {INTENSITY.filter((g) => g.kinds.some((k) => used.has(k))).map((g) => (
          <span key={g.kinds[0]} className="inline-flex items-center gap-1.5">
            <span className={`h-3 w-3 rounded-md ${KIND_META[g.kinds[0]].chip}`} /> {g.label()}
          </span>
        ))}
        <span className="inline-flex items-center gap-1">′ = {t('minutes')}</span>
      </div>
    </div>
  );
}
