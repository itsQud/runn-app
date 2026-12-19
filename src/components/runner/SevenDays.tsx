// Calendar's main card: yesterday, today and the next five days at a glance. Each day shows the
// planned session as an icon and distance, whether it was done, and opens the day on tap.
import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import type { CalendarDay } from '../../lib/api';
import { addDays, formatDate, formatDistance, KIND_META, todayIso } from '../../lib/format';
import { useApi } from '../../lib/useApi';
import { stored, t } from '../../i18n/i18n';
import { Card, Icon, Loading } from '../ui';
import { hero } from '../styles';
import { DayModal } from './DayModal';
import { StatusIcon } from './status';

export function SevenDays({ runnerId, canEditPlan, version, onChanged }: { runnerId: string; canEditPlan: boolean; version?: number; onChanged?: () => void }) {
  const me = useMe();
  const today = todayIso();
  const from = addDays(today, -1);
  const { data, reload } = useApi<{ today: string; days: CalendarDay[] }>(`/api/runners/${runnerId}/calendar?from=${from}&to=${addDays(today, 5)}&v=${version ?? 0}`);
  const [open, setOpen] = useState<string | null>(null);
  const days = data?.days ?? [];
  const openDay = days.find((d) => d.date === open);
  const todayDay = days.find((d) => d.date === today);
  const w = todayDay?.workout;

  return (
    <Card className={`p-4 md:p-6 ${hero}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[11px] font-label font-bold uppercase tracking-widest text-primary">{t('Next days')}</p>
        {w && w.kind !== 'rest' && (
          <p className="truncate text-sm font-label text-on-surface">
            <span className="text-on-surface-variant">{t('Today')}:</span> <span className="font-semibold">{stored(w.title)}</span>
            {w.distanceM != null && ` · ${formatDistance(w.distanceM, me.units, 0)}`}
          </p>
        )}
      </div>
      {!data ? (
        <Loading />
      ) : (
        <div className="mt-3 grid grid-cols-7 gap-1.5 md:gap-3">
          {days.map((d) => {
            const isToday = d.date === today;
            const isPast = d.date < today;
            const wk = d.workout;
            const session = wk && wk.kind !== 'rest';
            const flag = d.availability?.status;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => setOpen(d.date)}
                aria-label={`${formatDate(d.date, { weekday: 'long', month: 'long', day: 'numeric' })}: ${wk ? stored(wk.title) : t('Nothing planned')}`}
                className={`relative flex flex-col items-center rounded-2xl px-1 py-2 md:py-3 transition-colors ${
                  isToday
                    ? 'bg-primary text-on-primary shadow-md'
                    : flag === 'unavailable'
                      ? 'bg-error-container/60 text-on-surface'
                      : flag === 'low'
                        ? 'bg-warning-container text-on-surface'
                        : isPast
                          ? 'bg-surface-container text-on-surface-variant'
                          : 'bg-surface-container-lowest text-on-surface hover:bg-surface-container-low'
                }`}
              >
                <span className={`text-[10px] md:text-xs font-label uppercase ${isToday ? 'text-on-primary/80' : 'text-on-surface-variant'}`}>
                  {formatDate(d.date, { weekday: 'short' })}
                </span>
                <span className="font-headline text-lg md:text-2xl leading-tight tabular-nums">{Number(d.date.slice(8))}</span>
                <span
                  className={`mt-1 flex h-8 w-8 md:h-10 md:w-10 items-center justify-center rounded-full ${
                    session ? (isToday ? 'bg-on-primary/15' : KIND_META[wk.kind].chip) : isToday ? 'bg-on-primary/10' : 'bg-surface-container-high'
                  }`}
                >
                  <Icon name={session ? KIND_META[wk.kind].icon : flag === 'unavailable' ? 'block' : 'bedtime'} className="text-lg md:text-xl" />
                </span>
                <span className={`mt-1 text-[10px] md:text-xs font-label tabular-nums ${isToday ? 'text-on-primary' : ''}`}>
                  {session && wk.distanceM != null ? formatDistance(wk.distanceM, me.units, 0) : '–'}
                </span>
                <span className="hidden md:block mt-0.5 w-full truncate text-center text-[11px] font-label opacity-80">{wk ? stored(wk.title) : ''}</span>
                {d.status && ['completed', 'partial', 'missed'].includes(d.status) && (
                  <span className="absolute -right-1 -top-1">
                    <StatusIcon status={d.status} className="scale-75" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {openDay && (
        <DayModal
          runnerId={runnerId}
          day={openDay}
          today={data?.today ?? today}
          canEditPlan={canEditPlan}
          canEditAvailability
          onClose={() => setOpen(null)}
          onChanged={() => {
            reload();
            onChanged?.();
          }}
        />
      )}
    </Card>
  );
}
