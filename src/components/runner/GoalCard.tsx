import { useMe } from '../../auth/AuthContext';
import type { Insights } from '../../lib/api';
import { daysBetween, formatDate, formatRaceTime, raceDistanceLabel } from '../../lib/format';
import { Card, Icon } from '../ui';
import { btn } from '../styles';
import { OutlookPill } from './status';

/** The headline goal card: target vs predicted, probability, and why. */
export function GoalCard({ insights, canEdit, onEdit, compact }: { insights: Insights; canEdit: boolean; onEdit?: () => void; compact?: boolean }) {
  const me = useMe();
  const { goal, prediction } = insights;

  if (!goal) {
    return (
      <Card className="p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <span className="w-12 h-12 rounded-2xl bg-surface-container flex items-center justify-center text-primary">
            <Icon name="flag" />
          </span>
          <div>
            <p className="font-headline text-lg text-on-surface">No goal race yet</p>
            <p className="text-sm font-body text-on-surface-variant">
              {canEdit ? 'Set a race and target time to get a prediction and a plan.' : 'Your trainer will set a goal race and target time.'}
            </p>
          </div>
        </div>
        {canEdit && onEdit && (
          <button type="button" className={btn.primary} onClick={onEdit}>
            <Icon name="add" className="text-base" /> Set goal
          </button>
        )}
      </Card>
    );
  }

  const daysLeft = daysBetween(insights.today, goal.raceDate);
  const diff = prediction?.predictedTimeS != null ? prediction.predictedTimeS - goal.targetTimeS : null;

  return (
    <Card className="overflow-hidden">
      <div className="p-6 md:p-7 bg-gradient-to-br from-primary-fixed/50 to-transparent">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-label uppercase tracking-[0.16em] text-on-surface-variant">Goal race</p>
            <h2 className="font-headline text-2xl text-on-surface mt-1 truncate">{goal.raceName}</h2>
            <p className="text-sm font-label text-on-surface-variant mt-1">
              {raceDistanceLabel(goal.distanceM, me.units)} · {formatDate(goal.raceDate, { day: 'numeric', month: 'long', year: 'numeric' })} ·{' '}
              {daysLeft > 0 ? `${daysLeft} days to go` : daysLeft === 0 ? 'Race day!' : 'Race has passed'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {prediction && <OutlookPill outlook={prediction.outlook} probability={prediction.probability} />}
            {canEdit && onEdit && (
              <button type="button" className={btn.ghost} onClick={onEdit} aria-label="Edit goal">
                <Icon name="edit" className="text-base" /> Edit
              </button>
            )}
          </div>
        </div>

        <dl className={`grid gap-4 mt-6 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'}`}>
          <div>
            <dt className="text-xs font-label text-on-surface-variant">Target</dt>
            <dd className={`font-headline text-on-surface tabular-nums ${compact ? 'text-2xl' : 'text-3xl'}`}>{formatRaceTime(goal.targetTimeS)}</dd>
          </div>
          <div>
            <dt className="text-xs font-label text-on-surface-variant">{compact ? 'Predicted' : 'Predicted on race day'}</dt>
            <dd className={`font-headline text-primary tabular-nums ${compact ? 'text-2xl' : 'text-3xl'}`}>{prediction?.predictedTimeS ? formatRaceTime(prediction.predictedTimeS) : '–'}</dd>
            {diff != null && (
              <dd className="text-xs font-label text-on-surface-variant mt-0.5">
                {Math.abs(diff) < 30 ? 'Right on target' : `${formatRaceTime(Math.abs(diff))} ${diff > 0 ? 'slower' : 'faster'} than target`}
              </dd>
            )}
          </div>
          {!compact && (
            <div>
              <dt className="text-xs font-label text-on-surface-variant">If the race were today</dt>
              <dd className="font-headline text-3xl text-on-surface-variant tabular-nums">{prediction?.currentTimeS ? formatRaceTime(prediction.currentTimeS) : '–'}</dd>
            </div>
          )}
        </dl>
      </div>

      {prediction && !compact && (
        <div className="px-6 md:px-7 py-5 border-t border-outline-variant/15">
          <p className="text-xs font-label font-semibold uppercase tracking-wider text-on-surface-variant mb-3">Why</p>
          <ul className="space-y-2">
            {prediction.factors.map((f) => (
              <li key={f.text} className="flex items-start gap-2.5 text-sm font-body text-on-surface">
                <Icon
                  name={f.impact === 'positive' ? 'add_circle' : f.impact === 'negative' ? 'do_not_disturb_on' : 'radio_button_unchecked'}
                  className={`text-lg ${f.impact === 'positive' ? 'text-secondary' : f.impact === 'negative' ? 'text-error' : 'text-on-surface-variant'}`}
                />
                <span>
                  <span className="sr-only">{f.impact === 'positive' ? 'Helps: ' : f.impact === 'negative' ? 'Holds back: ' : ''}</span>
                  {f.text}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs font-label text-on-surface-variant mt-4">
            Estimate based on recent training (Daniels VDOT model with heart rate, volume and plan adherence). It updates as new runs come in.
          </p>
        </div>
      )}
    </Card>
  );
}
