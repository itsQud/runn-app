import { useState, type FormEvent } from 'react';
import { useIntegrations } from '../../integrations/IntegrationsContext';
import { DoneBlock, ErrorNote, inputClass, primaryButton, secondaryButton, Wizard } from './Wizard';
import { t } from '../../i18n/i18n';

type Step = 'intro' | 'signin' | 'mfa' | 'done';
const STEP_INDEX: Record<Step, number> = { intro: 0, signin: 1, mfa: 1, done: 2 };

export function GarminWizard({ onClose }: { onClose: () => void }) {
  const { garmin, garminLogin, garminMfa } = useIntegrations();
  const [step, setStep] = useState<Step>('intro');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [loginId, setLoginId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const submitSignIn = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const result = await garminLogin(email.trim(), password);
      setPassword('');
      if (result.status === 'mfa_required') {
        setLoginId(result.loginId);
        setStep('mfa');
      } else {
        setStep('done');
      }
    });
  };

  const submitMfa = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await garminMfa(loginId, code);
      setStep('done');
    });
  };

  const formId = 'garmin-wizard-form';

  return (
    <Wizard
      title={t('Connect Garmin')}
      icon="watch"
      steps={[t('Overview'), t('Sign in'), t('Done')]}
      current={STEP_INDEX[step]}
      onClose={onClose}
      footer={
        step === 'intro' ? (
          <>
            <button type="button" className={secondaryButton} onClick={onClose}>
              {t('Cancel')}
            </button>
            <button type="button" data-autofocus className={primaryButton} onClick={() => setStep('signin')}>
              {t('Next')}
            </button>
          </>
        ) : step === 'done' ? (
          <button type="button" data-autofocus className={primaryButton} onClick={onClose}>
            {t('Finish')}
          </button>
        ) : (
          <>
            <button type="button" className={secondaryButton} disabled={busy} onClick={() => setStep(step === 'mfa' ? 'signin' : 'intro')}>
              {t('Back')}
            </button>
            <button type="submit" form={formId} className={primaryButton} disabled={busy}>
              {busy ? t('Connecting…') : step === 'mfa' ? t('Verify') : t('Connect')}
            </button>
          </>
        )
      }
    >
      {step === 'intro' && (
        <>
          <p className="font-body text-on-surface">{t('Bring your Garmin runs, heart rate and recovery data into your training.')}</p>
          <ul className="space-y-3 text-sm font-body text-on-surface-variant">
            <li className="flex gap-3">
              <span className="material-symbols-outlined text-primary text-xl">directions_run</span>
              {t('Activities with distance, pace and heart rate')}
            </li>
            <li className="flex gap-3">
              <span className="material-symbols-outlined text-primary text-xl">favorite</span>
              {t('Daily resting heart rate')}
            </li>
            <li className="flex gap-3">
              <span className="material-symbols-outlined text-primary text-xl">lock</span>
              {t('Your password goes to Garmin once to sign in and is never saved. We keep only a sign-in token, which you can remove any time by disconnecting.')}
            </li>
          </ul>
        </>
      )}

      {step === 'signin' && (
        <form id={formId} onSubmit={submitSignIn} className="space-y-4">
          <p className="text-sm font-body text-on-surface-variant">{t('Use the email and password you use for the Garmin Connect app.')}</p>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">{t('Garmin email')}</span>
            <input className={inputClass} type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">{t('Garmin password')}</span>
            <input
              className={inputClass}
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <ErrorNote message={error} />
        </form>
      )}

      {step === 'mfa' && (
        <form id={formId} onSubmit={submitMfa} className="space-y-4">
          <p className="text-sm font-body text-on-surface-variant">
            {t('Garmin sent a verification code to your email or phone. Enter it below.')}
          </p>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">{t('Verification code')}</span>
            <input
              className={`${inputClass} tracking-[0.4em] text-lg`}
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            />
          </label>
          <ErrorNote message={error} />
        </form>
      )}

      {step === 'done' && (
        <DoneBlock title={t('Garmin is connected')}>
          {garmin.displayName ? (
            <>
              {t('Signed in as')} <span className="font-semibold text-on-surface">{garmin.displayName}</span>.
            </>
          ) : null}{' '}
          {t('Your activities will appear in your training.')}
        </DoneBlock>
      )}
    </Wizard>
  );
}
