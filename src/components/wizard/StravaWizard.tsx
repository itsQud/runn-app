import { useState, type FormEvent } from 'react';
import { useIntegrations, type StravaReturn } from '../../integrations/IntegrationsContext';
import { DoneBlock, ErrorNote, inputClass, primaryButton, secondaryButton, Wizard } from './Wizard';

type Step = 'setup' | 'signin' | 'done';

const RETURN_ERRORS: Record<Exclude<StravaReturn, 'connected'>, string> = {
  denied: 'You chose not to give access on Strava. You can try again whenever you like.',
  expired: 'The Strava sign-in took too long or was opened twice. Please try again.',
  error: 'Strava sign-in did not finish. Please try again.',
};

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-container-low px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs font-label text-on-surface-variant">{label}</p>
        <p className="text-sm font-label font-semibold text-on-surface truncate">{value}</p>
      </div>
      <button
        type="button"
        className="text-primary text-xs font-label font-semibold hover:underline flex-shrink-0"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

export function StravaWizard({ onClose, returned }: { onClose: () => void; returned?: StravaReturn }) {
  const { strava, saveStravaApp, startStravaSignIn } = useIntegrations();
  const needsSetup = !strava.configured;
  const [step, setStep] = useState<Step>(returned === 'connected' ? 'done' : returned ? 'signin' : needsSetup ? 'setup' : 'signin');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(returned && returned !== 'connected' ? RETURN_ERRORS[returned] : undefined);

  // Only show the setup step in the progress bar if this run needed it.
  const [showSetupStep] = useState(needsSetup && !returned);
  const steps = showSetupStep ? ['One-time setup', 'Sign in', 'Done'] : ['Sign in', 'Done'];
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
      await saveStravaApp(clientId.trim(), clientSecret.trim());
      setBusy(false);
      setStep('signin');
    });
  };

  const goToStrava = () => void run(startStravaSignIn); // page navigates away on success

  const origin = window.location.origin;
  const host = window.location.hostname;

  return (
    <Wizard
      title="Connect Strava"
      icon="route"
      steps={steps}
      current={current}
      onClose={onClose}
      footer={
        step === 'setup' ? (
          <>
            <button type="button" className={secondaryButton} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" form="strava-setup" className={primaryButton} disabled={busy}>
              {busy ? 'Checking…' : 'Next'}
            </button>
          </>
        ) : step === 'signin' ? (
          <>
            {showSetupStep ? (
              <button type="button" className={secondaryButton} disabled={busy} onClick={() => setStep('setup')}>
                Back
              </button>
            ) : (
              <button type="button" className={secondaryButton} onClick={onClose}>
                Cancel
              </button>
            )}
            <button
              type="button"
              data-autofocus
              onClick={goToStrava}
              disabled={busy}
              className="px-6 py-2.5 rounded-full font-label text-sm font-semibold text-white bg-[#fc5200] hover:bg-[#e34a00] transition-colors shadow-sm disabled:opacity-50"
            >
              {busy ? 'Opening Strava…' : 'Continue to Strava'}
            </button>
          </>
        ) : (
          <button type="button" data-autofocus className={primaryButton} onClick={onClose}>
            Finish
          </button>
        )
      }
    >
      {step === 'setup' && (
        <form id="strava-setup" onSubmit={submitSetup} className="space-y-4">
          <p className="text-sm font-body text-on-surface">
            Strava needs this app registered once. It takes about a minute, and runners won't see this step again.
          </p>
          <ol className="space-y-3 text-sm font-body text-on-surface-variant list-decimal pl-5">
            <li>
              Open{' '}
              <a className="text-primary font-semibold hover:underline" href="https://www.strava.com/settings/api" target="_blank" rel="noreferrer">
                strava.com/settings/api
              </a>{' '}
              and sign in.
            </li>
            <li>
              Create an app with these details (anything else can be what you like):
              <div className="mt-2 space-y-2">
                <CopyValue label="Website" value={origin} />
                <CopyValue label="Authorization Callback Domain" value={host} />
              </div>
            </li>
            <li>Copy the Client ID and Client Secret from that page into the boxes below.</li>
          </ol>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">Client ID</span>
            <input className={inputClass} inputMode="numeric" required value={clientId} onChange={(e) => setClientId(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">Client Secret</span>
            <input
              className={inputClass}
              type="password"
              autoComplete="off"
              required
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
            />
          </label>
          <ErrorNote message={error} />
        </form>
      )}

      {step === 'signin' && (
        <>
          <p className="font-body text-on-surface">Next, you'll sign in on Strava and approve access. Then Strava brings you straight back here.</p>
          <ul className="space-y-3 text-sm font-body text-on-surface-variant">
            <li className="flex gap-3">
              <span className="material-symbols-outlined text-primary text-xl">visibility</span>
              Read-only access to your activities. We can't post or change anything.
            </li>
            <li className="flex gap-3">
              <span className="material-symbols-outlined text-primary text-xl">link_off</span>
              Disconnect any time here or in Strava's settings.
            </li>
          </ul>
          <ErrorNote message={error} />
        </>
      )}

      {step === 'done' && (
        <DoneBlock title="Strava is connected">
          {strava.athlete ? (
            <>
              Signed in as <span className="font-semibold text-on-surface">{strava.athlete.name}</span>.
            </>
          ) : null}{' '}
          Your runs will appear in your training.
        </DoneBlock>
      )}
    </Wizard>
  );
}
