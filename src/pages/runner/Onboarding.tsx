// New-runner wizard (#/welcome): a plain white full screen, a big X to leave, one to three short
// multiple-choice questions per screen, and arrows to move between steps (the forward arrow lights
// up once the step is answered). One text size per device: bigger on desktop than on phones.
// The answers become the profile, and the Runn trainer writes the first plan from it.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { api, errorText, type AiPlan } from '../../lib/api';
import { addDays, todayIso } from '../../lib/format';
import { href } from '../../router';
import { t } from '../../i18n/i18n';
import { Icon } from '../../components/ui';
import { inputClass as baseInput } from '../../components/styles';

// Fields use the wizard's one text size too.
const inputClass = `${baseInput} !text-base md:!text-lg`;
import { PlanWeeks } from './PlanWeeks';
import { IntegrationsProvider, useIntegrations } from '../../integrations/IntegrationsContext';

interface Race {
  name: string;
  date: string;
  distanceM: number;
  surface: 'road' | 'trail';
  targetTimeS: number | null;
}
interface Answers {
  coaching?: 'runn' | 'trainer' | 'both' | 'later';
  hasRace?: boolean;
  race?: Race;
  aim?: 'start' | 'regular' | 'faster' | 'endurance';
  weeklyKm?: 'none' | '0_25' | '25_45' | '45p';
  longest?: 'lt5' | '5_10' | '10_18' | '18p';
  days?: 2 | 3 | 4 | 5;
  longRunDay?: 'sat' | 'sun' | 'weekday';
  weekdayTime?: '30' | '45' | '60' | '90';
  injury?: 'no' | 'past' | 'now';
  watch?: 'garmin' | 'strava' | 'none';
}
interface OnboardingState {
  profile: { answers: Answers } | null;
  suggestions: { weeklyKm: number; longestKm: number; answers: Pick<Answers, 'weeklyKm' | 'longest'> } | null;
  connected: { garmin: boolean; strava: boolean };
}

/** One question: bold text (same size as the rest) and 2–4 answer buttons that rise in one by one. */
function Question<T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
  cols = 2,
  note,
  delay = 0,
}: {
  label: string;
  value: T | undefined;
  options: { value: T; label: string; icon?: string; text?: string }[];
  onChange: (v: T) => void;
  cols?: 1 | 2 | 3 | 4;
  note?: string;
  delay?: number;
}) {
  return (
    <fieldset className="space-y-3 wizard-rise" style={{ ['--d' as string]: `${delay}s` }}>
      <legend className="mb-3 font-semibold text-on-surface">{label}</legend>
      {note && <p className="text-on-surface-variant">{note}</p>}
      <div className={`grid gap-2 md:gap-3 ${cols === 4 ? 'grid-cols-4' : cols === 3 ? 'grid-cols-3' : cols === 1 ? 'grid-cols-1' : 'grid-cols-2'}`} role="radiogroup" aria-label={label}>
        {options.map((o, i) => {
          const on = value === o.value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              style={{ ['--d' as string]: `${delay + 0.06 * (i + 1)}s` }}
              className={`wizard-rise ${on ? 'wizard-pop' : ''} flex min-h-12 md:min-h-14 items-center gap-2 rounded-2xl border px-3 py-2.5 md:px-4 md:py-3 leading-snug transition-colors duration-200 ${
                o.text ? 'justify-start text-left' : 'justify-center text-center'
              } ${on ? 'border-primary bg-primary text-on-primary shadow-[0_10px_24px_-12px_rgba(91,52,214,0.8)]' : 'border-outline-variant/70 bg-white text-on-surface hover:border-primary/50 hover:bg-primary-fixed/20'}`}
            >
              {o.icon && <BigIcon name={o.icon} size="clamp(22px, 2vw, 26px)" className="shrink-0" />}
              <span className="min-w-0">
                <span className={o.text ? 'block font-semibold' : ''}>{o.label}</span>
                {o.text && <span className={`block ${on ? 'text-on-primary/85' : 'text-on-surface-variant'}`}>{o.text}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The icon font sets its own size, so big icons get it inline. */
const BigIcon = ({ name, size, className = '' }: { name: string; size: string; className?: string }) => (
  <span aria-hidden className={`material-symbols-outlined ${className}`} style={{ fontSize: size }}>
    {name}
  </span>
);

/** While the plan is written: a new line every few seconds, so it's clear the trainer is at work. */
function WorkingPhrases({ garminOn }: { garminOn: boolean }) {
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

const parseTime = (s: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  return m[3] != null ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 3600 + Number(m[2]) * 60;
};

export function Onboarding() {
  return (
    <IntegrationsProvider>
      <Wizard />
    </IntegrationsProvider>
  );
}

function Wizard() {
  const me = useMe();
  const { coach, joinCoach, refreshMe } = useAuth();
  const { garmin, garminLogin, garminMfa } = useIntegrations();
  const [gEmail, setGEmail] = useState('');
  const [gPassword, setGPassword] = useState('');
  const [gCode, setGCode] = useState('');
  const [gLoginId, setGLoginId] = useState<string | null>(null);
  const [state, setState] = useState<OnboardingState | null>(null);
  const [a, setA] = useState<Answers>({});
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState<'next' | 'back'>('next');
  const [code, setCode] = useState('');
  const [timeText, setTimeText] = useState('');
  const [otherKm, setOtherKm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [draft, setDraft] = useState<AiPlan | null>(null);
  // questions → working (writing the plan) → done (success page)
  const [phase, setPhase] = useState<'questions' | 'working' | 'done'>('questions');

  useEffect(() => {
    void api<OnboardingState>('/api/me/onboarding').then((s) => {
      setState(s);
      setA({ ...(s.suggestions?.answers ?? {}), ...(s.profile?.answers ?? {}) });
    });
  }, []);

  const set = (patch: Partial<Answers>) => setA((x) => ({ ...x, ...patch }));
  const setRace = (patch: Partial<Race>) =>
    setA((x) => ({ ...x, race: { name: '', date: '', distanceM: 0, surface: 'road', targetTimeS: null, ...x.race, ...patch } }));
  const watchAsked = state && !state.connected.garmin && !state.connected.strava;

  // Order: race → aim → running now → schedule → injury → watch → who plans.
  const screens = useMemo(() => {
    const s: string[] = ['race'];
    if (a.hasRace) s.push('raceForm');
    if (!a.hasRace) s.push('aim'); // a clear race goal says what they want
    s.push('load', 'schedule', 'injury');
    if (watchAsked) s.push('watch');
    // Chose Garmin: sign in right here (or skip it for later).
    if (watchAsked && a.watch === 'garmin') s.push('garmin');
    s.push('coaching');
    return s;
  }, [a.hasRace, a.watch, watchAsked]);
  const screen = screens[Math.min(step, screens.length - 1)];
  const isLast = screen === 'coaching';

  const race = a.race;
  const ready: Record<string, boolean> = {
    race: a.hasRace != null,
    raceForm: Boolean(race?.name.trim() && race.date && race.distanceM >= 1000 && race.surface && (race.targetTimeS != null || timeText === '')),
    aim: Boolean(a.aim),
    load: Boolean(a.weeklyKm && (a.weeklyKm === 'none' || a.longest)),
    schedule: Boolean(a.days && a.longRunDay && a.weekdayTime),
    injury: Boolean(a.injury),
    watch: Boolean(a.watch),
    garmin: garmin.connected,
    coaching: a.coaching === 'runn' || a.coaching === 'later' || (a.coaching === 'trainer' && Boolean(coach)),
  };

  const save = (dismissed = false) => api('/api/me/onboarding', { method: 'PUT', json: { answers: a, dismissed } }).catch(() => undefined);
  const go = (to: number) => {
    setDir(to > step ? 'next' : 'back');
    setStep(Math.max(0, Math.min(to, screens.length - 1)));
    setError(undefined);
  };
  const forward = () => {
    if (!ready[screen] || busy) return;
    if (isLast) return void finish();
    void save();
    go(step + 1);
  };
  const close = async () => {
    await save(true);
    await refreshMe().catch(() => undefined);
    window.location.hash = href.home;
  };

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

  const connectGarmin = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (gLoginId) {
        await garminMfa(gLoginId, gCode);
      } else {
        const r = await garminLogin(gEmail.trim(), gPassword);
        setGPassword('');
        if (r.status === 'mfa_required') {
          setGLoginId(r.loginId);
          return;
        }
      }
      setTimeout(() => go(step + 1), 900); // show "connected" for a moment, then move on
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    setError(undefined);
    try {
      // Choosing the Runn trainer starts the free first month (or nothing, if it is already on).
      if (a.coaching === 'runn' && !me.runnTrainer?.active && me.runnTrainer?.trialAvailable) {
        await api('/api/me/subscription/checkout', { method: 'POST' });
      }
      const out = await api<{ request: Record<string, unknown> | null }>('/api/me/onboarding/finish', { method: 'POST', json: { answers: a } });
      await refreshMe();
      if (out.request) {
        setPhase('working');
        const r = await api<{ draft: AiPlan }>(`/api/runners/${me.id}/ai-coach/plans`, { method: 'POST', json: out.request });
        setDraft(r.draft);
      }
      setPhase('done');
    } catch (err) {
      setPhase('questions');
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  /** "Start": the plan goes into the calendar and, with Garmin connected, onto the watch. */
  const start = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (draft) {
        await api(`/api/runners/${me.id}/ai-coach/plans/${draft.id}/apply`, { method: 'POST' });
        if (garmin.connected) await api(`/api/runners/${me.id}/garmin/plan-sync`, { method: 'POST' }).catch(() => undefined);
      }
      await refreshMe();
      window.location.hash = draft ? href.calendar : href.home;
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  if (!state) return <div className="fixed inset-0 z-50 bg-white" />;

  let body: ReactNode = null;
  switch (screen) {
    case 'race':
      body = (
        <Question
          label={t('Are you training for a race on a set date?')}
          value={a.hasRace}
          onChange={(v) => set({ hasRace: v })}
          options={[
            { value: true, label: t('Yes'), icon: 'flag' },
            { value: false, label: t('No'), icon: 'directions_run' },
          ]}
        />
      );
      break;
    case 'raceForm': {
      const distances = [5000, 10000, 21097, 42195];
      const isOther = race && race.distanceM > 0 && !distances.includes(race.distanceM);
      body = (
        <>
          <label className="block space-y-1.5 wizard-rise">
            <span className="font-semibold text-on-surface">{t('Race name')}</span>
            <input className={inputClass} value={race?.name ?? ''} maxLength={100} placeholder={t('e.g. Vilnius Marathon')} onChange={(e) => setRace({ name: e.target.value })} />
          </label>
          <label className="block space-y-1.5 wizard-rise" style={{ ['--d' as string]: '0.05s' }}>
            <span className="font-semibold text-on-surface">{t('Race date')}</span>
            <input type="date" className={inputClass} min={addDays(todayIso(), 3)} value={race?.date ?? ''} onChange={(e) => setRace({ date: e.target.value })} />
          </label>
          <Question
            label={t('Distance')}
            value={isOther ? -1 : race?.distanceM}
            cols={4}
            delay={0.1}
            onChange={(v) => {
              setOtherKm('');
              setRace({ distanceM: v });
            }}
            options={[
              { value: 5000, label: '5 km' },
              { value: 10000, label: '10 km' },
              { value: 21097, label: '21 km' },
              { value: 42195, label: '42 km' },
            ]}
          />
          <input
            className={`${inputClass} wizard-rise -mt-2`}
            inputMode="decimal"
            placeholder={t('Other distance, km')}
            value={otherKm}
            onChange={(e) => {
              setOtherKm(e.target.value);
              const km = Number(e.target.value.replace(',', '.'));
              if (km > 0) setRace({ distanceM: Math.round(km * 1000) });
            }}
          />
          <Question
            label={t('Surface')}
            value={race?.surface}
            delay={0.15}
            onChange={(v) => setRace({ surface: v })}
            options={[
              { value: 'road', label: t('Road'), icon: 'add_road' },
              { value: 'trail', label: t('Trail'), icon: 'landscape' },
            ]}
          />
          <div className="space-y-1.5 wizard-rise" style={{ ['--d' as string]: '0.2s' }}>
            <span className="font-semibold text-on-surface">{t('Goal time')}</span>
            <div className="flex gap-2">
              <input
                className={inputClass}
                placeholder={t('h:mm, e.g. 1:55')}
                value={timeText}
                onChange={(e) => {
                  setTimeText(e.target.value);
                  setRace({ targetTimeS: parseTime(e.target.value) });
                }}
              />
              <button
                type="button"
                aria-pressed={race?.targetTimeS == null && timeText === ''}
                className={`whitespace-nowrap rounded-2xl border px-3 ${race?.targetTimeS == null && timeText === '' ? 'border-primary bg-primary text-on-primary' : 'border-outline-variant/70 text-on-surface'}`}
                onClick={() => {
                  setTimeText('');
                  setRace({ targetTimeS: null });
                }}
              >
                {t('Just finish')}
              </button>
            </div>
          </div>
        </>
      );
      break;
    }
    case 'aim':
      body = (
        <Question
          label={t('What do you want most?')}
          value={a.aim}
          onChange={(v) => set({ aim: v })}
          options={[
            { value: 'start', label: t('Start running'), icon: 'directions_walk' },
            { value: 'regular', label: t('Run regularly'), icon: 'event_repeat' },
            { value: 'faster', label: t('Run faster'), icon: 'speed' },
            { value: 'endurance', label: t('Run longer'), icon: 'route' },
          ]}
        />
      );
      break;
    case 'load':
      body = (
        <>
          <Question
            label={t('How much do you run a week now?')}
            value={a.weeklyKm}
            note={state.suggestions ? t('From your runs: about {n} km a week.', { n: state.suggestions.weeklyKm }) : undefined}
            onChange={(v) => set(v === 'none' ? { weeklyKm: v, longest: 'lt5' } : { weeklyKm: v })}
            options={[
              { value: 'none', label: t('I don’t run') },
              { value: '0_25', label: t('0–25 km') },
              { value: '25_45', label: t('25–45 km') },
              { value: '45p', label: t('Over 45 km') },
            ]}
          />
          {a.weeklyKm && a.weeklyKm !== 'none' && (
            <Question
              label={t('Your longest run in the last month?')}
              value={a.longest}
              delay={0.05}
              note={state.suggestions ? t('From your runs: {n} km.', { n: state.suggestions.longestKm }) : undefined}
              onChange={(v) => set({ longest: v })}
              options={[
                { value: 'lt5', label: t('Under 5 km') },
                { value: '5_10', label: t('5–10 km') },
                { value: '10_18', label: t('10–18 km') },
                { value: '18p', label: t('Over 18 km') },
              ]}
            />
          )}
        </>
      );
      break;
    case 'schedule':
      body = (
        <>
          <Question
            label={t('How many days a week can you run?')}
            value={a.days}
            cols={4}
            onChange={(v) => set({ days: v })}
            options={[
              { value: 2, label: '2' },
              { value: 3, label: '3' },
              { value: 4, label: '4' },
              { value: 5, label: '5+' },
            ]}
          />
          <Question
            label={t('Best day for your long run?')}
            value={a.longRunDay}
            cols={3}
            delay={0.08}
            onChange={(v) => set({ longRunDay: v })}
            options={[
              { value: 'sat', label: t('On Saturday') },
              { value: 'sun', label: t('On Sunday') },
              { value: 'weekday', label: t('On a weekday') },
            ]}
          />
          <Question
            label={t('Time for a run on a weekday?')}
            value={a.weekdayTime}
            cols={4}
            delay={0.16}
            onChange={(v) => set({ weekdayTime: v })}
            options={[
              { value: '30', label: t('30 min') },
              { value: '45', label: t('45 min') },
              { value: '60', label: t('1 h') },
              { value: '90', label: t('More') },
            ]}
          />
        </>
      );
      break;
    case 'injury':
      body = (
        <>
          <Question
            label={t('Does anything hurt, or were you injured lately?')}
            value={a.injury}
            cols={1}
            onChange={(v) => set({ injury: v })}
            options={[
              { value: 'no', label: t('No'), icon: 'check_circle' },
              { value: 'past', label: t('It did, it’s fine now'), icon: 'healing' },
              { value: 'now', label: t('Yes, it hurts now'), icon: 'personal_injury' },
            ]}
          />
          {a.injury === 'now' && <p className="wizard-rise text-[#8a4b00]">{t('We’ll start with easy runs only. Please check with a doctor too.')}</p>}
        </>
      );
      break;
    case 'watch':
      body = (
        <>
          <Question
            label={t('Do you run with a watch?')}
            value={a.watch}
            cols={1}
            onChange={(v) => set({ watch: v })}
            options={[
              { value: 'garmin', label: 'Garmin', icon: 'watch' },
              { value: 'strava', label: t('Other, with Strava'), icon: 'sync_alt' },
              { value: 'none', label: t('No watch'), icon: 'block' },
            ]}
          />
          {a.watch === 'strava' && <p className="wizard-rise text-on-surface-variant">{t('You can connect Strava in Settings → Data sources.')}</p>}
        </>
      );
      break;
    case 'garmin':
      body = garmin.connected ? (
        <p className="wizard-rise flex items-center gap-2 font-semibold text-secondary">
          <Icon name="check_circle" className="text-xl" filled /> {t('Garmin is connected.')}
        </p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void connectGarmin();
          }}
        >
          <div className="wizard-rise space-y-1">
            <p className="font-semibold text-on-surface">{t('Sign in to Garmin Connect')}</p>
            <p className="text-on-surface-variant">{t('Use the email and password of your Garmin Connect app. The password goes to Garmin once and is never saved.')}</p>
          </div>
          {!gLoginId ? (
            <>
              <input className={`${inputClass} wizard-rise`} style={{ ['--d' as string]: '0.05s' }} type="email" required autoComplete="username" placeholder={t('Garmin email')} value={gEmail} onChange={(e) => setGEmail(e.target.value)} />
              <input className={`${inputClass} wizard-rise`} style={{ ['--d' as string]: '0.1s' }} type="password" required autoComplete="current-password" placeholder={t('Garmin password')} value={gPassword} onChange={(e) => setGPassword(e.target.value)} />
            </>
          ) : (
            <input className={`${inputClass} wizard-rise tracking-[0.4em]`} inputMode="numeric" autoComplete="one-time-code" required placeholder={t('Verification code')} value={gCode} onChange={(e) => setGCode(e.target.value)} />
          )}
          <button type="submit" className="wizard-rise h-12 w-full rounded-2xl bg-primary font-semibold text-on-primary disabled:opacity-50" style={{ ['--d' as string]: '0.15s' }} disabled={busy}>
            {busy ? t('Connecting…') : gLoginId ? t('Verify') : t('Connect')}
          </button>
          <button type="button" className="wizard-rise h-12 w-full rounded-2xl border border-outline-variant/70 text-on-surface" style={{ ['--d' as string]: '0.2s' }} onClick={() => go(step + 1)}>
            {t('I’ll add my watch later')}
          </button>
        </form>
      );
      break;
    case 'coaching':
      body = (
        <>
          <Question
            label={t('Who will plan your training?')}
            value={a.coaching === 'both' ? 'runn' : a.coaching}
            cols={1}
            onChange={(v) => set({ coaching: v })}
            options={[
              {
                value: 'runn',
                label: t('Runn trainer'),
                icon: 'neurology',
                text: t('Reads your sleep and every run, and writes your plan from them. First 30 days free.'),
              },
              { value: 'trainer', label: t('Enter a trainer’s code'), icon: 'sports', text: t('Your personal trainer writes the plan.') },
              { value: 'later', label: t('I’ll decide later'), icon: 'schedule' },
            ]}
          />
          {a.coaching === 'trainer' &&
            (coach ? (
              <p className="wizard-rise flex items-center gap-2 text-on-surface">
                <Icon name="check_circle" className="text-xl text-secondary" filled /> {t('You train with {name}.', { name: coach.name })}
              </p>
            ) : (
              <div className="flex gap-2 wizard-rise">
                <input className={`${inputClass} uppercase tracking-widest`} placeholder="ABCD-EFGH" maxLength={9} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
                <button type="button" className="rounded-2xl bg-primary px-4 text-on-primary disabled:opacity-50" disabled={busy || code.replace('-', '').length < 8} onClick={() => void join()}>
                  {t('Join')}
                </button>
              </div>
            ))}
          {busy && a.coaching === 'runn' && (
            <p className="wizard-rise flex items-center gap-2 text-primary">
              <Icon name="progress_activity" className="text-xl animate-spin" /> {t('Writing your plan…')}
            </p>
          )}
        </>
      );
      break;
  }

  const canGo = ready[screen] && !busy;

  if (phase !== 'questions')
    return (
      <div className="fixed inset-0 z-50 flex flex-col bg-white font-body text-base md:text-lg text-on-surface">
        <main className="flex flex-1 overflow-y-auto px-5">
          {phase === 'working' ? (
            <div className="m-auto flex flex-col items-center gap-6 text-center wizard-step-next">
              <span className="relative flex h-28 w-28 items-center justify-center">
                <span className="absolute inset-0 animate-ping rounded-[9999px] bg-primary/20" />
                <span className="relative flex h-24 w-24 items-center justify-center rounded-[9999px] bg-primary text-on-primary shadow-xl">
                  <BigIcon name="sprint" size="48px" />
                </span>
              </span>
              <WorkingPhrases garminOn={garmin.connected} />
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
              {draft && garmin.connected && <p className="text-on-surface-variant wizard-rise" style={{ ['--d' as string]: '0.4s' }}>{t('The plan also goes to your Garmin watch.')}</p>}
            </div>
          )}
        </main>
      </div>
    );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white font-body text-base md:text-lg text-on-surface">
      <div className="flex items-center justify-end px-3 pt-3 md:px-6 md:pt-5">
        <button type="button" onClick={() => void close()} aria-label={t('Close')} className="flex h-12 w-12 md:h-14 md:w-14 items-center justify-center rounded-full text-on-surface transition-transform hover:rotate-90 hover:bg-surface-container">
          <BigIcon name="close" size="clamp(36px, 4vw, 44px)" />
        </button>
      </div>
      {/* m-auto (not items-center): centred when it fits, scrolls from the top when it doesn't */}
      <main className="flex flex-1 overflow-y-auto px-5">
        {/* key: each step mounts fresh, so it slides in from the side it comes from */}
        <div
          key={screen}
          className={`m-auto w-full max-w-md md:max-w-xl py-2 ${screen === 'raceForm' ? 'space-y-4 md:space-y-5' : 'space-y-6 md:space-y-8'} ${dir === 'next' ? 'wizard-step-next' : 'wizard-step-back'}`}
        >
          {body}
          {error && <p className="text-error">{error}</p>}
        </div>
      </main>
      <footer className="px-5 pb-6 md:pb-10">
        <div className="mx-auto flex w-full max-w-md md:max-w-xl items-center justify-between">
          <button
            type="button"
            aria-label={t('Back')}
            disabled={step === 0}
            onClick={() => go(step - 1)}
            className="flex h-14 w-14 md:h-16 md:w-16 items-center justify-center rounded-full text-on-surface/25 transition-colors hover:text-on-surface/60 disabled:invisible"
          >
            <BigIcon name="arrow_back" size="clamp(30px, 3vw, 36px)" />
          </button>
          {/* Steps as dots */}
          <div className="flex items-center gap-1.5" aria-hidden>
            {screens.map((s, i) => (
              <span key={s} className={`h-1.5 rounded-full transition-all duration-300 ${i === step ? 'w-6 bg-primary' : i < step ? 'w-1.5 bg-primary/50' : 'w-1.5 bg-on-surface/15'}`} />
            ))}
          </div>
          <button
            type="button"
            key={canGo ? 'ready' : 'wait'}
            aria-label={isLast ? t('Finish') : t('Next')}
            disabled={!canGo}
            onClick={forward}
            className={`flex h-14 w-14 md:h-16 md:w-16 items-center justify-center rounded-full transition-all duration-300 ${
              canGo ? 'wizard-ready bg-primary text-on-primary shadow-lg hover:scale-105' : 'text-on-surface/20'
            }`}
          >
            <BigIcon name={isLast ? 'check' : 'arrow_forward'} size="clamp(30px, 3vw, 36px)" className={busy ? 'animate-pulse' : ''} />
          </button>
        </div>
      </footer>
    </div>
  );
}
