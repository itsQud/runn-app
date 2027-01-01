// The main card of the runner's Today, as their trainer sees it: today's session and how it went.
import type { CalendarDay, Units } from '../../lib/api';
import { formatDistance, formatDuration, formatPace } from '../../lib/format';
import { stored, t } from '../../i18n/i18n';
import { Icon, Loading, MainCard } from '../ui';
import { StatusIcon } from './status';

export function TodayCard({ day, loading, units, restNote }: { day: CalendarDay | undefined; loading: boolean; units: Units; restNote: string }) {
  const w = day?.workout;
  const session = w && w.kind !== 'rest';
  const ran = day?.activities.filter((a) => a.isRun) ?? [];
  const pace = session && w.paceSPerKm ? formatPace(w.paceSPerKm, units) : null;
  const time = session && w.durationS ? formatDuration(w.durationS) : null;
  const details = [w?.distanceM && time, pace && t('at {pace}', { pace })].filter(Boolean).join(' · ');

  return (
    <MainCard
      eyebrow={t('Today')}
      badge={day?.status && <StatusIcon status={day.status} />}
      title={!day && loading ? undefined : session ? stored(w.title) : w ? t('Rest day') : t('Nothing planned')}
      value={session ? (w.distanceM ? formatDistance(w.distanceM, units) : time) : undefined}
      text={!day && loading ? undefined : <>
        {details && <p>{details}</p>}
        <p>{session ? stored(w.notes) : stored(w?.notes) ?? restNote}</p>
      </>}
    >
      {!day && loading && <Loading />}
      {ran.length > 0 && (
        <p className="flex items-center gap-1.5 text-sm font-label font-semibold">
          <Icon name="check_circle" className="text-lg" filled /> {t('Done:')} {formatDistance(ran.reduce((s, a) => s + (a.distanceM ?? 0), 0), units)}
        </p>
      )}
      {day?.availability && (
        <p className="rounded-full bg-surface-container-low p-3 text-sm font-label text-on-surface-variant">
          {day.availability.status === 'unavailable' ? t('You marked today as “can’t train”') : t('You marked today as “low intensity”')}
          {day.availability.note ? `: ${stored(day.availability.note)}` : ''}.
        </p>
      )}
    </MainCard>
  );
}
