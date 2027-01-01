// Settings → Running level: the runner's level. Estimated from recent runs (imported), changeable any time.
import { useState } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { errorText, type RunnerLevel } from '../../lib/api';
import { t } from '../../i18n/i18n';
import { Card, CardTitle, ErrorNote, Icon, MainCard } from '../ui';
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
    <>
    <MainCard
      eyebrow={info.source === 'manual' ? t('Your choice') : t('Estimated from your runs')}
      title={LEVEL_META[info.level].label()}
      text={LEVEL_META[info.level].text()}
      actions={info.source === 'manual' && est && (
        <button type="button" className={btn.primary} disabled={busy} onClick={() => void save('auto')}>
          <Icon name="auto_awesome" className="text-base" /> {t('Use the estimate')}
        </button>
      )}
    />
    <Card className="card-pad">
      <CardTitle>{t('Change the level')}</CardTitle>
      <p className="text-sm font-body text-on-surface-variant">
        {t('The level is estimated from your runs of the last 12 weeks and race results of the last 12 months, and updated after every import until you choose one yourself. It decides how many days a week your plan has, how long the longest run is and how fast the weekly distance grows.')}
      </p>
      <div role="radiogroup" aria-label={t('Running level')} className="mt-4 grid sm:grid-cols-2 gap-3">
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
              className={`flex items-start gap-3 rounded-full border p-4 text-left transition-colors ${on ? 'border-primary bg-primary-fixed/40' : 'border-outline-variant/50 hover:bg-surface-container-low'}`}
            >
              <Icon name={LEVEL_META[l].icon} className={on ? 'text-primary' : 'text-on-surface-variant'} />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-label font-semibold text-on-surface">
                  {LEVEL_META[l].label()}
                  {est?.level === l && <span className="rounded-full bg-secondary-container px-2 py-0.5 text-xs text-on-secondary-container">{t('Estimate')}</span>}
                </span>
                <span className="block text-xs font-body text-on-surface-variant">{LEVEL_META[l].text()}</span>
              </span>
            </button>
          );
        })}
      </div>
      <ErrorNote message={error} />
    </Card>
    {est && (
      <Card className="card-pad">
        <CardTitle>{est.runs ? t('Estimate from your last 12 weeks: {level}', { level: LEVEL_META[est.level].label() }) : t('Estimate: {level}', { level: LEVEL_META[est.level].label() })}</CardTitle>
        <ul className="list-disc space-y-1 pl-5 text-sm font-body text-on-surface-variant">
          {est.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
          {est.runs > 0 && <li>{t('{n} runs, {g} of them from Garmin', { n: est.runs, g: est.fromGarmin })}</li>}
        </ul>
        <a className={`${btn.secondary} mt-4`} href={href.forecast}>{t('Add a recent race result')}</a>
      </Card>
    )}
    </>
  );
}
