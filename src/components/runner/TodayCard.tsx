// The main card of the Today screen: today's session, with one line saying whether it is as planned or
// the Runn trainer changed it this morning (the reason and the undo one tap away). When the trainer
// only suggests a change (no Auto mode), the suggestion and its two choices show here too.
import { useState } from 'react';
import { api, errorText, type CalendarDay, type DailyRecommendation, type Units } from '../../lib/api';
import { formatDistance, formatDuration, formatPace, KIND_META } from '../../lib/format';
import { stored, t } from '../../i18n/i18n';
import { Card, ErrorNote, Icon, Loading } from '../ui';
import { btn, btnCompact, hero } from '../styles';
import { StatusIcon } from './status';

export function TodayCard({
  runnerId,
  day,
  loading,
  units,
  rec,
  restNote,
  onNotFeelingIt,
  onChanged,
  self = true,
  presentation = 'classic',
  onOpenWorkout,
}: {
  runnerId: string;
  day: CalendarDay | undefined;
  loading: boolean;
  units: Units;
  /** Today's Runn trainer decision, if the runner has the Runn trainer. */
  rec: DailyRecommendation | null;
  restNote: string;
  onNotFeelingIt?: () => void;
  onChanged: () => void;
  /** The runner's own view. Their trainer sees the same card but can only undo a change. */
  self?: boolean;
  presentation?: 'classic' | 'ritmas';
  onOpenWorkout?: () => void;
}) {
  const [why, setWhy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const w = day?.workout;
  const session = w && w.kind !== 'rest';
  const changed = rec?.status === 'applied' || rec?.status === 'auto_applied';
  const suggested = rec?.status === 'suggested' && rec.decision !== 'keep';
  const ritmas=presentation==='ritmas';
  const canChoose = suggested && self;

  const act = async (action: 'apply' | 'dismiss' | 'undo') => {
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/runners/${runnerId}/daily/${action}`, { method: 'POST' });
      onChanged();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const title = session ? [stored(w.title), w.distanceM ? formatDistance(w.distanceM, units) : null].filter(Boolean).join(' · ') : w ? t('Rest day') : t('Nothing planned');
  const details = session ? [w.durationS && formatDuration(w.durationS), w.paceSPerKm && t('at {pace}', { pace: formatPace(w.paceSPerKm, units) })].filter(Boolean).join(' · ') : '';

  return (
    <Card className={ritmas ? 'ritmas-today-hero' : `p-4 md:p-7 ${hero}`}>
      {ritmas && <div className="ritmas-route-art" aria-hidden="true">
        <svg viewBox="0 0 640 390" preserveAspectRatio="xMidYMid slice" focusable="false">
          <g className="ritmas-contours" fill="none">
            <path d="M75 395C148 320 88 300 181 246S218 144 290 129s109 20 153-52 79-43 123-85M108 402c101-66 27-82 109-139s46-86 106-105 105 3 143-54 70-58 134-95M153 407c82-49 57-74 115-115s39-101 109-107 105-30 128-68 92-66 130-89M203 405c77-43 72-76 127-98s53-99 115-100 88-38 118-76 65-48 103-61M255 410c84-27 79-82 142-93s52-78 102-85 91-50 120-81 32-19 57-28M316 409c55-33 79-54 131-61s47-72 87-80 79-43 102-65 30-29 54-27M368 412c65-23 89-47 136-53s46-61 77-73 66-29 104-64" />
            <path d="M48 353c29-42 17-64 61-98s76-31 94-85 24-74 95-81 100 8 122-59 32-27 75-53M2 337c25-41 27-75 63-93s86-46 93-96 48-76 97-82 100 5 148-62M424 415c76-12 94-50 130-50s74-79 121-92" />
          </g>
          <path className="ritmas-trail" d="M263 383c39-28 91-38 126-75 43-46 11-71 65-102 59-33 31-96 94-151" fill="none" />
          <circle className="ritmas-trail-pin" cx="548" cy="55" r="5" />
        </svg>
      </div>}
      <div className="flex items-center justify-between gap-3">
        <p className={ritmas?'ritmas-today-hero-label':'text-[11px] font-label font-bold uppercase tracking-widest text-primary'}>{t('Today')}</p>
        {day?.status && <StatusIcon status={day.status} />}
      </div>
      {loading && !day ? (
        <Loading />
      ) : (
        <>
          <div className={ritmas?'ritmas-today-hero-body':'mt-2 flex items-start gap-3 md:gap-4'}>
            <span className={ritmas?'ritmas-today-hero-icon':'w-10 h-10 md:w-14 md:h-14 shrink-0 rounded-xl md:rounded-2xl flex items-center justify-center bg-primary/10 text-primary'}>
              <Icon name={session ? KIND_META[w.kind].icon : 'bedtime'} className="!text-[20px] md:!text-2xl" />
            </span>
            <div className="min-w-0">
              {ritmas ? <>
                <h2 className="ritmas-today-hero-title">{session ? stored(w.title) : title}</h2>
                {session && (w.distanceM || details) && <div className="ritmas-today-hero-facts">
                  {w.distanceM!=null && <span>{formatDistance(w.distanceM, units)}</span>}
                  {w.durationS!=null && <span>{formatDuration(w.durationS)}</span>}
                  {w.paceSPerKm!=null && <span>{formatPace(w.paceSPerKm, units)}</span>}
                </div>}
              </> : <>
                <p className="font-headline text-lg md:text-2xl leading-snug text-on-surface">{title}</p>
                {details && <p className="text-xs md:text-sm font-label text-on-surface-variant mt-0.5">{details}</p>}
              </>}
            </div>
          </div>

          {/* As planned, or changed by the Runn trainer */}
          <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs md:text-sm font-label text-on-surface-variant">
            {changed ? (
              <>
                <span className="inline-flex items-center gap-1 font-semibold text-on-surface">
                  <Icon name="bolt" filled className="!text-[16px] text-primary" /> {t('Changed by the Runn trainer')}
                </span>
                {rec.planned && (
                  <span className="line-through">
                    {stored(rec.planned.title)}
                    {rec.planned.distanceM ? ` · ${formatDistance(rec.planned.distanceM, units)}` : ''}
                  </span>
                )}
              </>
            ) : suggested ? (
              <span className="inline-flex items-center gap-1 font-semibold text-on-surface">
                <Icon name="lightbulb" className="!text-[16px] text-primary" /> {rec.headline}
              </span>
            ) : (!ritmas || w) && (
              <span className="inline-flex items-center gap-1">
                <Icon name="event_available" className="!text-[16px]" /> {t('As planned')}
              </span>
            )}
            {rec && rec.decision !== 'keep' && (
              <button type="button" className="inline-flex items-center gap-0.5 text-on-surface-variant underline-offset-2 hover:underline" onClick={() => setWhy((x) => !x)} aria-expanded={why}>
                {why ? t('Less') : t('Why?')}
              </button>
            )}
          </div>
          {why && rec && (
            <div className="mt-2 space-y-2 text-xs md:text-sm font-body text-on-surface-variant leading-relaxed">
              {changed && <p>{rec.headline}</p>}
              <p>{rec.reason}</p>
            </div>
          )}

          {session && w.notes && !why && (ritmas
            ? <details className="ritmas-today-hero-notes"><summary>{t('Workout notes')}</summary><p>{stored(w.notes)}</p></details>
            : <p className="text-xs md:text-sm font-body text-on-surface-variant mt-3 leading-relaxed">{stored(w.notes)}</p>)}
          {!session && <p className="text-xs md:text-sm font-body text-on-surface-variant mt-3">{stored(w?.notes) ?? restNote}</p>}
          {day?.activities.some((a) => a.isRun) && (
            <p className="text-xs md:text-sm font-label text-on-surface mt-3 flex items-center gap-1.5">
              <Icon name="check_circle" className="!text-[16px]" filled /> {t('Done:')}{' '}
              {formatDistance(day.activities.filter((a) => a.isRun).reduce((s, a) => s + (a.distanceM ?? 0), 0), units)}
            </p>
          )}
          {day?.availability && (
            <p className="mt-3 text-[11px] md:text-xs font-label rounded-lg bg-surface-container-low p-2.5 text-on-surface-variant">
              {day.availability.status === 'unavailable' ? t('You marked today as “can’t train”') : t('You marked today as “low intensity”')}
              {day.availability.note ? `: ${stored(day.availability.note)}` : ''}.
            </p>
          )}

          <div className="mt-3 md:mt-4 flex flex-wrap gap-2 empty:hidden">
            {ritmas && session && onOpenWorkout && !canChoose && (
              <button type="button" className="ritmas-today-hero-action" onClick={onOpenWorkout}>
                {t('View workout')} <Icon name="arrow_outward" className="!text-base" />
              </button>
            )}
            {canChoose && (
              <>
                <button type="button" className={ritmas?'ritmas-today-hero-action':`${btn.primary} ${btnCompact}`} disabled={busy} onClick={() => void act('apply')}>
                  {t('Change today’s session')}
                </button>
                <button type="button" className={`${btn.secondary} ${btnCompact}`} disabled={busy} onClick={() => void act('dismiss')}>
                  {t('Keep my plan')}
                </button>
              </>
            )}
            {changed && why && (
              <button type="button" className={`${btn.secondary} ${btnCompact}`} disabled={busy} onClick={() => void act('undo')}>
                <Icon name="undo" className="!text-[16px]" /> {t('Undo, keep the original')}
              </button>
            )}
            {session && !canChoose && onNotFeelingIt && (
              <button type="button" className={`${btn.secondary} ${btnCompact}`} onClick={onNotFeelingIt}>
                <Icon name="battery_3_bar" className="!text-[16px]" /> {t('Not feeling it?')}
              </button>
            )}
          </div>
          <ErrorNote message={error} />
        </>
      )}
    </Card>
  );
}
