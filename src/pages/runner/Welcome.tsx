// First screen after a runner signs up: how do you want to get your training?
// A personal trainer (invite code), the Runn trainer (subscription), or both.
import { useState } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { errorText } from '../../lib/api';
import { href } from '../../router';
import { t } from '../../i18n/i18n';
import { ErrorNote, Icon, Page } from '../../components/ui';
import { btn, inputClass } from '../../components/styles';
import { RunnTrainerSettings } from '../../components/runner/RunnTrainer';

export function Welcome() {
  const me = useMe();
  const { coach, joinCoach } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const join = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await joinCoach(code);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const chosen = Boolean(coach) || Boolean(me.runnTrainer?.active);

  return (
    <Page>
      <div className="text-center max-w-2xl mx-auto">
        <p className="text-xs font-label font-bold uppercase tracking-widest text-primary">{t('Welcome to Runn, {name}', { name: me.name.split(' ')[0] })}</p>
        <h1 className="mt-2 font-headline text-3xl md:text-4xl text-on-surface">{t('How do you want to get your training?')}</h1>
        <p className="mt-3 font-body text-on-surface-variant">{t('Pick one, or both: the Runn trainer works next to a personal trainer as an extra.')}</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-5 items-start">
        <section className="rounded-3xl border border-outline-variant/40 bg-surface-container-lowest p-6 space-y-4">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container-high font-label font-bold text-on-surface">1</span>
            <span className="w-11 h-11 rounded-full bg-tertiary-fixed text-on-tertiary-fixed-variant flex items-center justify-center">
              <Icon name="sports" />
            </span>
            <div>
              <h2 className="font-headline text-xl text-on-surface">{t('Personal trainer')}</h2>
              <p className="text-sm font-label text-on-surface-variant">{t('With your trainer’s invite code')}</p>
            </div>
          </div>
          <p className="text-sm font-body text-on-surface-variant">{t('Your trainer writes your plan, sees your runs, sleep and availability, and adjusts as you go.')}</p>
          {coach ? (
            <p className="flex items-center gap-2 rounded-xl bg-secondary-container px-4 py-3 font-label text-on-secondary-container">
              <Icon name="check_circle" filled /> {t('You train with {name}.', { name: coach.name })}
            </p>
          ) : (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void join();
              }}
            >
              <input
                className={`${inputClass} uppercase tracking-[0.2em] font-headline`}
                aria-label={t('Invite code')}
                placeholder="ABCD-EFGH"
                maxLength={9}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
              />
              <button type="submit" className={btn.primary} disabled={busy || code.replace('-', '').length < 8}>
                {busy ? t('Joining…') : t('Join')}
              </button>
            </form>
          )}
          <ErrorNote message={error} />
        </section>

        <section className="space-y-3">
          <div className="flex items-center gap-3 px-1">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-container-high font-label font-bold text-on-surface">2</span>
            <h2 className="font-headline text-xl text-on-surface">{t('Runn trainer')}</h2>
          </div>
          <RunnTrainerSettings />
        </section>
      </div>

      <div className="flex flex-col items-center gap-2">
        <a href={href.dataSources} className={btn.primary}>
          {chosen ? t('Next: connect Garmin or Strava') : t('Decide later, connect Garmin or Strava')} <Icon name="arrow_forward" className="text-base" />
        </a>
        <a href={href.home} className={btn.ghost}>
          {t('Go to the app')}
        </a>
      </div>
    </Page>
  );
}
