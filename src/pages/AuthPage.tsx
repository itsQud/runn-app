import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { errorText, type Role } from '../lib/api';
import { ErrorNote, Field, Icon } from '../components/ui';
import { btn, inputClass } from '../components/styles';
import { t } from '../i18n/i18n';
import { LanguageSwitch } from '../i18n/LanguageSwitch';
import { href } from '../router';
import { useBrandTheme } from '../theme';
import { FinishSocialSignup, OAuthErrorNote, SocialButtons } from './auth/SocialSignIn';

const ROLES: { role: Role; title: () => string; text: () => string; icon: string }[] = [
  { role: 'runner', title: () => t("I'm a runner"), text: () => t('Connect Garmin or Strava, follow your plan, track your goal.'), icon: 'directions_run' },
  { role: 'trainer', title: () => t("I'm a trainer"), text: () => t('Manage runners, build plans, see who is on track.'), icon: 'sports' },
];

function RoleCards({ role, setRole }: { role: Role; setRole: (r: Role) => void }) {
  return (
    <fieldset className="grid grid-cols-2 gap-3">
      <legend className="sr-only">{t('I am a')}</legend>
      {ROLES.map((r) => (
        <label
          key={r.role}
          className={`cursor-pointer rounded-xl border p-4 transition-colors ${
            role === r.role ? 'border-primary bg-primary-fixed/40 ring-1 ring-primary' : 'border-outline-variant/50 hover:bg-surface-container-low'
          }`}
        >
          <input type="radio" name="role" value={r.role} checked={role === r.role} onChange={() => setRole(r.role)} className="sr-only" />
          <Icon name={r.icon} className={role === r.role ? 'text-primary' : 'text-on-surface-variant'} />
          <p className="font-label font-semibold text-sm text-on-surface mt-2">{r.title()}</p>
          <p className="text-xs font-body text-on-surface-variant mt-1 leading-snug">{r.text()}</p>
        </label>
      ))}
    </fieldset>
  );
}

export function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  useBrandTheme();
  const { login, signup } = useAuth();
  const setMode = (m: 'login' | 'signup') => (window.location.hash = m === 'login' ? href.login : href.signup);
  const query = new URLSearchParams(window.location.hash.split('?')[1]);
  const oauthError = query.get('oauth_error'); // Google/Apple sign-in came back with a problem
  const pendingToken = mode === 'signup' ? query.get('oauth') : null; // new Google/Apple user: choose a role
  // Landing page links can preselect the role: #/signup?role=trainer
  const [role, setRole] = useState<Role>(() => (query.get('role') === 'trainer' ? 'trainer' : 'runner'));
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (mode === 'login') await login(email.trim(), password);
      else {
        // New runners first choose how they get their training.
        await signup({ name: name.trim(), email: email.trim(), password, role });
        if (role === 'runner') window.location.hash = href.welcome;
      }
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.1fr_1fr] bg-surface">
      {/* Brand panel */}
      <aside className="hidden lg:flex flex-col justify-between p-12 bg-gradient-to-br from-brand-night via-brand-deep to-brand text-white relative overflow-hidden">
        <a href={href.home} className="flex items-center gap-2.5" aria-label={t('Runn home')}>
          <span className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
            <Icon name="sprint" className="text-2xl" />
          </span>
          <span className="font-headline text-2xl font-bold tracking-tight">Runn</span>
        </a>
        <div className="space-y-6 max-w-md relative z-10">
          <h1 className="font-headline text-5xl font-light leading-tight tracking-tight">
            {t('Train with a plan.')}
            <br />
            <span className="font-semibold">{t('Know if it’s working.')}</span>
          </h1>
          <ul className="space-y-3 text-on-primary/85 font-body">
            <li className="flex gap-3">
              <Icon name="sync" /> {t('Runs flow in from Garmin and Strava automatically')}
            </li>
            <li className="flex gap-3">
              <Icon name="calendar_month" /> {t('Your plan, day by day, next to what you actually ran')}
            </li>
            <li className="flex gap-3">
              <Icon name="flag" /> {t('A live prediction for your goal race')}
            </li>
          </ul>
        </div>
        <p className="text-xs text-on-primary/60 font-label">{t('Predictions are estimates based on your training data.')}</p>
        <svg aria-hidden="true" className="absolute -right-24 -bottom-24 w-[520px] opacity-15" viewBox="0 0 200 200">
          <path d="M10 150 C 50 60, 90 190, 130 90 S 190 40, 195 20" fill="none" stroke="white" strokeWidth="10" strokeLinecap="round" />
        </svg>
      </aside>

      {/* Form */}
      <main className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between gap-3">
            <a href={href.home} className="lg:hidden flex items-center gap-2.5" aria-label={t('Runn home')}>
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary flex items-center justify-center">
                <Icon name="sprint" className="text-xl" />
              </span>
              <span className="font-headline text-xl font-bold tracking-tight text-on-surface">Runn</span>
            </a>
            <LanguageSwitch className="ml-auto" />
          </div>
          {pendingToken ? (
            <FinishSocialSignup token={pendingToken} roleCards={(r, set) => <RoleCards role={r} setRole={set} />} />
          ) : (
          <>
          <div>
            <h2 className="font-headline text-3xl text-on-surface">{mode === 'login' ? t('Welcome back') : t('Create your account')}</h2>
            <p className="text-sm font-body text-on-surface-variant mt-1">
              {mode === 'login' ? t('Sign in to see your training.') : t('It takes less than a minute.')}
            </p>
          </div>

          <OAuthErrorNote code={oauthError} />
          {mode === 'signup' && <RoleCards role={role} setRole={setRole} />}
          <SocialButtons mode={mode} role={role} />

          <form onSubmit={submit} className="space-y-4">
            {mode === 'signup' && (
              <>
                <Field label={t('Your name')}>
                  <input className={inputClass} required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
              </>
            )}
            <Field label={t('Email')}>
              <input className={inputClass} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label={t('Password')} hint={mode === 'signup' ? t('(at least 8 characters)') : undefined}>
              <input
                className={inputClass}
                type="password"
                required
                minLength={mode === 'signup' ? 8 : undefined}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <ErrorNote message={error} />
            <button type="submit" disabled={busy} className={`${btn.primary} w-full py-3`}>
              {busy ? t('Please wait…') : mode === 'login' ? t('Sign in') : t('Create account')}
            </button>
          </form>

          <p className="text-sm font-label text-on-surface-variant text-center">
            {mode === 'login' ? t('New to Runn?') : t('Already have an account?')}{' '}
            <button
              type="button"
              className="text-primary font-semibold hover:underline"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login');
                setError(undefined);
              }}
            >
              {mode === 'login' ? t('Create an account') : t('Sign in')}
            </button>
          </p>
          <p className="text-xs font-label text-on-surface-variant text-center">
            <a href={href.privacy} className="hover:underline">
              {t('Privacy policy')}
            </a>
          </p>
          </>
          )}
        </div>
      </main>
    </div>
  );
}
