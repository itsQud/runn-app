import { MaxHrFields, type MaxHrSource } from '../../components/runner/MaxHrFields';
import { readRunningBackground, type RunningBackground, type RunningPattern } from '../../lib/runningBackground';
import { RunningBackgroundFields } from '../../components/runner/RunningBackgroundFields';
// Runner onboarding retains the existing progression and saves; Ritmas owns presentation only.
import { PlanPickerCompact } from '../plans/PlanCatalog';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { api, errorText } from '../../lib/api';
import { addDays, formatDate, todayIso } from '../../lib/format';
import { legacyLongRunDays, ONBOARDING_COUNTS, ONBOARDING_SESSION_TIERS, toggleChoice, WEEKDAYS_MON0, type OnboardingCount, type OnboardingSessionTier, type Weekday } from '../../lib/schedulePreferences';
import { canOpenRunnCoach, defaultsToRunnCoach } from '../../lib/adaptiveCoachEntry';
import { href } from '../../router';
import { getLang, t } from '../../i18n/i18n';
import './ritmas-onboarding.css';
import { Icon } from '../../components/ui';
import { RaceNameInput } from '../../components/runner/RaceNameInput';
import { RaceDetails } from '../../components/runner/RaceDetails';
import { acceptsRaceDistance, formatOfficialDistance, officialDistances, type PublicRace } from '../../lib/raceCatalog';
import { inputClass as baseInput } from '../../components/styles';

// Fields use the wizard's one text size too.
const inputClass = `${baseInput} !text-base md:!text-lg`;
import { BigIcon, PlanBuildScreen } from './PlanBuild';
import { IntegrationsProvider, useIntegrations } from '../../integrations/IntegrationsContext';

const SESSION_TIME_LABELS:Record<OnboardingSessionTier,[string,string]>={
  '15':['15 min.','15 min'], '30':['30 min.','30 min'], '45':['45 min.','45 min'],
  '60':['1 val.','1 h'], '75':['1 val. 15 min.','1 h 15 min'], '90':['1 val. 30 min.','1 h 30 min'],
};

interface Race {
  name: string;
  date: string;
  distanceM: number;
  surface: 'road' | 'trail';
  targetTimeS: number | null;
}
interface Answers {
  maxHr?: number | null;
  maxHrSource?: MaxHrSource;
  coaching?: 'runn' | 'trainer' | 'both' | 'later';
  hasRace?: boolean;
  runningBackground?: RunningBackground;
  race?: Race;
  aim?: 'start' | 'regular' | 'faster' | 'endurance';
  weeklyKm?: 'none' | '0_25' | '25_45' | '45p';
  longest?: 'lt5' | '5_10' | '10_18' | '18p';
  days?: OnboardingCount;
  daysOptions?: OnboardingCount[];
  runWeekdays?: Weekday[];
  longRunDay?: 'sat' | 'sun' | 'weekday';
  longRunWeekdays?: Weekday[];
  weekdayTime?: OnboardingSessionTier;
  injury?: 'no' | 'past' | 'now';
  watch?: 'garmin' | 'strava' | 'none';
}
interface OnboardingState {
  deviceMaxHr?: number;
  profile: { answers: Answers } | null;
  suggestions: { weeklyKm: number; longestKm: number; answers: Pick<Answers, 'weeklyKm' | 'longest'> } | null;
  connected: { garmin: boolean; strava: boolean };
}

/** One question: bold text (same size as the rest) and 2–4 answer buttons that rise in one by one. */
function Question<T extends string | number | boolean>({
  label,
  value,
  values,
  options,
  onChange,
  cols = 2,
  note,
  delay = 0,
}: {
  label: string;
  value?: T;
  values?: readonly T[];
  options: { value: T; label: string; icon?: string; text?: string; disabled?:boolean }[];
  onChange: (v: T) => void;
  cols?: 1 | 2 | 3 | 4;
  note?: string;
  delay?: number;
}) {
  return (
    <fieldset className="space-y-3 wizard-rise" style={{ ['--d' as string]: `${delay}s` }}>
      <legend className="mb-3 font-semibold text-on-surface">{label}</legend>
      {note && <p className="text-on-surface-variant">{note}</p>}
      <div className={`grid gap-2 md:gap-3 ${cols === 4 ? 'grid-cols-4' : cols === 3 ? 'grid-cols-3' : cols === 1 ? 'grid-cols-1' : 'grid-cols-2'}`} role={values ? 'group' : 'radiogroup'} aria-label={label}>
        {options.map((o, i) => {
          const on = values ? values.includes(o.value) : value === o.value;
          return (
            <button
              key={String(o.value)}
              type="button"
              role={values ? 'checkbox' : 'radio'}
              aria-checked={on}
              disabled={o.disabled}
              onClick={() => onChange(o.value)}
              style={{ ['--d' as string]: `${delay + 0.06 * (i + 1)}s` }}
              className={`wizard-rise ${on ? 'wizard-pop' : ''} flex min-h-12 md:min-h-14 items-center gap-2 rounded-2xl border px-3 py-2.5 disabled:opacity-40 md:px-4 md:py-3 leading-snug transition-colors duration-200 ${
                o.text ? 'justify-start text-left' : 'justify-center text-center'
              } ${on ? 'border-primary bg-primary text-on-primary shadow-[0_10px_24px_-12px_rgba(40,78,59,0.45)]' : 'border-outline-variant/70 bg-surface-container-lowest text-on-surface hover:border-primary/50 hover:bg-primary-fixed/20'}`}
            >
              {values && on && <Icon aria-hidden name="check" className="shrink-0" />}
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
  const [selectedRace, setSelectedRace] = useState<PublicRace>();
  const [otherKm, setOtherKm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // After the last question: a trainer-managed plan request, if this account uses that workflow.
  const runnCoachAvailable=canOpenRunnCoach(me);
  const runnCoachDefault=defaultsToRunnCoach(me);
  const [finished, setFinished] = useState<{ request: Record<string, unknown> | null } | null>(null);

  useEffect(() => {
    void api<OnboardingState>('/api/me/onboarding').then((s) => {
      setState(s);
      setA({ ...(!runnCoachAvailable ? s.suggestions?.answers ?? {} : {}), ...(s.profile?.answers ?? {}) });
    });
  }, [runnCoachAvailable]);

  const setRace = (patch: Partial<Race>) =>
    setA((x) => ({ ...x, race: { name: '', date: '', distanceM: 0, surface: 'road', targetTimeS: null, ...x.race, ...patch } }));
  const watchAsked = !runnCoachAvailable && state && !state.connected.garmin && !state.connected.strava;

  // Order: race → aim → running now → schedule → injury → watch → who plans.
  const screens = useMemo(() => {
    const s: string[] = ['runningPattern', 'runningBackground', 'race'];
    if (a.hasRace) s.push('raceForm');
    if (!a.hasRace) s.push('aim'); // a clear race goal says what they want
    s.push('load', 'maxHr', 'schedule');
    if(!runnCoachAvailable)s.push('injury');
    if (watchAsked) s.push('watch');
    // Chose Garmin: sign in right here (or skip it for later).
    if (watchAsked && garmin.legacySignInAvailable === true && a.watch === 'garmin') s.push('garmin');
    s.push('coaching');
    return s;
  }, [a.hasRace, a.watch, runnCoachAvailable, watchAsked, garmin.legacySignInAvailable]);
  const currentStep = Math.min(step, screens.length - 1);
  const screen = screens[currentStep];
  const lt = getLang() === 'lt';
  const isLast = screen === 'coaching';

  const race = a.race;
  const countsFor = (x: Answers) => x.daysOptions ?? (x.days === undefined ? [] : [x.days]);
  const runningDaysFor=(x:Answers)=>x.runWeekdays??[];
  const longDaysFor = (x: Answers) => (x.longRunWeekdays ?? legacyLongRunDays(x.longRunDay)).filter(day=>runningDaysFor(x).includes(day));
  const weekdayOptions=WEEKDAYS_MON0.map(value=>({value,label:formatDate(`2024-01-0${value+1}`,{weekday:'short'})}));
  const readyWith = (x: Answers): Record<string, boolean> => ({
    runningPattern: x.runningBackground != null,
    runningBackground: x.runningBackground != null,
    race: x.hasRace != null,
    raceForm: Boolean(x.race?.name.trim() && x.race.date && acceptsRaceDistance(selectedRace, x.race.distanceM) && x.race.surface && (x.race.targetTimeS != null || timeText === '')),
    aim: Boolean(x.aim),
    load: Boolean(x.weeklyKm && (x.weeklyKm === 'none' || x.longest)),
    schedule: Boolean(runningDaysFor(x).length && (countsFor(x).length || runningDaysFor(x).length===1) && x.weekdayTime),
    maxHr: x.maxHr !== undefined,
    injury: Boolean(x.injury),
    watch: Boolean(x.watch),
    garmin: garmin.connected,
    coaching: x.coaching === 'runn' || x.coaching === 'later' || (x.coaching === 'trainer' && Boolean(coach)),
  });
  const ready = readyWith(a);

  const save = (dismissed = false, answers = a) => api('/api/me/onboarding', { method: 'PUT', json: { answers, dismissed } }).catch(() => undefined);
  // A pending auto-advance (the tapped answer pops first, then the screen moves on).
  const advanceTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(advanceTimer.current), []);
  const go = (to: number) => {
    clearTimeout(advanceTimer.current);
    setDir(to > step ? 'next' : 'back');
    setStep(Math.max(0, Math.min(to, screens.length - 1)));
    setError(undefined);
  };
  /** Next screen, or finish on the last one. `answers` are passed in because state may not have caught up yet. */
  const forward = (answers = a) => {
    if (!readyWith(answers)[screen] || busy) return;
    if (isLast) return void finish(answers);
    void save(false, answers);
    go(step + 1);
  };
  /**
   * An answer was tapped. Moves on once the screen is complete: right away when this tap completed
   * it, or when the tapped question is the screen's last one (so a screen that was already filled in,
   * e.g. from your runs or after going back, moves on when you tap its last question).
   */
  const pick = (patch: Partial<Answers>, lastQuestion = true) => {
    const next = { ...a, ...patch };
    setA(next);
    if (screen === 'schedule' || busy || !readyWith(next)[screen]) return;
    if (!lastQuestion && readyWith(a)[screen]) return;
    clearTimeout(advanceTimer.current);
    advanceTimer.current = setTimeout(() => forward(next), isLast ? 150 : 320);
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
      return;
    } finally {
      setBusy(false);
    }
    void finish({ ...a, coaching: 'trainer' }); // joined: that was the last answer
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

  const finish = async (answers = a) => {
    setBusy(true);
    setError(undefined);
    try {
      // The optional RUNN Trainer subscription starts its trial; the built-in weekly coach is available separately.
      if (!runnCoachAvailable && answers.coaching === 'runn' && !me.runnTrainer?.active && me.runnTrainer?.trialAvailable) {
        await api('/api/me/subscription/checkout', { method: 'POST' });
      }
      const out = await api<{ request: Record<string, unknown> | null }>('/api/me/onboarding/finish', { method: 'POST', json: { answers } });
      await refreshMe();
      if(runnCoachDefault&&(answers.coaching==='runn'||answers.coaching==='both')){
        window.location.hash=href.adaptiveCoach;
        return;
      }
      setFinished({request:runnCoachAvailable?null:out.request});
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (!state) return <div className="fixed inset-0 z-50 grid place-items-center bg-surface" role="status">{t('Loading…')}</div>;

  // Screens with typed fields (and a Garmin that is already connected) move on with this button.
  const continueButton = (
    <button
      type="submit"
      disabled={!ready[screen] || busy}
      onClick={screen === 'raceForm' ? undefined : () => forward()}
      className="ritmas-onboard__continue wizard-rise h-12 md:h-14 w-full rounded-2xl font-semibold transition-opacity disabled:opacity-40"
      style={{ ['--d' as string]: '0.25s' }}
    >
      {t('Continue')}
    </button>
  );

  let body: ReactNode = null;
  switch (screen) {
    case 'runningPattern':
      body=<Question<RunningPattern>
        label={lt?'Ar šiuo metu bėgioji?':'Do you currently run?'}
        value={a.runningBackground?.pattern}
        onChange={pattern=>pick({runningBackground:a.runningBackground?.pattern===pattern?a.runningBackground:{pattern}})}
        options={[
          {value:'regular',label:lt?'Bėgioju reguliariai':'I run regularly',icon:'directions_run'},
          {value:'occasional',label:lt?'Bėgioju retkarčiais':'I run occasionally',icon:'schedule'},
          {value:'returning',label:lt?'Dabar nebėgioju, bet anksčiau bėgiojau':'I used to run, but not now',icon:'history'},
          {value:'starting',label:lt?'Tik pradedu':'I’m just starting',icon:'sprint'},
        ]}/>;
      break;
    case 'runningBackground':
      body=a.runningBackground?<form className="space-y-4" onSubmit={e=>{
        e.preventDefault();
        const runningBackground=readRunningBackground(a.runningBackground,todayIso());
        forward({...a,runningBackground});
      }}>
        <RunningBackgroundFields value={a.runningBackground} lt={lt} inputClass={inputClass}
          onChange={runningBackground=>setA(x=>({...x,runningBackground}))}/>
        <button type="submit" className="ritmas-onboard__continue h-12 w-full rounded-2xl font-semibold" disabled={busy}>{t('Continue')}</button>
      </form>:null;
      break;
    case 'race':
      body = (
        <Question
          label={t('Are you training for a race on a set date?')}
          value={a.hasRace}
          onChange={(v) => pick({ hasRace: v })}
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
      const official = selectedRace ? officialDistances(selectedRace) : [];
      const manual = () => { setSelectedRace(undefined); setOtherKm(''); setRace({ distanceM: 0 }); };
      body = (
        <form
          className="space-y-4 md:space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            forward();
          }}
        >
          <div className="wizard-rise">
            <RaceNameInput
              className={inputClass}
              label={t('Race name')}
              value={race?.name ?? ''}
              minDate={addDays(todayIso(), 3)}
              onChange={(name) => {
                if (selectedRace) { setSelectedRace(undefined); setOtherKm(''); setRace({ name, distanceM: 0 }); }
                else setRace({ name });
              }}
              onSelect={(event) => {
                const choices = officialDistances(event).filter((m) => m >= 1000);
                setSelectedRace(event);
                setOtherKm('');
                setRace({ name: event.name, date: event.date, distanceM: choices.length === 1 ? choices[0] : 0 });
              }}
            />
          </div>
          {selectedRace && <RaceDetails race={selectedRace} onManual={manual} />}
          <label className="block space-y-1.5 wizard-rise" style={{ ['--d' as string]: '0.05s' }}>
            <span className="font-semibold text-on-surface">{t('Race date')}</span>
            <input type="date" className={inputClass} readOnly={Boolean(selectedRace)} min={addDays(todayIso(), 3)} value={race?.date ?? ''} onChange={(e) => setRace({ date: e.target.value })} />
          </label>
          {selectedRace ? <div>
            {official.some((m) => m >= 1000) ? <Question
              label={t('Distance')} value={race?.distanceM} cols={official.length === 1 ? 1 : 2}
              onChange={(distanceM) => setRace({ distanceM })}
              options={official.filter((m) => m >= 1000).map((m) => ({ value: m, label: formatOfficialDistance(m) }))}
            /> : <p>{t('Official distances have not been verified.')}</p>}
            {official.some((m) => m < 1000) && <p className="mt-2 text-sm">
              {official.filter((m) => m < 1000).map(formatOfficialDistance).join(', ')} · {t('Training goals require at least 1 km.')}
            </p>}
          </div> : <>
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
              setRace({ distanceM: Number.isFinite(km) && km > 0 ? Math.round(km * 1000) : 0 });
            }}
          />
          </>}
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
          {continueButton}
        </form>
      );
      break;
    }
    case 'aim':
      body = (
        <Question
          label={t('What do you want most?')}
          value={a.aim}
          onChange={(v) => pick({ aim: v })}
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
            onChange={(v) => pick(v === 'none' ? { weeklyKm: v, longest: 'lt5' } : { weeklyKm: v }, v === 'none')}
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
              onChange={(v) => pick({ longest: v })}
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
    case 'maxHr':
      body = (<><MaxHrFields lt={lt} initial={a.maxHr} initialSource={a.maxHrSource} deviceMaxHr={state.deviceMaxHr} inputClass={inputClass} onAnswer={(maxHr,maxHrSource)=>setA(x=>({...x,maxHr,maxHrSource}))}/>{continueButton}</>);
      break;
    case 'schedule':
      body = (
        <>
          <Question
            label={t('Which weekdays can you run?')}
            note={runnCoachAvailable?t('Choose every day you are available. You can set minutes for each day in the RUNN coach.'):t('Select all options that work for you.')}
            values={runningDaysFor(a)}
            cols={3}
            onChange={(v: Weekday) => {
              const runWeekdays=toggleChoice(runningDaysFor(a),v);
              const priorLong=a.longRunWeekdays??legacyLongRunDays(a.longRunDay);
              pick({runWeekdays,longRunWeekdays:priorLong.filter(day=>runWeekdays.includes(day))},false);
            }}
            options={weekdayOptions}
          />
          <Question
            label={t('How many days a week can you run?')}
            note={t('Select all options that work for you.')}
            values={countsFor(a)}
            cols={4}
            onChange={(v: OnboardingCount) => pick({ daysOptions: toggleChoice(countsFor(a), v) }, false)}
            options={ONBOARDING_COUNTS.map(value => ({ value, label: value === 5 ? '5+' : String(value) }))}
          />
          <Question
            label={t('Which days work for a long run?')}
            note={t('Choose any of your available days, or leave these blank.')}
            values={longDaysFor(a)}
            cols={3}
            delay={0.08}
            onChange={(v: Weekday) => pick({ longRunWeekdays: toggleChoice(longDaysFor(a), v) }, false)}
            options={weekdayOptions.map(o=>({...o,disabled:!runningDaysFor(a).includes(o.value)}))}
          />
          <Question
            label={runnCoachAvailable?(lt?'Kiek laiko gali skirti vienam bėgimui?':'How much time can you spend on one run?'):t('Time for a run on a weekday?')}
            value={a.weekdayTime}
            cols={3}
            delay={0.16}
            onChange={(v) => pick({ weekdayTime: v }, false)}
            options={ONBOARDING_SESSION_TIERS.map(value=>({value,label:SESSION_TIME_LABELS[value][lt?0:1]}))}
          />
          {continueButton}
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
            onChange={(v) => pick({ injury: v })}
            options={[
              { value: 'no', label: t('No'), icon: 'check_circle' },
              { value: 'past', label: t('It did, it’s fine now'), icon: 'healing' },
              { value: 'now', label: t('Yes, it hurts now'), icon: 'personal_injury' },
            ]}
          />
          {a.injury === 'now' && <p className="wizard-rise text-warning">{t('We’ll start with easy runs only. Please check with a doctor too.')}</p>}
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
            onChange={(v) => pick({ watch: v })}
            options={[
              ...(garmin.legacySignInAvailable === true ? [{ value: 'garmin', label: 'Garmin', icon: 'watch' } as const] : []),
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
        <>
          <p className="wizard-rise flex items-center gap-2 font-semibold text-secondary">
            <Icon name="check_circle" className="text-xl" filled /> {t('Garmin is connected.')}
          </p>
          {continueButton}
        </>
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
          {!busy && !runnCoachAvailable && <PlanPickerCompact />}
          <Question
            label={t('Who will plan your training?')}
            value={a.coaching === 'both' ? 'runn' : a.coaching}
            cols={1}
            onChange={(v) => pick({ coaching: v })}
            options={[
              ...(!runnCoachAvailable || runnCoachDefault ? [{
                value: 'runn' as const,
                label: runnCoachDefault ? t('Runn coach') : t('Runn trainer'),
                icon: 'neurology',
                text: runnCoachAvailable ? t('Set up the RUNN coach. Your activity history is used only after you consent.') : t('Daily recommendations, activity analysis and calendar insights. Your human trainer keeps ownership of your training plan.'),
              }] : []),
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
              <Icon name="progress_activity" className="text-xl animate-spin" /> {runnCoachAvailable ? t('Saving…') : t('Writing your plan…')}
            </p>
          )}
        </>
      );
      break;
  }


  if (finished) return <PlanBuildScreen request={finished.request} allSetOnly={!finished.request} garminOn={garmin.connected} />;

  return (
    <div className="ritmas-onboard fixed inset-0 z-50 font-body text-base md:text-lg text-on-surface">
      <aside className="ritmas-onboard__photo" aria-hidden="true">
        <p>RUNN<span> / </span>01</p>
      </aside>
      <div className="ritmas-onboard__form">
        <header className="ritmas-onboard__header">
          <div className="min-w-0">
            <p className="ritmas-onboard__step">{lt ? 'Žingsnis' : 'Step'} {currentStep + 1} / {screens.length}</p>
          </div>
          <button type="button" onClick={() => void close()} aria-label={t('Close')} className="ritmas-onboard__control">
            <BigIcon name="close" size="26px" />
          </button>
          <progress className="ritmas-onboard__progress" aria-label={lt ? 'Registracijos eiga' : 'Setup progress'} value={currentStep + 1} max={screens.length} />
        </header>
        <main className="ritmas-onboard__scroll">
          <div key={screen} className={`ritmas-onboard__body ${screen === 'raceForm' ? 'space-y-4 md:space-y-5' : 'space-y-6 md:space-y-8'} ${dir === 'next' ? 'wizard-step-next' : 'wizard-step-back'}`}>
            {body}
            {error && <p role="alert" className="text-error">{error}</p>}
          </div>
        </main>
        {currentStep > 0 && <footer className="ritmas-onboard__footer">
          <button type="button" onClick={() => go(step - 1)} className="ritmas-onboard__back">
            <BigIcon name="arrow_back" size="23px" /> {t('Back')}
          </button>
        </footer>}
      </div>
    </div>
  );
}
