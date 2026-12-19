import { RitmasIcon } from '../components/layout/RitmasIcon';
import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthContext';
import { errorText, type Role } from '../lib/api';
import { ErrorNote, Field } from '../components/ui';
import { inputClass } from '../components/styles';
import { t } from '../i18n/i18n';
import { LanguageSwitch } from '../i18n/LanguageSwitch';
import { href } from '../router';
import { useBrandTheme } from '../theme';
import { FinishSocialSignup, OAuthErrorNote, SocialButtons } from './auth/SocialSignIn';
import '../components/layout/ritmas-shell.css';

const ROLES: { role: Role; title: () => string; text: () => string; icon: string }[] = [
  { role: 'runner', title: () => t("I'm a runner"), text: () => t('Follow your plan and track progress towards your goal.'), icon: 'directions_run' },
  { role: 'trainer', title: () => t("I'm a trainer"), text: () => t('Manage runners, build plans, see who is on track.'), icon: 'sports' },
];

function RoleCards({ role, setRole }: { role: Role; setRole: (r: Role) => void }) {
  return (
    <fieldset className="ritmas-auth-roles">
      <legend className="sr-only">{t('I am a')}</legend>
      {ROLES.map((r) => (
        <label
          key={r.role}
          className="ritmas-auth-role"
          data-selected={role === r.role}
        >
          <input type="radio" name="role" value={r.role} checked={role === r.role} onChange={() => setRole(r.role)} className="sr-only" />
          <RitmasIcon name={r.icon} className="text-on-surface-variant" />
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
    <div className="ritmas-auth">
      <aside className="ritmas-auth-story">
        <a href={href.home} className="ritmas-shell-logo" aria-label={t('Runn home')}>
          <span className="ritmas-shell-mark"><RitmasIcon name="sprint" className="text-xl" /></span>
          <span>RUNN<span className="ritmas-shell-period">.</span></span>
        </a>
        <div className="ritmas-auth-story-body">
          <p className="ritmas-auth-headline">
            {t('Train with a plan.')}
            <br />
            <strong>{t('Know if it’s working.')}</strong>
          </p>
          <p className="text-base leading-relaxed">{t('Your plan, day by day, next to what you actually ran')}</p>
        </div>
        <p className="ritmas-auth-story-foot">{t('Predictions are estimates based on your training data.')}</p>
      </aside>

      <main className="ritmas-auth-main">
        <div className="ritmas-auth-form">
          <div className="ritmas-auth-top">
            <a href={href.home} className="ritmas-shell-logo ritmas-auth-mobile-logo" aria-label={t('Runn home')}>
              <span className="ritmas-shell-mark"><RitmasIcon name="sprint" className="text-xl" /></span>
              <span>RUNN<span className="ritmas-shell-period">.</span></span>
            </a>
            <LanguageSwitch className="ml-auto" />
          </div>
          {pendingToken ? (
            <FinishSocialSignup token={pendingToken} roleCards={(r, set) => <RoleCards role={r} setRole={set} />} />
          ) : (
          <>
          <div>
            <h1 className="ritmas-auth-title">{mode === 'login' ? t('Welcome back') : t('Create your account')}</h1>
            <p className="text-sm font-body text-on-surface-variant mt-1">
              {mode === 'login' ? t('Sign in to see your training.') : t('It takes less than a minute.')}
            </p>
          </div>

          <OAuthErrorNote code={oauthError} />
          {mode === 'signup' && <RoleCards role={role} setRole={setRole} />}
          <SocialButtons mode={mode} role={role} />

          <form onSubmit={submit} className="space-y-4 ritmas-auth-fields">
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
            <button type="submit" disabled={busy} className="ritmas-auth-action">
              {busy ? t('Please wait…') : mode === 'login' ? t('Sign in') : t('Create account')}
            </button>
          </form>

          <p className="text-sm font-label text-on-surface-variant text-center">
            {mode === 'login' ? t('New to Runn?') : t('Already have an account?')}{' '}
            <button
              type="button"
              className="ritmas-auth-switch"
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
