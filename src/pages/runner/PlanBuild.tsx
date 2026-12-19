// Writing a Runn trainer plan from the runner's wizard answers, in the wizard's look: a white full
// screen, changing status lines while the Runn trainer works, then the success page (first weeks at
// a glance) and "Start", which puts the plan in the calendar and sends it to the Garmin watch.
// Used at the end of the new-runner wizard and by "Build plan" in the calendar.
import { useEffect, useRef, useState } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { api, errorText, type AiPlan } from '../../lib/api';
import { canOpenAdaptiveCoach } from '../../lib/adaptiveCoachEntry';
import { href } from '../../router';
import { t } from '../../i18n/i18n';
import { PlanWeeks } from './PlanWeeks';

/** The icon font sets its own size, so big icons get it inline. */
export const BigIcon = ({ name, size, className = '' }: { name: string; size: string; className?: string }) => (
  <span aria-hidden className={`material-symbols-outlined ${className}`} style={{ fontSize: size }}>
    {name}
  </span>
);

/** While the plan is written: a new line every few seconds, so it's clear the trainer is at work. */
export function WorkingPhrases({ garminOn }: { garminOn: boolean }) {
  const phrases = [
    t('The Runn trainer is writing your plan…'),
    garminOn ? t('Reading your Garmin runs…') : t('Reading your answers…'),
    garminOn ? t('Checking your sleep and recovery…') : t('Working out your level…'),
    t('Choosing your running days…'),
    t('Setting the length of each run…'),
    t('Planning the long runs…'),
    t('Adding easy weeks to recover…'),
    t('Checking the plan once more…'),
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setI((n) => (n + 1) % phrases.length), 3500);
    return () => window.clearInterval(timer);
  }, [phrases.length]);
  return (
    <div className="min-h-16 space-y-1">
      <p key={i} className="font-semibold wizard-rise">
        {phrases[i]}
      </p>
      <p className="text-on-surface-variant">{t('It takes about a minute.')}</p>
    </div>
  );
}

/**
 * Full-screen plan building. With `request` it writes the plan right away; without one it asks the
 * server for the request made from the saved wizard answers. `plan` skips straight to the result.
 */
type PlanBuildProps={
  request?: Record<string, unknown> | null;
  garminOn: boolean;
  onClose?: () => void;
  /** No plan to write (trainer writes it, or decide later): just the "All set" page. */
  allSetOnly?: boolean;
};
export function PlanBuildScreen(props:PlanBuildProps) {
  const me=useMe();
  // Never mount the legacy builder for an eligible account, even from a stale button.
  if(canOpenAdaptiveCoach(me)&&!props.allSetOnly)return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-surface p-5">
      <div className="space-y-4 text-center">
        <p>{t('Set up your private coaching preview. Nothing is activated until you consent.')}</p>
        <a className="inline-flex rounded-xl bg-primary px-4 py-3 font-semibold text-on-primary" href={href.adaptiveCoach} onClick={props.onClose}>{t('Adaptive coach')}</a>
      </div>
    </div>
  );
  return <LegacyPlanBuildScreen {...props} />;
}
function LegacyPlanBuildScreen({request,garminOn,onClose,allSetOnly}:PlanBuildProps) {
  const me = useMe();
  const { refreshMe } = useAuth();
  const [draft, setDraft] = useState<AiPlan | null>(null);
  const [phase, setPhase] = useState<'working' | 'done'>(allSetOnly ? 'done' : 'working');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const started = useRef(false);

  const build = async () => {
    setPhase('working');
    setError(undefined);
    try {
      const req = request ?? (await api<{ request: Record<string, unknown> }>('/api/me/onboarding/plan-request')).request;
      const r = await api<{ draft: AiPlan }>(`/api/runners/${me.id}/ai-coach/plans`, { method: 'POST', json: req });
      setDraft(r.draft);
      setPhase('done');
    } catch (err) {
      setError(errorText(err));
      setPhase('done');
    }
  };

  useEffect(() => {
    if (allSetOnly || started.current) return;
    started.current = true;
    void build();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (draft) {
        await api(`/api/runners/${me.id}/ai-coach/plans/${draft.id}/apply`, { method: 'POST' });
        if (garminOn) await api(`/api/runners/${me.id}/garmin/plan-sync`, { method: 'POST' }).catch(() => undefined);
      }
      await refreshMe();
      window.location.hash = draft ? href.calendar : href.home;
      onClose?.();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface-container-lowest font-body text-base md:text-lg text-on-surface">
      {onClose && phase === 'done' && (
        <div className="flex items-center justify-end px-3 pt-3 md:px-6 md:pt-5">
          <button type="button" onClick={onClose} aria-label={t('Close')} className="flex h-12 w-12 md:h-14 md:w-14 items-center justify-center rounded-full text-on-surface transition-transform hover:rotate-90 hover:bg-surface-container">
            <BigIcon name="close" size="clamp(36px, 4vw, 44px)" />
          </button>
        </div>
      )}
      <main className="flex flex-1 overflow-y-auto px-5">
        {phase === 'working' ? (
          <div className="m-auto flex flex-col items-center gap-6 text-center wizard-step-next">
            <span className="relative flex h-28 w-28 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-[9999px] bg-primary/20" />
              <span className="relative flex h-24 w-24 items-center justify-center rounded-[9999px] bg-primary text-on-primary shadow-xl">
                <BigIcon name="sprint" size="48px" />
              </span>
            </span>
            <WorkingPhrases garminOn={garminOn} />
          </div>
        ) : error && !draft ? (
          <div className="m-auto max-w-md space-y-4 text-center wizard-step-next">
            <p className="text-error">{error}</p>
            <button type="button" className="h-12 w-full rounded-2xl bg-primary font-semibold text-on-primary" onClick={() => void build()}>
              {t('Try again')}
            </button>
          </div>
        ) : (
          <div className="m-auto w-full max-w-md md:max-w-xl space-y-4 md:space-y-6 py-4 md:py-8 text-center wizard-step-next">
            <div className="wizard-success mx-auto flex h-24 w-24 md:h-40 md:w-40 items-center justify-center">
              <span aria-hidden className="select-none drop-shadow-[0_18px_24px_rgba(91,52,214,0.35)]" style={{ fontSize: 'clamp(72px, 12vw, 120px)', lineHeight: 1 }}>
                🎉
              </span>
            </div>
            <div className="space-y-1 wizard-rise" style={{ ['--d' as string]: '0.15s' }}>
              <p className="font-semibold">{draft ? t('Your plan is ready!') : t('All set!')}</p>
              {draft && <p className="text-on-surface-variant">{t('{n} weeks, made from your answers.', { n: draft.weeks.length })}</p>}
            </div>
            {draft && <PlanWeeks plan={draft} />}
            {error && <p className="text-error">{error}</p>}
            <button
              type="button"
              disabled={busy}
              onClick={() => void start()}
              className="wizard-rise h-14 w-full rounded-2xl bg-primary font-semibold text-on-primary shadow-lg transition-transform hover:scale-[1.02] disabled:opacity-60"
              style={{ ['--d' as string]: '0.35s' }}
            >
              {busy ? t('Saving…') : t('Start')}
            </button>
            {draft && garminOn && (
              <p className="text-on-surface-variant wizard-rise" style={{ ['--d' as string]: '0.4s' }}>
                {t('The plan also goes to your Garmin watch.')}
              </p>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
