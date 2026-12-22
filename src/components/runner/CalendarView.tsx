import { useMemo, useState, type AnimationEvent } from 'react';
import './ritmas-features.css';
import { useMe } from '../../auth/AuthContext';
import { api, errorText, type CalendarDay } from '../../lib/api';
import { addDays, formatDate, formatDistance, formatMonth, KIND_META, metresToUnit, startOfWeek, todayIso } from '../../lib/format';
import { changedDays } from '../../lib/planDiff';
import { useApi } from '../../lib/useApi';
import { ErrorNote, Icon, Loading } from '../ui';
import { MeasuredBars } from '../VisualEvidence';
import { ActionBadge } from './ActionBadge';
import { DayModal } from './DayModal';
import { DeletePlanModal } from './PlanActions';
import { UpdatePlan, type PlanStatus, type SwitchPreview } from './PlanSwitch';
import { StatusIcon } from './status';
import { DAY_STATUS } from './statusMeta';
import { num, stored, t, tMaybe, useLang } from '../../i18n/i18n';

// Short weekday names in the current language, Monday first (2024-01-01 was a Monday).
const weekdays = () => Array.from({ length: 7 }, (_, i) => formatDate(`2024-01-0${i + 1}`, { weekday: 'short' }));

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}
function shiftMonth(first: string, delta: number) {
  const [y, m] = first.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 10);
}

interface Props {
  runnerId: string;
  canEditPlan: boolean;
  canEditAvailability: boolean;
  /** Called after the plan or availability changes (e.g. to refresh the Garmin panel). */
  onChanged?: () => void;
  /** Called after “Update” put new weeks in (e.g. to refresh the plan header). */
  onPlanUpdated?: () => void;
}

export function CalendarView({ runnerId, canEditPlan, canEditAvailability, onChanged, onPlanUpdated }: Props) {
  const changed = () => {
    reload();
    plan.reload();
    onChanged?.();
  };
  const me = useMe();
  const u = me.units;
  const [anchor, setAnchor] = useState(todayIso);
  const [view, setView] = useState<'week' | 'month'>('week');
  const lithuanian = useLang() === 'lt';
  const month = monthStart(anchor);
  const weekStart = startOfWeek(anchor);
  const weekEnd = addDays(weekStart, 6);
  const periodStart = view === 'week' ? weekStart : month;
  const periodEnd = view === 'week' ? weekEnd : addDays(shiftMonth(month, 1), -1);
  const move = (offset: number) => setAnchor(view === 'week' ? addDays(anchor, offset * 7) : shiftMonth(month, offset));
  const previous = view === 'week' ? (lithuanian ? 'Ankstesnė savaitė' : 'Previous week') : t('Previous month');
  const next = view === 'week' ? t('Next week') : t('Next month');
  const monthLabel = lithuanian ? 'Mėnuo' : 'Month';
  const gridStart = startOfWeek(month);
  const gridEnd = addDays(gridStart, 41);
  const { data, error, loading, reload } = useApi<{ today: string; days: CalendarDay[] }>(`/api/runners/${runnerId}/calendar?from=${gridStart}&to=${gridEnd}`);
  const plan = useApi<PlanStatus>(canEditPlan ? `/api/runners/${runnerId}/plan` : null);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);
  const [toast, setToast] = useState<string>();
  // The button that started a running update; it keeps its shape until the calendar is new.
  const [busy, setBusy] = useState<'icon' | 'text' | null>(null);
  const [failed, setFailed] = useState<string>();
  const [announced, setAnnounced] = useState(''); // for screen readers only
  // Days the last update changed: each lights up the first time it is seen, then leaves the set.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const seen = (date: string) => setFresh((f) => new Set([...f].filter((d) => d !== date)));
  const [dialog, setDialog] = useState<'delete' | null>(null);

  const hasWindow = data?.days[0]?.date === gridStart;
  const days = useMemo(() => hasWindow ? data?.days ?? [] : [], [data, hasWindow]);
  const today = data?.today ?? todayIso();
  const openDay = days.find((d) => d.date === openDate);
  const monthKey = month.slice(0, 7);
  const weekDays=days.filter((d) => d.date >= weekStart && d.date <= weekEnd);

  const periodStats = useMemo(() => {
    const inMonth = days.filter((d) => d.date >= periodStart && d.date <= periodEnd);
    const plannedRows=inMonth.flatMap(d=>d.workout&&d.workout.kind!=='rest'?[d.workout]:[]);
    const runRows=inMonth.flatMap(d=>d.activities.filter(a=>a.isRun));
    const total=(rows:{distanceM?:number|null}[])=>{
      const known=rows.flatMap(r=>r.distanceM!=null&&Number.isFinite(r.distanceM)&&r.distanceM>=0?[r.distanceM]:[]);
      return {metres:known.length?known.reduce((s,x)=>s+x,0):null,partial:known.length<rows.length};
    };
    return {planned:total(plannedRows),done:total(runRows),flags:inMonth.filter(d=>d.availability).length};
  }, [days, periodStart, periodEnd]);

  // Deleting never touches today or the past, so the shown period is cut to start tomorrow at the earliest.
  const tomorrow = addDays(today, 1);
  const deleteFrom = periodStart > tomorrow ? periodStart : tomorrow;
  const deleteRange = days.some((d) => d.workout && d.date >= deleteFrom && d.date <= periodEnd) ? { from: deleteFrom, to: periodEnd } : null;
  const hasUpcoming = days.some((d) => d.workout && d.date >= tomorrow);

  // The coming weeks were written without a run that went well past the plan.
  const needsUpdate = hasUpcoming && Boolean(plan.data?.ranMore) && !plan.data?.pending;
  const updateLabel = needsUpdate ? `${t('Update')}. ${t('A recent run went past the plan: update the coming workouts')}` : t('Update');

  const planChanged = (message: string) => {
    setDialog(null);
    setToast(message);
    changed();
  };

  /** “Update”: has the current plan's next weeks written again and puts them straight in the calendar. */
  const updateNow = async () => {
    if (busy || !plan.data) return;
    setBusy(asIcon ? 'icon' : 'text');
    setFailed(undefined);
    setToast(undefined);
    setAnnounced('');
    setFresh(new Set());
    try {
      const { preview } = await api<{ preview: SwitchPreview }>(`/api/runners/${runnerId}/plan/preview`, { method: 'POST', json: { planId: plan.data.plan.id, start: 'tomorrow', update: true } });
      await api(`/api/runners/${runnerId}/plan/apply`, { method: 'POST', json: { draftId: preview.id } });
      const days = changedDays(preview.current.workouts, preview.workouts, preview.from);
      setFresh(new Set(days));
      // Lit-up days show the update themselves; without any, a line says it went through.
      if (days.length) setAnnounced(t('The plan is updated.'));
      else setToast(t('The plan is updated.'));
      changed();
      onPlanUpdated?.();
    } catch (err) {
      setFailed(errorText(err));
    } finally {
      setBusy(null);
    }
  };
  // A trainer still looks the new weeks over first: the calendar is someone else's, and they can't go back.
  const startUpdate = () => (me.id === runnerId ? void updateNow() : setUpdating(true));
  // Icon while the days load too, so the toolbar doesn't jump when they arrive.
  const asIcon = busy ? busy === 'icon' : hasUpcoming || !hasWindow;

  const weekTotals = (weekStartIdx: number) => {
    const week = days.slice(weekStartIdx, weekStartIdx + 7);
    const planned = week.filter((d) => d.workout && d.workout.kind !== 'rest').reduce((s, d) => s + (d.workout?.distanceM ?? 0), 0);
    const done = week.reduce((s, d) => s + d.activities.filter((a) => a.isRun).reduce((x, a) => x + (a.distanceM ?? 0), 0), 0);
    return { planned, done };
  };

  return (
    <div className="ritmas-feature ritmas-calendar">
      <header className="ritmas-feature-head ritmas-calendar-head">
        <div>
          <p className="ritmas-kicker">{t('Calendar')}</p>
          <h2 className="ritmas-feature-title" aria-live="polite">
            {view === 'week' ? `${formatDate(weekStart, { month: 'short', day: 'numeric' })} – ${formatDate(weekEnd, { month: 'short', day: 'numeric' })}` : formatMonth(month)}
          </h2>
        </div>
        <div className="ritmas-calendar-controls">
          <div className="ritmas-segment">
            <button type="button" aria-pressed={view === 'week'} onClick={() => setView('week')}>{t('Week')}</button>
            <button type="button" aria-pressed={view === 'month'} onClick={() => setView('month')}>{monthLabel}</button>
          </div>
          <div className="ritmas-calendar-nav">
            <button type="button" className="ritmas-nav-icon" aria-label={previous} onClick={() => move(-1)}><Icon name="chevron_left" /></button>
            <button type="button" className="ritmas-nav-icon" aria-label={next} onClick={() => move(1)}><Icon name="chevron_right" /></button>
            <button type="button" className="ritmas-neutral-button" onClick={() => setAnchor(today)}>{t('Today')}</button>
          </div>
          {canEditPlan && (
            <div className="ritmas-calendar-nav ritmas-calendar-plan" role="group" aria-label={t('Plan')}>
              <button
                type="button"
                className={asIcon ? 'ritmas-nav-icon ritmas-icon-action' : 'ritmas-neutral-button ritmas-plan-action'}
                aria-label={busy ? t('Updating the plan…') : asIcon ? updateLabel : undefined}
                title={busy ? t('Updating the plan…') : asIcon ? updateLabel : undefined}
                aria-busy={busy != null}
                aria-disabled={busy != null}
                onClick={startUpdate}
              >
                {busy && <span className="ritmas-aurora" aria-hidden="true"><span /></span>}
                {asIcon ? <Icon name="refresh" /> : <><Icon name="event_available" className="text-base" /> {t('Build plan')}</>}
                {asIcon && <ActionBadge show={needsUpdate} />}
              </button>
              <button type="button" className="ritmas-nav-icon" aria-label={t('Delete')} title={t('Delete')} onClick={() => setDialog('delete')}>
                <Icon name="delete" />
              </button>
            </div>
          )}
        </div>
      </header>
      <div className="ritmas-calendar-overview">
        <div className="min-w-0 flex-1">
          <MeasuredBars label={view==='week'?t('Week'):monthLabel}
            rows={[
              {label:t('Planned'), value:hasWindow?periodStats.planned.metres:null, reference:true,
                display:hasWindow&&periodStats.planned.metres!=null?formatDistance(periodStats.planned.metres,u):'–'},
              {label:t('Ran'), value:hasWindow?periodStats.done.metres:null,
                display:hasWindow&&periodStats.done.metres!=null?formatDistance(periodStats.done.metres,u):'–'},
            ]}/>
          <div className="mt-1 flex flex-wrap gap-2 text-xs text-on-surface-variant">
            {periodStats.flags>0&&<span>{t('Availability notes')}: {periodStats.flags}</span>}
            {(periodStats.planned.partial||periodStats.done.partial)&&<span>{lithuanian?'Kai kurių atstumų nėra':'Some distances missing'}</span>}
          </div>
        </div>
      </div>

      <p role="status" className="sr-only">{busy ? t('Updating the plan…') : announced}</p>
      {toast && (
        <p role="status" className="text-sm font-label bg-secondary-container text-on-secondary-container rounded-xl p-3 flex items-center gap-2">
          <Icon name="check_circle" className="text-base" /> {toast}
        </p>
      )}
      <ErrorNote message={failed} />
      <ErrorNote message={error} onRetry={reload} />
      {loading && !hasWindow && !error && <Loading label={t('Loading calendar…')} />}

      {hasWindow && (
        <>
          {view === 'week' ? (
            <ol className="ritmas-week-agenda" aria-label={t('Week')}>
              {weekDays.map((d) => (
                <li key={d.date}>
                  <AgendaRow day={d} today={today} fresh={fresh.has(d.date)} onSeen={() => seen(d.date)} onOpen={() => setOpenDate(d.date)} />
                </li>
              ))}
            </ol>
          ) : (<>
          {/* Desktop month grid */}
          <div className="ritmas-month-grid hidden md:block">
            <div className="ritmas-month-grid-header grid grid-cols-[repeat(7,minmax(0,1fr))_72px] bg-surface-container-low text-xs font-label font-semibold text-on-surface-variant">
              {weekdays().map((d) => (
                <div key={d} className="px-3 py-2">
                  {d}
                </div>
              ))}
              <div className="px-2 py-2 text-right">{t('Week')}</div>
            </div>
            {Array.from({ length: 6 }, (_, row) => {
              const totals = weekTotals(row * 7);
              return (
                <div key={row} className="grid grid-cols-[repeat(7,minmax(0,1fr))_72px] border-t border-outline-variant/15">
                  {days.slice(row * 7, row * 7 + 7).map((d) => (
                    <DayCell key={d.date} day={d} today={today} outside={d.date.slice(0, 7) !== month.slice(0, 7)} fresh={fresh.has(d.date)} onSeen={() => seen(d.date)} onOpen={() => setOpenDate(d.date)} />
                  ))}
                  <div className="px-2 py-2 text-right text-[11px] font-label text-on-surface-variant bg-surface-container-low/50 flex flex-col justify-center">
                    {totals.done > 0 || totals.planned > 0 ? (
                      <>
                        <span className="text-on-surface font-semibold">{num(metresToUnit(totals.done, u), wholeOrTenth(totals.done))}</span>
                        <span>{t('of {distance}', { distance: formatDistance(totals.planned, u, wholeOrTenth(totals.planned)) })}</span>
                      </>
                    ) : (
                      <span aria-hidden="true">–</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mobile agenda */}
          <ol className="ritmas-month-agenda md:hidden space-y-2">
            {days
              .filter((d) => d.date.startsWith(monthKey))
              .map((d) => (
                <li key={d.date} id={`agenda-${d.date}`}>
                  <AgendaRow day={d} today={today} fresh={fresh.has(d.date)} onSeen={() => seen(d.date)} onOpen={() => setOpenDate(d.date)} />
                </li>
              ))}
          </ol>
          </>)}
          <CalendarLegend days={view === 'week' ? weekDays : days} />
        </>
      )}

      {openDay && (
        <DayModal
          runnerId={runnerId}
          day={openDay}
          today={today}
          canEditPlan={canEditPlan}
          canEditAvailability={canEditAvailability}
          onClose={() => setOpenDate(null)}
          onChanged={changed}
        />
      )}
      {dialog === 'delete' && <DeletePlanModal runnerId={runnerId} view={view} range={deleteRange} onClose={() => setDialog(null)} onDone={planChanged} />}
      {updating && (
        <UpdatePlan
          runnerId={runnerId}
          self={me.id === runnerId}
          onClose={() => setUpdating(false)}
          onChanged={() => {
            planChanged(t('The plan is updated.'));
            onPlanUpdated?.();
          }}
        />
      )}
    </div>
  );
}

function availabilityStyle(day: CalendarDay) {
  if (day.availability?.status === 'unavailable') return 'bg-error-container/60';
  if (day.availability?.status === 'low') return 'bg-warning-container';
  return '';
}

/** Bright green that settles into the calendar's own colours over 10 seconds. */
const freshProps = (fresh: boolean | undefined, onSeen: (() => void) | undefined) =>
  fresh ? { 'data-fresh': true, onAnimationEnd: (e: AnimationEvent) => e.animationName === 'ritmas-fresh' && onSeen?.() } : {};

function DayCell({ day, today, outside, fresh, onSeen, onOpen }: { day: CalendarDay; today: string; outside: boolean; fresh: boolean; onSeen: () => void; onOpen: () => void }) {
  const me = useMe();
  const w = day.workout;
  const ran = day.activities.filter((a) => a.isRun).reduce((s, a) => s + (a.distanceM ?? 0), 0);
  const other = day.activities.filter((a) => !a.isRun);
  const isToday = day.date === today;
  // Only today is in colour. Past: darker grey cell, grey content. Future: white cell, grey content.
  const isPast = day.date < today;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${formatDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}${w ? `, ${stored(w.title)}` : ''}${day.status ? `, ${DAY_STATUS[day.status].label}` : ''}${
        day.availability ? `, ${day.availability.status === 'unavailable' ? t('Can’t train') : t('Low intensity')}` : ''
      }`}
      aria-current={isToday ? 'date' : undefined}
      data-availability={day.availability?.status}
      {...freshProps(fresh, onSeen)}
      className={`ritmas-day-cell relative flex flex-col justify-start min-w-0 text-left min-h-[112px] p-2 border-r border-outline-variant/15 hover:bg-primary-fixed/20 focus-visible:outline-2 focus-visible:outline-primary transition-colors ${
        isToday ? availabilityStyle(day) || 'bg-primary-fixed/25' : isPast ? 'bg-surface-container-high' : 'bg-surface-container-lowest'
      }`}
    >
      <div className="flex items-center justify-between mb-1.5">
        <span
          className={`text-xs font-label w-6 h-6 rounded-full flex items-center justify-center ${
            isToday ? 'bg-primary text-on-primary font-bold' : outside ? 'text-outline' : 'text-on-surface font-semibold'
          }`}
        >
          {Number(day.date.slice(8))}
        </span>
        {day.status && day.status !== 'upcoming' && day.status !== 'rest' && (
          <span className={isToday ? '' : 'grayscale opacity-60'}>
            <StatusIcon status={day.status} />
          </span>
        )}
      </div>
      {day.availability && (
        <p className={`text-[11px] font-label font-semibold mb-1 flex items-center gap-0.5 ${!isToday ? 'text-on-surface-variant' : day.availability.status === 'unavailable' ? 'text-on-error-container' : 'text-on-warning-container'}`}>
          <Icon name={day.availability.status === 'unavailable' ? 'block' : 'battery_3_bar'} className="text-[12px]" />
          {day.availability.status === 'unavailable' ? t('Can’t train') : t('Low')}
        </p>
      )}
      {w && (
        <div className={`rounded-md px-1.5 py-1 text-[11px] font-label leading-tight ${isToday ? KIND_META[w.kind].chip : isPast ? 'bg-surface-container-highest text-on-surface-variant' : 'bg-surface-container text-on-surface-variant'}`}>
          <p className="font-semibold line-clamp-2">{stored(w.title)}</p>
          {w.distanceM != null && <p>{formatDistance(w.distanceM, me.units, w.distanceM % 1000 ? 1 : 0)}</p>}
        </div>
      )}
      {(ran > 0 || other.length > 0) && (
        <p className={`mt-1 min-w-0 text-[11px] font-label flex items-center gap-1 ${isToday ? 'text-on-surface' : 'text-on-surface-variant'}`}>
          <Icon name="directions_run" className={`shrink-0 text-[13px] ${isToday ? 'text-primary' : 'text-on-surface-variant'}`} />
          <span className="truncate">{ran > 0 ? formatDistance(ran, me.units) : tMaybe(other[0].type)}</span>
        </p>
      )}
    </button>
  );
}

function AgendaRow({ day, today, fresh, onSeen, onOpen, savedWorkoutLabel }: { day: CalendarDay; today: string; fresh?: boolean; onSeen?: () => void; onOpen: () => void; savedWorkoutLabel?: string }) {
  const me = useMe();
  const w = day.workout;
  const ran = day.activities.filter((a) => a.isRun).reduce((s, a) => s + (a.distanceM ?? 0), 0);
  const isToday = day.date === today;
  const isPast = day.date < today;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={isToday ? 'date' : undefined}
      data-availability={day.availability?.status}
      {...freshProps(fresh, onSeen)}
      className={`ritmas-agenda-row w-full flex items-center gap-3 rounded-xl border p-3 text-left ${isToday ? 'border-primary ring-1 ring-primary' : 'border-outline-variant/20'} ${
        availabilityStyle(day) || (isPast ? 'bg-surface-container-low' : 'bg-surface-container-lowest')
      }`}
    >
      <div className="ritmas-agenda-date w-11 shrink-0 text-center">
        <p className="text-[11px] font-label uppercase text-on-surface-variant">{formatDate(day.date, { weekday: 'short' })}</p>
        <p className={`font-headline text-lg ${isToday ? 'text-primary' : 'text-on-surface'}`}>{Number(day.date.slice(8))}</p>
      </div>
      <div className="flex-1 min-w-0">
        {savedWorkoutLabel && <p className="mb-0.5 text-xs text-on-surface-variant">{savedWorkoutLabel}</p>}
        {w ? (
          <p className={`text-sm font-label font-semibold flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${isPast ? 'text-on-surface-variant' : 'text-on-surface'}`}>
            <span className={`w-2 h-2 rounded-full ${isPast ? 'bg-outline' : KIND_META[w.kind].dot}`} />
            <span className="min-w-0 break-words">{stored(w.title)}</span>
            {w.distanceM != null && <span className="font-normal text-on-surface-variant">{formatDistance(w.distanceM, me.units)}</span>}
          </p>
        ) : (
          <p className="text-sm font-label text-on-surface-variant">{t('No workout')}</p>
        )}
        <p className="text-xs font-label text-on-surface-variant truncate">
          {day.availability ? (day.availability.status === 'unavailable' ? t('Can’t train') : t('Low intensity')) + (day.availability.note ? ` · ${stored(day.availability.note)}` : '') : ''}
          {ran > 0 ? `${day.availability ? ' · ' : ''}${t('Ran {distance}', { distance: formatDistance(ran, me.units) })}` : ''}
        </p>
      </div>
      {day.status && day.status !== 'upcoming' && day.status !== 'rest' && <StatusIcon status={day.status} />}
      <Icon name="chevron_right" className="ritmas-agenda-chevron text-base" />
    </button>
  );
}

// Week totals agree with the overview: 12.5 km is not rounded to 13.
const wholeOrTenth = (metres: number) => (metres % 1000 ? 1 : 0);

/** Explains only the marks that are on screen now. */
function CalendarLegend({ days }: { days: CalendarDay[] }) {
  const statuses = (['completed', 'partial', 'missed', 'excused', 'unplanned'] as const).filter((s) => days.some((d) => d.status === s));
  const cannot = days.some((d) => d.availability?.status === 'unavailable');
  const low = days.some((d) => d.availability && d.availability.status !== 'unavailable');
  if (!statuses.length && !cannot && !low) return null;
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-label text-on-surface-variant" aria-label={t('Legend')}>
      {statuses.map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <StatusIcon status={s} /> {DAY_STATUS[s].label}
        </li>
      ))}
      {cannot && (
        <li className="flex items-center gap-1.5">
          <span className="ritmas-availability-mark" data-availability="unavailable" /> {t('Can’t train')}
        </li>
      )}
      {low && (
        <li className="flex items-center gap-1.5">
          <span className="ritmas-availability-mark" data-availability="low" /> {t('Low intensity')}
        </li>
      )}
    </ul>
  );
}
