import type { ReactNode } from 'react';
import type { Insights } from '../../lib/api';
import { daysBetween, formatRaceTime } from '../../lib/format';
import { Card, Icon } from '../ui';
import { btn, hero } from '../styles';
import { WeekChangeLine } from './PredictionWorking';
import { t, tn } from '../../i18n/i18n';

/** Show the goal, the estimate and the edit action. */
import { ForecastEstimatePair } from './RaceForecastPanel';

export function GoalCard({ insights, canEdit, onEdit, isHero, action }: { insights: Insights; canEdit: boolean; onEdit?: () => void; isHero?: boolean; action?: ReactNode }) {
  const { goal, prediction, predictionWeekAgo } = insights;

  const look = isHero ? hero : 'card-pad space-y-4';
  const editButton = canEdit && onEdit && (
    <button type="button" className={btn.primary} onClick={onEdit}>
      <Icon name={goal ? 'edit' : 'add'} className="text-base" /> {goal ? t('Edit goal') : t('Set goal')}
    </button>
  );
  const actions = (editButton || action) && <div className="main-card-actions">{editButton}{action}</div>;

  if (!goal) {
    return (
      <Card className={look}>
        <p className="main-card-eyebrow">{t('Goal')}</p>
        <h2 className="main-card-title">{t('No goal race yet')}</h2>
        {actions}
      </Card>
    );
  }

  const daysLeft = daysBetween(insights.today, goal.raceDate);
  const head = (
    <div>
      <p className="main-card-eyebrow">{t('Goal')}</p>
      <h2 className="main-card-title mt-4">{goal.raceName}</h2>
      <p className="mt-1 text-sm font-label text-on-surface-variant">
        {t('Target')}: {formatRaceTime(goal.targetTimeS)} · {daysLeft > 0 ? tn(daysLeft, '{n} day to go', '{n} days to go') : daysLeft === 0 ? t('Race day!') : t('Race has passed')}
      </p>
    </div>
  );

  if (insights.raceForecast) {
    const row=insights.raceForecast.distances.find((d) => Math.abs(d.distanceM-goal.distanceM)/d.distanceM <= .005);
    return (
      <Card className={look}>
        {head}
        {row ? <ForecastEstimatePair row={row} goalDate={insights.raceForecast.goalDate} /> :
          <p className="text-sm text-on-surface-variant">{t('This distance does not have a forecast yet.')}</p>}
        {actions}
      </Card>
    );
  }

  const diff = prediction?.predictedTimeS != null ? prediction.predictedTimeS - goal.targetTimeS : null;

  return (
    <Card className={look}>
      {head}
      {insights.planFitsGoal === false && <p className="text-sm font-label font-semibold text-error">{t('This plan doesn’t fit your goal.')}</p>}
      <dl className="grid grid-cols-2 gap-4">
        <div>
          <dt className="text-xs font-label text-on-surface-variant">{t('Predicted on race day')}</dt>
          <dd className="font-headline text-2xl font-semibold text-on-surface tabular-nums">{prediction?.predictedTimeS ? formatRaceTime(prediction.predictedTimeS) : '–'}</dd>
          {diff != null && (
            <dd className="text-xs font-label text-on-surface-variant mt-1">
              {Math.abs(diff) < 30 ? t('Right on target') : diff > 0 ? t('{time} slower than target', { time: formatRaceTime(Math.abs(diff)) }) : t('{time} faster than target', { time: formatRaceTime(Math.abs(diff)) })}
            </dd>
          )}
        </div>
        <div>
          <dt className="text-xs font-label text-on-surface-variant">{t('If the race were today')}</dt>
          <dd className="font-headline text-2xl font-semibold text-on-surface tabular-nums">{prediction?.currentTimeS ? formatRaceTime(prediction.currentTimeS) : '–'}</dd>
        </div>
      </dl>
      {prediction && <WeekChangeLine now={prediction} before={predictionWeekAgo} />}
      {actions}
    </Card>
  );
}
