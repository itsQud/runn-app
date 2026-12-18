import { useState, type FormEvent } from 'react';
import { useIntegrations, type OuraReturn } from '../../integrations/IntegrationsContext';
import { CopyValue } from './StravaWizard';
import { DoneBlock, ErrorNote, inputClass, primaryButton, secondaryButton, Wizard } from './Wizard';
import { t } from '../../i18n/i18n';

type Step = 'setup' | 'signin' | 'done';

const RETURN_ERRORS: Record<Exclude<OuraReturn, 'connected'>, () => string> = {
  denied: () => t('You chose not to give access on Oura. You can try again whenever you like.'),
  expired: () => t('The Oura sign-in took too long or was opened twice. Please try again.'),
  error: () => t('Oura sign-in did not finish. Please try again.'),
};

export function OuraWizard({ onClose, returned }: { onClose: () => void; returned?: OuraReturn }) {
  const { oura, saveOuraApp, startOuraSignIn } = useIntegrations();
  const needsSetup = !oura.configured;
  const [step, setStep] = useState<Step>(returned === 'connected' ? 'done' : returned ? 'signin' : needsSetup ? 'setup' : 'signin');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(returned && returned !== 'connected' ? RETURN_ERRORS[returned]() : undefined);

  // Only show the setup step in the progress bar if this run needed it.
  const [showSetupStep] = useState(needsSetup && !returned);
  const steps = showSetupStep ? [t('One-time setup'), t('Sign in'), t('Done')] : [t('Sign in'), t('Done')];
  const current = (showSetupStep ? { setup: 0, signin: 1, done: 2 } : { setup: 0, signin: 0, done: 1 })[step];

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const submitSetup = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await saveOuraApp(clientId.trim(), clientSecret.trim());
      setBusy(false);
      setStep('signin');
    });
  };

  const goToOura = () => void run(startOuraSignIn); // page navigates away on success
  const redirectUri = oura.redirectUri ?? `${window.location.origin}/api/oura/callback`;

  return (
    <Wizard
      title={t('Connect Oura Ring')}
      icon="radio_button_unchecked"
      steps={steps}
      current={current}
      onClose={onClose}
      footer={
        step === 'setup' ? (
          <>
            <button type="button" className={secondaryButton} onClick={onClose}>
              {t('Cancel')}
            </button>
            <button type="submit" form="oura-setup" className={primaryButton} disabled={busy}>
              {busy ? t('Checking…') : t('Next')}
            </button>
          </>
        ) : step === 'signin' ? (
          <>
            {showSetupStep ? (
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => setStep('setup')}>
                {t('Back')}
              </button>
            ) : (
              <button type="button" className={secondaryButton} onClick={onClose}>
                {t('Cancel')}
              </button>
            )}
            <button type="button" data-autofocus onClick={goToOura} disabled={busy} className={primaryButton}>
              {busy ? t('Opening Oura…') : t('Continue to Oura')}
            </button>
          </>
        ) : (
          <button type="button" data-autofocus className={primaryButton} onClick={onClose}>
            {t('Finish')}
          </button>
        )
      }
    >
      {step === 'setup' && (
        <form id="oura-setup" onSubmit={submitSetup} className="space-y-4">
          <p className="text-sm font-body text-on-surface">
            {t("Oura needs this app registered once. It takes a few minutes, and runners won't see this step again.")}
          </p>
          <ol className="space-y-3 text-sm font-body text-on-surface-variant list-decimal pl-5">
            <li>
              {t('Open')}{' '}
              <a className="text-primary font-semibold hover:underline" href="https://developer.ouraring.com/applications" target="_blank" rel="noreferrer">
                developer.ouraring.com/applications
              </a>{' '}
              {t('and sign in with your Oura account.')}
            </li>
            <li>
              {t('Create a new application. Add this Redirect URI exactly as shown:')}
              <div className="mt-2 space-y-2">
                <CopyValue label="Redirect URI" value={redirectUri} />
              </div>
            </li>
            <li>{t('Under scopes, turn on Email, Personal, Daily and Workout.')}</li>
            <li>{t('Copy the Client ID and Client Secret from that page into the boxes below.')}</li>
          </ol>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">Client ID</span>
            <input className={inputClass} autoComplete="off" required value={clientId} onChange={(e) => setClientId(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">Client Secret</span>
            <input className={inputClass} type="password" autoComplete="off" required value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} />
          </label>
          <ErrorNote message={error} />
        </form>
      )}

      {step === 'signin' && (
        <>
          <p className="font-body text-on-surface">{t("Next, you'll sign in on Oura and approve access. Then Oura brings you straight back here.")}</p>
          <ul className="space-y-3 text-sm font-body text-on-surface-variant">
            <li className="flex gap-3">
              <span className="material-symbols-outlined text-primary text-xl">bedtime</span>
              {t('Runn reads your sleep, HRV, resting heart rate, readiness and workouts. It cannot change anything in Oura.')}
            </li>
            <li className="flex gap-3">
              <span className="material-symbols-outlined text-primary text-xl">link_off</span>
              {t('Disconnect any time here or in your Oura account settings.')}
            </li>
          </ul>
          <ErrorNote message={error} />
        </>
      )}

      {step === 'done' && (
        <DoneBlock title={t('Oura is connected')}>
          {oura.email ? (
            <>
              {t('Signed in as')} <span className="font-semibold text-on-surface">{oura.email}</span>.
            </>
          ) : null}{' '}
          {t('Your sleep and recovery will appear on Today after the next sync.')}
        </DoneBlock>
      )}
    </Wizard>
  );
}
