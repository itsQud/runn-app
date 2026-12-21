// The last page of the new-runner wizard.
import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { errorText } from '../../lib/api';
import { href } from '../../router';
import { t } from '../../i18n/i18n';

/** The icon font sets its own size, so big icons get it inline. */
export const BigIcon = ({ name, size, className = '' }: { name: string; size: string; className?: string }) => (
  <span aria-hidden className={`material-symbols-outlined ${className}`} style={{ fontSize: size }}>
    {name}
  </span>
);

export function AllSetScreen() {
  const { refreshMe } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const start = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await refreshMe();
      window.location.hash = href.home;
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface-container-lowest font-body text-base md:text-lg text-on-surface">
      <main className="flex flex-1 overflow-y-auto px-5">
        <div className="m-auto w-full max-w-md md:max-w-xl space-y-4 md:space-y-6 py-4 md:py-8 text-center wizard-step-next">
          <div className="wizard-success mx-auto flex h-24 w-24 md:h-40 md:w-40 items-center justify-center">
            <span aria-hidden className="select-none drop-shadow-[0_18px_24px_rgba(91,52,214,0.35)]" style={{ fontSize: 'clamp(72px, 12vw, 120px)', lineHeight: 1 }}>
              🎉
            </span>
          </div>
          <p className="font-semibold wizard-rise" style={{ ['--d' as string]: '0.15s' }}>{t('All set!')}</p>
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
        </div>
      </main>
    </div>
  );
}
