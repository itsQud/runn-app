import { RitmasIcon } from '../../components/layout/RitmasIcon';
// "Continue with Google / Apple" buttons and the one-step finish for new Google/Apple users.
import { useEffect, useState, type ReactNode } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { api, errorText, type Role } from '../../lib/api';
import { nativePlatform } from '../../lib/nativeApi';
import { getLang, t } from '../../i18n/i18n';
import { href } from '../../router';
import { ErrorNote, Field, Loading } from '../../components/ui';
import { btn, inputClass } from '../../components/styles';

type Providers = { google: boolean; apple: boolean };

function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function AppleLogo() {
  return (
    <svg viewBox="0 0 17 20" className="h-5 w-5" aria-hidden>
      <path
        fill="currentColor"
        d="M14.2 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.3-.9-1.7 0-3.3 1-4.2 2.5-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.5.9-1.4 1.3-2.7 1.3-2.8 0 0-2.5-1-2.5-4ZM11.7 3c.7-.8 1.1-1.9 1-3-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.2-.6 2.9-1.4Z"
      />
    </svg>
  );
}

function oauthErrorText(code: string | null): string | undefined {
  if (!code) return undefined;
  const messages: Record<string, string> = {
    cancelled: t('Sign-in was cancelled.'),
    expired: t('The sign-in took too long or was opened twice. Please try again.'),
    not_configured: t('This sign-in option is not set up yet.'),
    unverified_email: t('Your email address with this provider is not verified, so it can’t be used to sign in.'),
    no_email: t('The provider didn’t share an email address. Please allow email access and try again.'),
  };
  return messages[code] ?? t('Sign-in didn’t work. Please try again or use email and password.');
}

/** Shows why a Google/Apple sign-in failed (from #/login?oauth_error=…). */
export function OAuthErrorNote({ code }: { code: string | null }) {
  return <ErrorNote message={oauthErrorText(code)} />;
}

export function SocialButtons({ mode, role }: { mode: 'login' | 'signup'; role: Role }) {
  const [providers, setProviders] = useState<Providers>();
  const native=nativePlatform();
  useEffect(() => {
    if(native)return;
    api<Providers>('/api/auth/providers')
      .then(setProviders)
      .catch(() => setProviders({ google: false, apple: false }));
  }, [native]);
  // The installed app currently supports first-party email/password. A web
  // OAuth redirect cannot set the isolated native session cookie.
  if(native)return null;

  const startUrl = (p: 'google' | 'apple') => `/api/auth/oauth/${p}/start?${new URLSearchParams({ mode, role, lang: getLang() })}`;
  const base = 'flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-xl px-5 py-3 font-label text-[15px] font-semibold transition-colors';
  const items = [
    { id: 'google' as const, label: t('Continue with Google'), logo: <GoogleLogo />, cls: 'border border-outline-variant/70 bg-surface-container-lowest text-on-surface hover:bg-surface-container-high' },
    { id: 'apple' as const, label: t('Continue with Apple'), logo: <AppleLogo />, cls: 'bg-black text-white hover:bg-[#222]' },
  ];

  // In production, options without keys are hidden instead of shown greyed out; in development
  // they stay visible (greyed) as a reminder that they still need keys.
  const shown = import.meta.env.DEV ? items : items.filter((it) => providers?.[it.id]);
  if (!shown.length) return null;

  return (
    <div className="space-y-3">
      {shown.map((it) => {
        const ready = providers?.[it.id];
        return ready ? (
          <a key={it.id} href={startUrl(it.id)} className={`${base} ${it.cls}`}>
            {it.logo} {it.label}
          </a>
        ) : (
          <button key={it.id} type="button" disabled title={t('This sign-in option is not set up yet.')} className={`${base} ${it.cls} cursor-not-allowed opacity-45`}>
            {it.logo} {it.label}
            {providers && <span className="text-[11px] font-normal opacity-80">{t('not set up yet')}</span>}
          </button>
        );
      })}
      <OrDivider />
    </div>
  );
}

function OrDivider() {
  return (
    <div className="flex items-center gap-3 text-xs font-label text-on-surface-variant" role="separator">
      <span className="h-px flex-1 bg-outline-variant/50" />
      {t('or with email')}
      <span className="h-px flex-1 bg-outline-variant/50" />
    </div>
  );
}

/** New Google/Apple user who started from the sign-in page: choose runner or trainer, then done. */
export function FinishSocialSignup({ token, roleCards }: { token: string; roleCards: (role: Role, setRole: (r: Role) => void) => ReactNode }) {
  const { retry } = useAuth();
  const [info, setInfo] = useState<{ provider: 'google' | 'apple'; email: string; name: string }>();
  const [loadError, setLoadError] = useState<string>();
  const [role, setRole] = useState<Role>('runner');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    api<{ provider: 'google' | 'apple'; email: string; name: string }>(`/api/auth/oauth/pending/${encodeURIComponent(token)}`)
      .then((r) => {
        setInfo(r);
        setName(r.name);
      })
      .catch((err: unknown) => setLoadError(errorText(err)));
  }, [token]);

  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await api('/api/auth/oauth/complete', { method: 'POST', json: { token, role, name: name.trim() } });
      window.location.hash = role === 'runner' ? href.welcome : href.home;
      retry(); // reload the signed-in user
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  if (loadError)
    return (
      <div className="space-y-4">
        <ErrorNote message={loadError} />
        <a href={href.login} className={btn.secondary}>
          {t('Back to sign in')}
        </a>
      </div>
    );
  if (!info) return <Loading />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="ritmas-auth-title">{t('One last step')}</h1>
        <p className="mt-1 text-sm font-body text-on-surface-variant flex items-center gap-1.5 break-all">
          <RitmasIcon name="verified" className="text-base text-secondary" filled />
          {info.provider === 'google' ? t('Signed in with Google as {email}', { email: info.email }) : t('Signed in with Apple as {email}', { email: info.email })}
        </p>
      </div>
      {roleCards(role, setRole)}
      <Field label={t('Your name')}>
        <input className={inputClass} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <ErrorNote message={error} />
      <button type="button" className="ritmas-auth-action" disabled={busy} onClick={() => void submit()}>
        {busy ? t('Please wait…') : t('Create account')}
      </button>
    </div>
  );
}
