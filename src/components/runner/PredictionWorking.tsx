import type { ReactNode } from 'react';
import type { Goal, GoalPrediction, PredictionWeekAgo } from '../../lib/api';
import { formatRaceTime } from '../../lib/format';
import { num, t } from '../../i18n/i18n';

const pct = (share: number) => num(share * 100, 1);
const vdot = (x: number | null) => (x == null ? '–' : num(x, 1));

/** "1:20 faster" / "45 s slower" / "no change", for a change in seconds (negative = faster). */
function changeText(deltaS: number): string {
  if (Math.abs(deltaS) < 5) return t('no change');
  const time = formatRaceTime(Math.abs(deltaS));
  return deltaS < 0 ? t('{time} faster', { time }) : t('{time} slower', { time });
}

/** One line under the headline numbers: how the race-day prediction moved in the last 7 days. */
export function WeekChangeLine({ now, before }: { now: GoalPrediction; before: PredictionWeekAgo | null }) {
  if (!before || before.predictedTimeS == null || now.predictedTimeS == null) return null;
  return (
    <p className="text-xs font-label text-on-surface-variant mt-4">
      {t('Last 7 days: {change}', { change: changeText(now.predictedTimeS - before.predictedTimeS) })}
    </p>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="w-6 h-6 shrink-0 rounded-full bg-surface-container text-on-surface-variant text-xs font-label font-semibold flex items-center justify-center">{n}</span>
      <div className="min-w-0">
        <p className="text-sm font-label font-semibold text-on-surface">{title}</p>
        <p className="text-sm font-body text-on-surface-variant mt-0.5">{children}</p>
      </div>
    </li>
  );
}

/** The prediction worked through step by step with this runner's own numbers, plus the 7-day change. */
export function PredictionWorking({ goal, prediction: p, weekAgo }: { goal: Goal; prediction: GoalPrediction; weekAgo: PredictionWeekAgo | null }) {
  const w = p.working;
  const nowPenalty = w.volumePenalty + w.longRunPenalty;
  const sigma = (0.02 + 0.0025 * p.weeksToRace) * 100;
  let n = 0;

  return (
    <div className="mt-5 space-y-5">
      <div>
        <p className="text-xs font-label font-semibold uppercase tracking-wider text-on-surface-variant">{t('How the prediction is calculated')}</p>
        <ol className="space-y-3 mt-3">
          <Step n={++n} title={t('Fitness from your runs')}>
            {w.method == null
              ? t('{have} of {need} runs of 20+ min and 3+ km in the last 6 weeks. Until there are {need}, there is no prediction: one or two runs say too little.', { have: w.runsUsed, need: w.runsNeeded })
              : w.method === 'race'
                ? t('From your confirmed race result in the last six months, lowered a little for each week since. Fitness score (VDOT): {vdot}.', { vdot: vdot(p.currentVdot) })
              : w.method === 'best_run'
                ? t('From your strongest run of the last six months, lowered a little for each week since. Fitness score (VDOT): {vdot}.', { vdot: vdot(p.currentVdot) })
              : w.method === 'pace'
                ? t('From {runs} runs without heart rate: the 3 fastest are treated as race efforts. Fitness score (VDOT): {vdot}.', { runs: w.runsUsed, vdot: vdot(p.currentVdot) })
                : w.restingHr != null
                  ? t('From {runs} runs: pace compared with heart rate. Effort = (average HR − resting {rest}) / (max {max} − resting {rest}). The fitness score (VDOT) is the median of all runs: {vdot}.', { runs: w.runsUsed, rest: w.restingHr, max: w.maxHr ?? '–', vdot: vdot(p.currentVdot) })
                  : t('From {runs} runs: pace compared with heart rate as a share of max {max} (Daniels’ zones). The fitness score (VDOT) is the median of all runs: {vdot}.', { runs: w.runsUsed, max: w.maxHr ?? '–', vdot: vdot(p.currentVdot) })}
          </Step>

          {p.currentVdot != null && w.baseTimeS != null && p.currentTimeS != null && p.predictedTimeS != null && p.projectedVdot != null && (
            <>
              <Step n={++n} title={t('Race time at this fitness')}>
                {t('VDOT {vdot} matches {time} for this distance (Daniels’ tables), for a runner trained for it.', { vdot: vdot(p.currentVdot), time: formatRaceTime(w.baseTimeS) })}
              </Step>
              <Step n={++n} title={t('Endurance now')}>
                {w.longRunTargetKm
                  ? t('You run {weekly} km a week (aim {target}+) and your longest run is {long} km (aim {longTarget}+): +{pct}% → {time} if the race were today.', {
                      weekly: num(w.avgWeeklyKm, 1),
                      target: w.volumeTargetKm,
                      long: num(w.longestRunKm, 1),
                      longTarget: w.longRunTargetKm,
                      pct: pct(nowPenalty),
                      time: formatRaceTime(p.currentTimeS),
                    })
                  : w.volumeTargetKm
                    ? t('You run {weekly} km a week (aim {target}+): +{pct}% → {time} if the race were today.', { weekly: num(w.avgWeeklyKm, 1), target: w.volumeTargetKm, pct: pct(nowPenalty), time: formatRaceTime(p.currentTimeS) })
                    : t('No endurance adjustment for this distance: {time} if the race were today.', { time: formatRaceTime(p.currentTimeS) })}
              </Step>
              {p.weeksToRace > 0 && (
                <Step n={++n} title={t('Until race day')}>
                  {(w.reliabilityFrom === 'plan'
                    ? t('{weeks} weeks × +{perWeek} VDOT a week × {pct}% of the plan followed = +{gain}, so VDOT {vdot} on race day (at most 20 weeks count).', {
                        weeks: num(p.weeksToRace),
                        perWeek: num(w.gainPerWeek, 2),
                        pct: Math.round(w.reliability * 100),
                        gain: num(w.gain, 1),
                        vdot: vdot(p.projectedVdot),
                      })
                    : t('{weeks} weeks × +{perWeek} VDOT a week × {pct}% of weeks with 3+ runs = +{gain}, so VDOT {vdot} on race day (at most 20 weeks count).', {
                        weeks: num(p.weeksToRace),
                        perWeek: num(w.gainPerWeek, 2),
                        pct: Math.round(w.reliability * 100),
                        gain: num(w.gain, 1),
                        vdot: vdot(p.projectedVdot),
                      })) + (w.reliability < 0.5 ? ` ${t('Train more regularly and this number goes up.')}` : '')}
                </Step>
              )}
              {w.volumeTargetKm > 0 && (
                <Step n={++n} title={t('Endurance on race day')}>
                  {t('Assumes {weekly} km a week and a longest run of {long} km by then: +{pct}% → predicted {time}.', {
                    weekly: num(w.raceWeeklyKm, 1),
                    long: num(w.raceLongestKm, 1),
                    pct: pct(w.racePenalty),
                    time: formatRaceTime(p.predictedTimeS),
                  })}
                </Step>
              )}
              {p.probability != null && (
                <Step n={++n} title={t('Chance of the target')}>
                  {t('Target {target}, prediction {time}, uncertainty ±{sigma}% (grows with weeks to go) → {prob}% chance.', {
                    target: formatRaceTime(goal.targetTimeS),
                    time: formatRaceTime(p.predictedTimeS),
                    sigma: num(sigma, 1),
                    prob: Math.round(p.probability * 100),
                  })}
                </Step>
              )}
            </>
          )}
        </ol>
      </div>

      {weekAgo && (
        <div>
          <p className="text-xs font-label font-semibold uppercase tracking-wider text-on-surface-variant">{t('Last 7 days')}</p>
          <ul className="space-y-1.5 mt-2 text-sm font-body text-on-surface">
            {weekAgo.predictedTimeS != null && p.predictedTimeS != null ? (
              <li>
                {t('Prediction {before} → {now} ({change})', {
                  before: formatRaceTime(weekAgo.predictedTimeS),
                  now: formatRaceTime(p.predictedTimeS),
                  change: changeText(p.predictedTimeS - weekAgo.predictedTimeS),
                })}
              </li>
            ) : (
              <li>{weekAgo.predictedTimeS == null ? t('A week ago there was no prediction yet.') : t('There is no prediction now: see step 1.')}</li>
            )}
            {weekAgo.vdot != null && p.currentVdot != null && <li>{t('Fitness score {before} → {now}', { before: vdot(weekAgo.vdot), now: vdot(p.currentVdot) })}</li>}
            <li>{t('Runs in the last 7 days: {runs} ({km} km).', { runs: weekAgo.runsLast7Days, km: num(weekAgo.kmLast7Days, 1) })}</li>
          </ul>
        </div>
      )}
    </div>
  );
}
