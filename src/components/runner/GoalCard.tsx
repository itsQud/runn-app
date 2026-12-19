import { useState } from 'react';
import type { Insights } from '../../lib/api';
import { daysBetween, formatRaceTime } from '../../lib/format';
import { Card, Icon } from '../ui';
import { btn, hero } from '../styles';
import { OutlookPill } from './status';
import { t, tn } from '../../i18n/i18n';
import { PredictionWorking, WeekChangeLine } from './PredictionWorking';

/** The headline goal card: target vs predicted, probability, and why. */
import { ForecastEstimatePair } from './RaceForecastPanel';

export function GoalCard({ insights, canEdit, onEdit, compact, isHero }: { insights: Insights; canEdit: boolean; onEdit?: () => void; compact?: boolean; isHero?: boolean }) {
  const [why, setWhy] = useState(false);
  const { goal, prediction, predictionWeekAgo } = insights;

  if (!goal) {
    return (
      <Card className={`p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${isHero ? hero : ''}`}>
        <div className="flex items-center gap-4">
          <span className="w-12 h-12 rounded-2xl bg-surface-container flex items-center justify-center text-primary">
            <Icon name="flag" />
          </span>
          <div>
            <p className="font-headline text-lg text-on-surface">{t('No goal race yet')}</p>
            <p className="text-sm font-body text-on-surface-variant">
              {canEdit ? t('Set a race and target time to get a prediction and a plan.') : t('Your trainer will set a goal race and target time.')}
            </p>
          </div>
        </div>
        {canEdit && onEdit && (
          <button type="button" className={btn.primary} onClick={onEdit}>
            <Icon name="add" className="text-base" /> {t('Set goal')}
          </button>
        )}
      </Card>
    );
  }

  if (insights.raceForecast) {
    const row=insights.raceForecast.distances.find((d) => Math.abs(d.distanceM-goal.distanceM)/d.distanceM <= .005);
    return <Card className={isHero ? hero : 'overflow-hidden'}>
      <div className="space-y-4 p-5 md:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-label uppercase text-on-surface-variant">{t('Goal')}</p>
            <h2 className="font-headline text-2xl break-words">{goal.raceName}</h2>
            <p className="text-sm text-on-surface-variant">{t('Target')}: {formatRaceTime(goal.targetTimeS)}</p>
          </div>
          {canEdit && onEdit && <button type="button" className={btn.ghost} onClick={onEdit} aria-label={t('Edit goal')}>
            <Icon name="edit" className="text-base" /> {t('Edit')}
          </button>}
        </div>
        {row ? <ForecastEstimatePair row={row} goalDate={insights.raceForecast.goalDate} compact={compact} /> :
          <p className="text-sm text-on-surface-variant">{t('This distance does not have a forecast yet.')}</p>}
      </div>
    </Card>;
  }

  const daysLeft = daysBetween(insights.today, goal.raceDate);
  const diff = prediction?.predictedTimeS != null ? prediction.predictedTimeS - goal.targetTimeS : null;

  return (
    <Card className={isHero ? hero : 'overflow-hidden'}>
      <div className="p-6 md:p-7 bg-gradient-to-br from-primary-fixed/50 to-transparent">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-label uppercase tracking-[0.16em] text-on-surface-variant">{t('Goal')}</p>
            <h2 className="font-headline text-2xl text-on-surface mt-1 truncate">{goal.raceName}</h2>
            <p className="text-sm font-label text-on-surface-variant mt-1 first-letter:uppercase">
              {daysLeft > 0 ? tn(daysLeft, '{n} day to go', '{n} days to go') : daysLeft === 0 ? t('Race day!') : t('Race has passed')}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {prediction && <OutlookPill outlook={prediction.outlook} probability={prediction.probability} />}
            {canEdit && onEdit && (
              <button type="button" className={btn.ghost} onClick={onEdit} aria-label={t('Edit goal')}>
                <Icon name="edit" className="text-base" /> {t('Edit')}
              </button>
            )}
          </div>
        </div>

        {insights.planFitsGoal === false && <p className="mt-3 text-sm font-label font-semibold text-error">{t('This plan doesn’t fit your goal.')}</p>}

        <dl className={`grid gap-4 mt-6 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
          <div>
            <dt className="text-xs font-label text-on-surface-variant">{t('Target')}</dt>
            <dd className={`font-headline text-on-surface tabular-nums ${compact ? 'text-2xl' : 'text-3xl'}`}>{formatRaceTime(goal.targetTimeS)}</dd>
          </div>
          <div>
            <dt className="text-xs font-label text-on-surface-variant">{compact ? t('Predicted') : t('Predicted on race day')}</dt>
            <dd className={`font-headline text-primary tabular-nums ${compact ? 'text-2xl' : 'text-3xl'}`}>{prediction?.predictedTimeS ? formatRaceTime(prediction.predictedTimeS) : '–'}</dd>
            {diff != null && (
              <dd className="text-xs font-label text-on-surface-variant mt-0.5">
                {Math.abs(diff) < 30 ? t('Right on target') : diff > 0 ? t('{time} slower than target', { time: formatRaceTime(Math.abs(diff)) }) : t('{time} faster than target', { time: formatRaceTime(Math.abs(diff)) })}
              </dd>
            )}
          </div>
          {!compact && (
            <div>
              <dt className="text-xs font-label text-on-surface-variant">{t('If the race were today')}</dt>
              <dd className="font-headline text-3xl text-on-surface-variant tabular-nums">{prediction?.currentTimeS ? formatRaceTime(prediction.currentTimeS) : '–'}</dd>
            </div>
          )}
        </dl>
        {prediction && !compact && <WeekChangeLine now={prediction} before={predictionWeekAgo} />}
      </div>

      {prediction && !compact && (
        <div className="px-6 md:px-7 py-4 md:py-5 border-t border-outline-variant/15">
          <button type="button" className="flex w-full items-center gap-1 text-xs font-label font-semibold uppercase tracking-wider text-on-surface-variant" onClick={() => setWhy((w) => !w)} aria-expanded={why}>
            {t('Trainer insights')} <Icon name={why ? 'expand_less' : 'expand_more'} className="ml-auto text-base" />
          </button>
          {why && (
          <>
          <ul className="space-y-2 mt-3">
            {prediction.factors.map((f) => (
              <li key={f.text} className="flex items-start gap-2.5 text-sm font-body text-on-surface">
                <Icon
                  name={f.impact === 'positive' ? 'add_circle' : f.impact === 'negative' ? 'do_not_disturb_on' : 'radio_button_unchecked'}
                  className={`text-lg ${f.impact === 'positive' ? 'text-secondary' : f.impact === 'negative' ? 'text-error' : 'text-on-surface-variant'}`}
                />
                <span>
                  <span className="sr-only">{f.impact === 'positive' ? t('Helps: ') : f.impact === 'negative' ? t('Holds back: ') : ''}</span>
                  {f.text}
                </span>
              </li>
            ))}
          </ul>
          <PredictionWorking goal={goal} prediction={prediction} weekAgo={predictionWeekAgo} />
          <p className="text-xs font-label text-on-surface-variant mt-4">
            {t('Estimate based on recent training (Daniels VDOT model with heart rate, volume and plan adherence). It updates as new runs come in.')}
          </p>
          </>
          )}
        </div>
      )}
    </Card>
  );
}
