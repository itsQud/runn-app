import { useEffect, useMemo, useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import { api, errorText, type CalendarDay, type Goal } from '../../lib/api';
import { addDays, formatDate, formatDistance, formatMonth, KIND_META, metresToUnit, startOfWeek, todayIso, unitLabel } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { ErrorNote, Icon, Loading } from '../ui';
import { btn } from '../styles';
import { DayModal } from './DayModal';
import { GeneratePlanModal } from './GeneratePlanModal';
import { StatusIcon } from './status';
import { DAY_STATUS } from './statusMeta';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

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
}

export function CalendarView({ runnerId, canEditPlan, canEditAvailability, goal }: Props) {
  const me = useMe();
  const u = me.units;
  const [month, setMonth] = useState(() => monthStart(todayIso()));
  const gridStart = startOfWeek(month);
  const gridEnd = addDays(gridStart, 41);
  const { data, error, loading, reload } = useApi<{ today: string; days: CalendarDay[] }>(`/api/runners/${runnerId}/calendar?from=${gridStart}&to=${gridEnd}`);
  const [openDate, setOpenDate] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [toast, setToast] = useState<string>();
  const [actionError, setActionError] = useState<string>();

  const days = useMemo(() => data?.days ?? [], [data]);
  const today = data?.today ?? todayIso();
  const openDay = days.find((d) => d.date === openDate);
  const monthKey = month.slice(0, 7);

  const monthStats = useMemo(() => {
    const inMonth = days.filter((d) => d.date.startsWith(monthKey));
    const planned = inMonth.filter((d) => d.workout && d.workout.kind !== 'rest').reduce((s, d) => s + (d.workout?.distanceM ?? 0), 0);
    const done = inMonth.reduce((s, d) => s + d.activities.filter((a) => a.isRun).reduce((x, a) => x + (a.distanceM ?? 0), 0), 0);
    const flags = inMonth.filter((d) => d.availability).length;
    return { planned, done, flags };
  }, [days, monthKey]);

  // On phones the agenda starts at the 1st; bring today into view once loaded.
  useEffect(() => {
    if (!data || window.matchMedia('(min-width: 768px)').matches) return;
    document.getElementById(`agenda-${data.today}`)?.scrollIntoView({ block: 'center' });
  }, [data]);

  const clearFuture = async () => {
    if (!window.confirm('Remove all planned workouts from tomorrow on? Past days stay as they are.')) return;
    try {
      const r = await api<{ deleted: number }>(`/api/runners/${runnerId}/plan`, { method: 'DELETE' });
      setToast(`Removed ${r.deleted} planned days.`);
      reload();
    } catch (err) {
      setActionError(errorText(err));
    }
  };

  const weekTotals = (weekStartIdx: number) => {
    const week = days.slice(weekStartIdx, weekStartIdx + 7);
    const planned = week.filter((d) => d.workout && d.workout.kind !== 'rest').reduce((s, d) => s + (d.workout?.distanceM ?? 0), 0);
    const done = week.reduce((s, d) => s + d.activities.filter((a) => a.isRun).reduce((x, a) => x + (a.distanceM ?? 0), 0), 0);
    return { planned, done };
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Previous month" className="p-2 rounded-full hover:bg-surface-container-low" onClick={() => setMonth(shiftMonth(month, -1))}>
            <Icon name="chevron_left" />
          </button>
          <h2 className="font-headline text-xl text-on-surface min-w-44 text-center">{formatMonth(month)}</h2>
          <button type="button" aria-label="Next month" className="p-2 rounded-full hover:bg-surface-container-low" onClick={() => setMonth(shiftMonth(month, 1))}>
            <Icon name="chevron_right" />
          </button>
          {monthKey !== today.slice(0, 7) && (
            <button type="button" className={btn.ghost} onClick={() => setMonth(monthStart(today))}>
              Today
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canEditPlan && (
            <>
              <button type="button" className={btn.secondary} onClick={() => void clearFuture()}>
                <Icon name="delete_sweep" className="text-base" /> Clear upcoming
              </button>
              <button type="button" className={btn.primary} onClick={() => setGenerating(true)}>
                <Icon name="auto_awesome" className="text-base" /> Build plan
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs font-label text-on-surface-variant">
        <span>
          Planned <strong className="text-on-surface">{metresToUnit(monthStats.planned, u).toFixed(0)} {unitLabel(u)}</strong>
        </span>
        <span>
          Ran <strong className="text-on-surface">{metresToUnit(monthStats.done, u).toFixed(0)} {unitLabel(u)}</strong>
        </span>
        {monthStats.flags > 0 && (
          <span>
            Availability notes <strong className="text-on-surface">{monthStats.flags}</strong>
          </span>
        )}
        {canEditAvailability && <span className="text-primary">Tap a day to mark it as low intensity or can’t train.</span>}
        {canEditPlan && !canEditAvailability && <span className="text-primary">Click a day to plan or edit a workout.</span>}
      </div>

      {toast && (
        <p role="status" className="text-sm font-label bg-secondary-container text-on-secondary-container rounded-xl p-3 flex items-center gap-2">
          <Icon name="check_circle" className="text-base" /> {toast}
        </p>
      )}
      <ErrorNote message={error ?? actionError} onRetry={error ? reload : undefined} />
      {loading && !data && <Loading label="Loading calendar…" />}

      {data && (
        <>
          {/* Desktop month grid */}
          <div className="hidden md:block rounded-2xl border border-outline-variant/20 overflow-hidden bg-surface-container-lowest">
            <div className="grid grid-cols-[repeat(7,1fr)_72px] bg-surface-container-low text-xs font-label font-semibold text-on-surface-variant">
              {WEEKDAYS.map((d) => (
                <div key={d} className="px-3 py-2">
                  {d}
                </div>
              ))}
              <div className="px-2 py-2 text-right">Week</div>
            </div>
            {Array.from({ length: 6 }, (_, row) => {
              const totals = weekTotals(row * 7);
              return (
                <div key={row} className="grid grid-cols-[repeat(7,1fr)_72px] border-t border-outline-variant/15">
                  {days.slice(row * 7, row * 7 + 7).map((d) => (
                    <DayCell key={d.date} day={d} today={today} inMonth={d.date.startsWith(monthKey)} onOpen={() => setOpenDate(d.date)} />
                  ))}
                  <div className="px-2 py-2 text-right text-[11px] font-label text-on-surface-variant bg-surface-container-low/50 flex flex-col justify-center">
                    <span className="text-on-surface font-semibold">{metresToUnit(totals.done, u).toFixed(0)}</span>
                    <span>of {metresToUnit(totals.planned, u).toFixed(0)} {unitLabel(u)}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mobile agenda */}
          <ol className="md:hidden space-y-2">
            {days
              .filter((d) => d.date.startsWith(monthKey))
              .map((d) => (
                <li key={d.date} id={`agenda-${d.date}`}>
                  <AgendaRow day={d} today={today} onOpen={() => setOpenDate(d.date)} />
                </li>
              ))}
          </ol>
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
          onChanged={reload}
        />
      )}
      {generating && (
        <GeneratePlanModal
          runnerId={runnerId}
          goal={goal ?? null}
          onClose={() => setGenerating(false)}
          onDone={(msg) => {
            setToast(msg);
            reload();
          }}
        />
      )}
    </div>
  );
}

function availabilityStyle(day: CalendarDay) {
  if (day.availability?.status === 'unavailable') return 'bg-error-container/60';
  if (day.availability?.status === 'low') return 'bg-[#fff3df]';
  return '';
}

function DayCell({ day, today, inMonth, onOpen }: { day: CalendarDay; today: string; inMonth: boolean; onOpen: () => void }) {
  const me = useMe();
  const w = day.workout;
  const ran = day.activities.filter((a) => a.isRun).reduce((s, a) => s + (a.distanceM ?? 0), 0);
  const other = day.activities.filter((a) => !a.isRun);
  const isToday = day.date === today;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${formatDate(day.date, { weekday: 'long', month: 'long', day: 'numeric' })}${w ? `, ${w.title}` : ''}${day.status ? `, ${DAY_STATUS[day.status].label}` : ''}${
        day.availability ? `, ${day.availability.status === 'unavailable' ? 'can’t train' : 'low intensity'}` : ''
      }`}
      className={`relative text-left min-h-[112px] p-2 border-r border-outline-variant/15 hover:bg-primary-fixed/20 focus-visible:outline-2 focus-visible:outline-primary transition-colors ${availabilityStyle(day)} ${
        inMonth ? '' : 'opacity-45'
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
        {day.status && day.status !== 'upcoming' && day.status !== 'rest' && <StatusIcon status={day.status} />}
      </div>
      {day.availability && (
        <p className={`text-[10px] font-label font-semibold mb-1 flex items-center gap-0.5 ${day.availability.status === 'unavailable' ? 'text-on-error-container' : 'text-[#5c3b00]'}`}>
          <Icon name={day.availability.status === 'unavailable' ? 'block' : 'battery_3_bar'} className="text-[12px]" />
          {day.availability.status === 'unavailable' ? 'Can’t train' : 'Low'}
        </p>
      )}
      {w && (
        <div className={`rounded-md px-1.5 py-1 text-[11px] font-label leading-tight ${KIND_META[w.kind].chip}`}>
          <p className="font-semibold truncate">{w.title}</p>
          {w.distanceM != null && <p className="opacity-85">{formatDistance(w.distanceM, me.units, w.distanceM % 1000 ? 1 : 0)}</p>}
        </div>
      )}
      {(ran > 0 || other.length > 0) && (
        <p className="mt-1 text-[11px] font-label text-on-surface flex items-center gap-1">
          <Icon name="directions_run" className="text-[13px] text-primary" />
          {ran > 0 ? formatDistance(ran, me.units) : other[0].type}
        </p>
      )}
    </button>
  );
}

function AgendaRow({ day, today, onOpen }: { day: CalendarDay; today: string; onOpen: () => void }) {
  const me = useMe();
  const w = day.workout;
  const ran = day.activities.filter((a) => a.isRun).reduce((s, a) => s + (a.distanceM ?? 0), 0);
  const isToday = day.date === today;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full flex items-center gap-3 rounded-xl border p-3 text-left ${isToday ? 'border-primary ring-1 ring-primary' : 'border-outline-variant/20'} ${
        availabilityStyle(day) || 'bg-surface-container-lowest'
      }`}
    >
      <div className="w-11 text-center">
        <p className="text-[10px] font-label uppercase text-on-surface-variant">{formatDate(day.date, { weekday: 'short' })}</p>
        <p className={`font-headline text-lg ${isToday ? 'text-primary' : 'text-on-surface'}`}>{Number(day.date.slice(8))}</p>
      </div>
      <div className="flex-1 min-w-0">
        {w ? (
          <p className="text-sm font-label font-semibold text-on-surface truncate flex items-center gap-1.5">
            <span className={`w-2 h-2 rounded-full ${KIND_META[w.kind].dot}`} />
            {w.title}
            {w.distanceM != null && <span className="font-normal text-on-surface-variant">· {formatDistance(w.distanceM, me.units)}</span>}
          </p>
        ) : (
          <p className="text-sm font-label text-on-surface-variant">No workout</p>
        )}
        <p className="text-xs font-label text-on-surface-variant truncate">
          {day.availability ? (day.availability.status === 'unavailable' ? 'Can’t train' : 'Low intensity') + (day.availability.note ? ` · ${day.availability.note}` : '') : ''}
          {ran > 0 ? `${day.availability ? ' · ' : ''}Ran ${formatDistance(ran, me.units)}` : ''}
        </p>
      </div>
      {day.status && day.status !== 'upcoming' && day.status !== 'rest' && <StatusIcon status={day.status} />}
    </button>
  );
}

function CalendarLegend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-label text-on-surface-variant" aria-label="Legend">
      {(['completed', 'partial', 'missed', 'excused', 'unplanned'] as const).map((s) => (
        <li key={s} className="flex items-center gap-1.5">
          <StatusIcon status={s} /> {DAY_STATUS[s].label}
        </li>
      ))}
      <li className="flex items-center gap-1.5">
        <span className="w-3 h-3 rounded-sm bg-error-container" /> Can’t train
      </li>
      <li className="flex items-center gap-1.5">
        <span className="w-3 h-3 rounded-sm bg-[#ffe7c2]" /> Low intensity
      </li>
    </ul>
  );
}
