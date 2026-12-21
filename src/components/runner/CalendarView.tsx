import { useMemo, useState } from 'react';
import './ritmas-features.css';
import { useMe } from '../../auth/AuthContext';
import { type CalendarDay, type Goal } from '../../lib/api';
import { addDays, formatDate, formatDistance, formatMonth, KIND_META, metresToUnit, startOfWeek, todayIso } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { ErrorNote, Icon, Loading } from '../ui';
import { btn } from '../styles';
import { MeasuredBars } from '../VisualEvidence';
import { DayModal } from './DayModal';
import { GeneratePlanModal } from './GeneratePlanModal';
import { DeletePlanModal, UpdateWeekModal } from './PlanActions';
import { StatusIcon } from './status';
import { DAY_STATUS } from './statusMeta';
import { num, stored, t, tMaybe, useLang } from '../../i18n/i18n';
import { PlanBuildScreen } from '../../pages/runner/PlanBuild';
import { canOpenRunnCoach, defaultsToRunnCoach } from '../../lib/adaptiveCoachEntry';
import { adaptiveCalendarLabel, visibleAdaptiveCalendarSessions, type AdaptiveCalendarPreview } from '../../lib/adaptiveCalendar';
import { href } from '../../router';
import { useIntegrationsOptional } from '../../integrations/IntegrationsContext';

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
  goal?: Goal | null;
  /** Called after the plan or availability changes (e.g. to refresh the Garmin panel). */
  onChanged?: () => void;
}

export function CalendarView({ runnerId, canEditPlan, canEditAvailability, goal, onChanged }: Props) {
  const changed = () => {
    reload();
    if (runnCoachAvailable) adaptive.reload();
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
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [building, setBuilding] = useState(false);
  const { garmin } = useIntegrationsOptional();
  const runnCoachDefault=me.id===runnerId&&defaultsToRunnCoach(me);
  const runnCoachAvailable=me.id===runnerId&&canOpenRunnCoach(me);
  const adaptive=useApi<AdaptiveCalendarPreview>(runnCoachAvailable ? '/api/adaptive-coach' : null);
  const ownRunnPlan = me.id === runnerId && me.role === 'runner' && Boolean(me.runnTrainer?.active) && !me.coachId;
  const [toast, setToast] = useState<string>();
  const [dialog, setDialog] = useState<'delete' | 'update' | null>(null);

  const hasWindow = data?.days[0]?.date === gridStart;
  const days = useMemo(() => hasWindow ? data?.days ?? [] : [], [data, hasWindow]);
  const today = data?.today ?? todayIso();
  const openDay = days.find((d) => d.date === openDate);
  const monthKey = month.slice(0, 7);
  const weekDays=days.filter((d) => d.date >= weekStart && d.date <= weekEnd);
  const suggestions=visibleAdaptiveCalendarSessions(
    runnCoachAvailable && view === 'week' && !adaptive.loading && !adaptive.error ? adaptive.data : undefined,
    today,
    weekDays,
  );
  const proposalLabel=lithuanian ? 'RUNN trenerio pasiūlymas' : 'RUNN coach suggestion';
  const savedWorkoutLabel=lithuanian ? 'Kalendoriuje išsaugota treniruotė' : 'Saved calendar workout';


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

  const updatePlan = () => {
    if (runnCoachDefault) {
      if (adaptive.data && !adaptive.data.profile) window.location.hash = href.adaptiveCoach;
      else setDialog('update');
    } else if (ownRunnPlan) {
      if (me.profile?.completed) setBuilding(true);
      else window.location.hash = href.welcome;
    } else setGenerating(true);
  };
  const planChanged = (message: string) => {
    setDialog(null);
    setToast(message);
    changed();
  };

  const weekTotals = (weekStartIdx: number) => {
    const week = days.slice(weekStartIdx, weekStartIdx + 7);
    const planned = week.filter((d) => d.workout && d.workout.kind !== 'rest').reduce((s, d) => s + (d.workout?.distanceM ?? 0), 0);
    const done = week.reduce((s, d) => s + d.activities.filter((a) => a.isRun).reduce((x, a) => x + (a.distanceM ?? 0), 0), 0);
    return { planned, done };
  };

  return (
    <div className="ritmas-feature ritmas-calendar">
      <header className="ritmas-feature-head">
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
            <div className="ritmas-calendar-nav" role="group" aria-label={t('Plan')}>
              <button type="button" className="ritmas-neutral-button ritmas-plan-action" disabled={runnCoachDefault && adaptive.loading} onClick={updatePlan}>
                <Icon name={hasUpcoming ? 'refresh' : 'auto_awesome'} className="text-base" /> {hasUpcoming ? t('Update') : t('Build plan')}
              </button>
              <button type="button" className="ritmas-neutral-button ritmas-plan-action" onClick={() => setDialog('delete')}>
                <Icon name="delete" className="text-base" /> {t('Delete')}
              </button>
            </div>
          )}
        </div>
      </header>
      <div className="ritmas-calendar-overview">
        <div className="min-w-0 flex-1 rounded-xl border border-outline-variant bg-surface-container p-3">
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
        {runnCoachAvailable && (
          <div className="ritmas-feature-actions">
            <a className={btn.secondary} href={href.adaptiveCoach}><Icon name="auto_awesome" className="text-base" /> {t('Runn coach')}</a>
          </div>
        )}
      </div>

      {toast && (
        <p role="status" className="text-sm font-label bg-secondary-container text-on-secondary-container rounded-xl p-3 flex items-center gap-2">
          <Icon name="check_circle" className="text-base" /> {toast}
        </p>
      )}
      <ErrorNote message={error} onRetry={reload} />
      {loading && !hasWindow && !error && <Loading label={t('Loading calendar…')} />}

      {hasWindow && (
        <>
          {view === 'week' ? (
            <ol className="ritmas-week-agenda" aria-label={t('Week')}>
              {weekDays.map((d) => {
                const suggestion=suggestions.get(d.date);
                return (
                  <li key={d.date}>
                    <AgendaRow day={d} today={today} onOpen={() => setOpenDate(d.date)}
                      savedWorkoutLabel={suggestion && d.workout ? savedWorkoutLabel : undefined} />
                    {suggestion && (
                      <div className="ritmas-adaptive-calendar-note ml-4 mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl border border-dashed border-outline-variant bg-surface-container-low px-3 py-2 text-sm sm:ml-12"
                        data-adaptive-suggestion={d.date}>
                        <span className="text-xs font-semibold text-on-surface-variant">{proposalLabel}</span>
                        <span className="font-semibold">{adaptiveCalendarLabel(suggestion.kind, lithuanian)} · {suggestion.minutes} min{lithuanian ? '.' : ''}</span>
                      </div>
                    )}
                  </li>
                );
              })}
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
                    <DayCell key={d.date} day={d} today={today} onOpen={() => setOpenDate(d.date)} />
                  ))}
                  <div className="px-2 py-2 text-right text-[11px] font-label text-on-surface-variant bg-surface-container-low/50 flex flex-col justify-center">
                    <span className="text-on-surface font-semibold">{num(metresToUnit(totals.done, u), 0)}</span>
                    <span>{t('of {distance}', { distance: formatDistance(totals.planned, u, 0) })}</span>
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
                  <AgendaRow day={d} today={today} onOpen={() => setOpenDate(d.date)} />
                </li>
              ))}
          </ol>
          </>)}
          <CalendarLegend />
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
      {dialog === 'update' && <UpdateWeekModal onClose={() => setDialog(null)} onDone={planChanged} />}
      {building && <PlanBuildScreen garminOn={Boolean(garmin?.connected)} onClose={() => { setBuilding(false); changed(); }} />}
      {generating && (
        <GeneratePlanModal
          runnerId={runnerId}
          goal={goal ?? null}
          onClose={() => setGenerating(false)}
          onDone={(msg) => {
            setToast(msg);
            changed();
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

function DayCell({ day, today, onOpen }: { day: CalendarDay; today: string; onOpen: () => void }) {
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
      className={`ritmas-day-cell relative flex flex-col justify-start min-w-0 text-left min-h-[112px] p-2 border-r border-outline-variant/15 hover:bg-primary-fixed/20 focus-visible:outline-2 focus-visible:outline-primary transition-colors ${
        isToday ? availabilityStyle(day) || 'bg-primary-fixed/25' : isPast ? 'bg-surface-container-high' : 'bg-surface-container-lowest'
      }`}
    >
      <div className="flex items-center justify-between mb-1.5">
        <span
          className={`text-xs font-label w-6 h-6 rounded-full flex items-center justify-center ${
            isToday ? 'bg-primary text-on-primary font-bold' : 'text-on-surface-variant'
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
        <p className={`text-[10px] font-label font-semibold mb-1 flex items-center gap-0.5 ${!isToday ? 'text-on-surface-variant' : day.availability.status === 'unavailable' ? 'text-on-error-container' : 'text-on-warning-container'}`}>
          <Icon name={day.availability.status === 'unavailable' ? 'block' : 'battery_3_bar'} className="text-[12px]" />
          {day.availability.status === 'unavailable' ? t('Can’t train') : t('Low')}
        </p>
      )}
      {w && (
        <div className={`rounded-md px-1.5 py-1 text-[11px] font-label leading-tight ${isToday ? KIND_META[w.kind].chip : isPast ? 'bg-surface-container-highest text-on-surface-variant' : 'bg-surface-container text-on-surface-variant'}`}>
          <p className="font-semibold truncate">{stored(w.title)}</p>
          {w.distanceM != null && <p className="opacity-85">{formatDistance(w.distanceM, me.units, w.distanceM % 1000 ? 1 : 0)}</p>}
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

function AgendaRow({ day, today, onOpen, savedWorkoutLabel }: { day: CalendarDay; today: string; onOpen: () => void; savedWorkoutLabel?: string }) {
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
      className={`ritmas-agenda-row w-full flex items-center gap-3 rounded-xl border p-3 text-left ${isToday ? 'border-primary ring-1 ring-primary' : 'border-outline-variant/20'} ${
        availabilityStyle(day) || (isPast ? 'bg-surface-container-low' : 'bg-surface-container-lowest')
      }`}
    >
      <div className="ritmas-agenda-date w-11 shrink-0 text-center">
        <p className="text-[10px] font-label uppercase text-on-surface-variant">{formatDate(day.date, { weekday: 'short' })}</p>
        <p className={`font-headline text-lg ${isToday ? 'text-primary' : 'text-on-surface'}`}>{Number(day.date.slice(8))}</p>
      </div>
      <div className="flex-1 min-w-0">
        {savedWorkoutLabel && <p className="mb-0.5 text-xs text-on-surface-variant">{savedWorkoutLabel}</p>}
        {w ? (
          <p className={`text-sm font-label font-semibold flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${isPast ? 'text-on-surface-variant' : 'text-on-surface'}`}>
            <span className={`w-2 h-2 rounded-full ${isPast ? 'bg-outline-variant' : KIND_META[w.kind].dot}`} />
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

function CalendarLegend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-label text-on-surface-variant" aria-label={t('Legend')}>
      {(['completed', 'partial', 'missed', 'excused', 'unplanned'] as const).map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <StatusIcon status={s} /> {DAY_STATUS[s].label}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className="w-3 h-3 rounded-sm bg-error-container" /> {t('Can’t train')}
      </li>
      <li className="flex items-center gap-1.5">
        <span className="w-3 h-3 rounded-sm bg-warning-container" /> {t('Low intensity')}
      </li>
    </ul>
  );
}
