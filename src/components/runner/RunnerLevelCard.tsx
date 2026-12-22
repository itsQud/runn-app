// Settings → Profile: the runner's level. Estimated from recent runs (Garmin/Strava), changeable any time.
import { useState } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { errorText, type RunnerLevel } from '../../lib/api';
import { t } from '../../i18n/i18n';
import { Card, CardTitle, ErrorNote, Icon } from '../ui';
import { btn } from '../styles';
import { href } from '../../router';

export const LEVEL_META: Record<RunnerLevel, { label: () => string; text: () => string; icon: string }> = {
  beginner: { label: () => t('Beginner'), text: () => t('Starting out or coming back: short, easy runs, walk breaks are fine.'), icon: 'directions_walk' },
  recreational: { label: () => t('Recreational'), text: () => t('Running regularly, mostly easy, a 5–10 km race is within reach.'), icon: 'directions_run' },
  intermediate: { label: () => t('Intermediate'), text: () => t('Steady weeks, long runs and some faster sessions, half marathon level.'), icon: 'speed' },
  advanced: { label: () => t('Advanced'), text: () => t('High volume and structured workouts, racing for times.'), icon: 'emoji_events' },
};
const ORDER: RunnerLevel[] = ['beginner', 'recreational', 'intermediate', 'advanced'];

export function RunnerLevelCard() {
  const me = useMe();
  const { updateMe } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const info = me.level;
  if (!info) return null;
  const est = info.assessment;
  const save = async (level: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await updateMe({ level });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="p-6">
      <CardTitle>{t('Running level')}</CardTitle>
      <p className="text-sm font-body text-on-surface-variant">{t('Plans are written for this level. Change it any time.')}</p>
      <div role="radiogroup" aria-label={t('Running level')} className="mt-4 grid sm:grid-cols-2 gap-2">
        {ORDER.map((l) => {
          const on = info.level === l;
          return (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={busy}
              onClick={() => void save(l)}
              className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${on ? 'border-primary bg-primary-fixed/40' : 'border-outline-variant/50 hover:bg-surface-container-low'}`}
            >
              <Icon name={LEVEL_META[l].icon} className={on ? 'text-primary' : 'text-on-surface-variant'} />
              <span>
                <span className="block font-label font-semibold text-on-surface">
                  {LEVEL_META[l].label()}
                  {est?.level === l && <span className="ml-2 rounded-full bg-secondary-container px-2 py-0.5 text-[11px] text-on-secondary-container">{t('Estimate')}</span>}
                </span>
                <span className="block text-xs font-body text-on-surface-variant">{LEVEL_META[l].text()}</span>
              </span>
            </button>
          );
        })}
      </div>
      {est && (
        <div className="mt-4 rounded-xl bg-surface-container-low p-4 text-sm font-body text-on-surface-variant">
          <p className="font-label font-semibold text-on-surface">
            {est.runs ? t('Estimate from your last six months: {level}', { level: LEVEL_META[est.level].label() }) : t('Estimate: {level}', { level: LEVEL_META[est.level].label() })}
          </p>
          <ul className="mt-1 list-disc pl-5 space-y-0.5">
            {est.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
            {est.runs > 0 && <li>{t('{n} runs, {g} of them from Garmin', { n: est.runs, g: est.fromGarmin })}</li>}
          </ul>
          <p className="mt-2 text-xs">
            {info.source === 'manual' ? t('You chose your level yourself, so new runs don’t change it.') : t('Updated after every import. When in doubt, Runn rounds up.')}
          </p>
          <p className="mt-2 text-xs">
            {t('Race results from the last six months count too.')}{' '}
            <a className="font-semibold text-primary underline" href={href.forecast}>{t('Add a recent race result')}</a>
          </p>
          {info.source === 'manual' && (
            <button type="button" className={`${btn.ghost} mt-2`} disabled={busy} onClick={() => void save('auto')}>
              <Icon name="auto_awesome" className="text-base" /> {t('Use the estimate')}
            </button>
          )}
        </div>
      )}
      <ErrorNote message={error} />
    </Card>
  );
}
