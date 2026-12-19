import { useEffect, useState, type ReactNode } from 'react';
import { PromoBanner } from '../../components/PromoBanner';
import { getLang, locale, num, t } from '../../i18n/i18n';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';
import { href } from '../../router';
import { Icon } from '../../components/ui';
import { ConnectScene, MetricsScene, PlanScene, ProgressScene } from './Scenes';
import { useCountUp, useInView } from './motion';
import './ritmas-landing.css';

// ---------- small building blocks ----------

const cta = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded-full bg-brand px-7 py-3.5 font-label text-[15px] font-semibold text-white shadow-[0_10px_30px_-10px_rgba(49,92,70,0.8)] transition-all hover:bg-brand-bright hover:-translate-y-0.5',
  light:
    'inline-flex items-center justify-center gap-2 rounded-full bg-inverse-surface px-7 py-3.5 font-label text-[15px] font-semibold text-inverse-on-surface transition-all hover:-translate-y-0.5 hover:shadow-lg',
  ghostDark:
    'inline-flex items-center justify-center gap-2 rounded-full border border-white/25 px-7 py-3.5 font-label text-[15px] font-semibold text-white transition-colors hover:bg-white/10',
};

function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const [ref, shown] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} data-shown={shown} className={`reveal ${className}`} style={{ ['--delay' as string]: `${delay}s` }}>
      {children}
    </div>
  );
}

function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return (
    <p className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-label font-semibold uppercase tracking-[0.14em] ${dark ? 'bg-white/10 text-brand-soft' : 'bg-secondary-container text-on-secondary-container'}`}>
      {children}
    </p>
  );
}

const scrollToId = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });

// ---------- sections ----------

function Nav() {
  const [solid, setSolid] = useState(false);
  useEffect(() => {
    const onScroll = () => setSolid(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const links: [string, string][] = [
    ['how', t('How it works')],
    ['features', t('Features')],
    ['pricing', t('Pricing')],
    ['faq', t('FAQ')],
  ];
  return (
    <header className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${solid ? 'bg-surface/95 backdrop-blur-xl shadow-[0_1px_0_rgba(29,30,32,0.06)]' : 'bg-transparent'}`}>
      <nav className="mx-auto flex h-16 md:h-20 max-w-7xl items-center justify-between gap-4 px-5 md:px-8" aria-label={t('Main')}>
        <a href={href.home} className="flex items-center gap-2.5" aria-label={t('Runn home')}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-bright text-white">
            <Icon name="sprint" className="text-xl" />
          </span>
          <span className={`font-headline text-xl font-bold tracking-tight transition-colors ${solid ? 'text-ink' : 'text-white'}`}>RUNN</span>
        </a>
        <ul className="hidden lg:flex items-center gap-8">
          {links.map(([id, label]) => (
            <li key={id}>
              <button type="button" onClick={() => scrollToId(id)} className={`font-label text-sm font-medium transition-colors ${solid ? 'text-on-surface-variant hover:text-primary' : 'text-white/80 hover:text-white'}`}>
                {label}
              </button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitch className={solid ? '' : 'bg-white/15 [&_button[aria-pressed=false]]:text-white/80'} />
          <a href={href.login} className={`hidden sm:inline font-label text-sm font-semibold transition-colors ${solid ? 'text-ink hover:text-primary' : 'text-white hover:text-brand-soft'}`}>
            {t('Sign in')}
          </a>
          <a href={href.signup} className="whitespace-nowrap rounded-full bg-brand px-4 sm:px-5 py-2.5 font-label text-sm font-semibold text-white transition-colors hover:bg-brand-bright">
            <span className="sm:hidden">{t('Start')}</span>
            <span className="hidden sm:inline">{t('Start free')}</span>
          </a>
        </div>
      </nav>
    </header>
  );
}

function Hero() {
  const lt = getLang() === 'lt';
  return (
    <section className="ritmas-hero" aria-labelledby="ritmas-title">
      <img className="ritmas-hero__photo" src="/landing/ritmas-dawn.svg" alt="" fetchPriority="high" width="1536" height="1024" />
      <div className="ritmas-hero__content">
        <p className="ritmas-hero__kicker"><span aria-hidden="true" />{lt ? 'Tavo bėgimo ritmas' : 'Find your running rhythm'}</p>
        <h1 id="ritmas-title">{lt ? 'Bėk savo ritmu.' : 'Run in your rhythm.'}</h1>
        <p className="ritmas-hero__lede">{lt
          ? 'Žinok, ką bėgti šiandien, kodėl tai svarbu ir kaip artėji prie savo tikslo.'
          : 'Know what to run today, why it matters, and how it brings you closer to your goal.'}</p>
        <div className="ritmas-hero__actions">
          <a href={href.signup} className="ritmas-hero__primary">{t('Start free')} <Icon name="arrow_outward" className="text-xl" /></a>
          <a href={href.login} className="ritmas-hero__secondary">{t('Sign in')}</a>
        </div>
      </div>
      <span className="ritmas-hero__note" aria-hidden="true">RUNN / 01</span>
    </section>
  );
}

function StartingPoints() {
  const lt = getLang() === 'lt';
  const navigation = [
    { id: 'how', n: '01', en: ['Today', 'Open the day with one clear next step.'], lt: ['Šiandien', 'Viena aiški treniruotė ir vietos poilsiui.'] },
    { id: 'features', n: '02', en: ['Your coach', 'A plan that can change when your week does.'], lt: ['Tavo treneris', 'Planas prisitaiko, kai pasikeičia tavo savaitė.'] },
    { id: 'features', n: '03', en: ['Your progress', 'See what is changing, without chasing every number.'], lt: ['Tavo progresas', 'Matyk pokytį, o ne vien skaičius.'] },
  ];
  return <section className="ritmas-start" aria-labelledby="ritmas-start-title">
    <div className="ritmas-start__intro">
      <p>{lt ? 'Nuo pirmo žingsnio' : 'From the first step'}</p>
      <h2 id="ritmas-start-title">{lt ? 'Pirmiausia bėgimas. Skaičiai palauks.' : 'The run comes first. The numbers can wait.'}</h2>
    </div>
    <div className="ritmas-start__cards">
      {navigation.map(({id,n,en,lt:textLt}) => {
        const [title, body] = lt ? textLt : en;
        return <button key={n} type="button" onClick={() => scrollToId(id)}>
          <span className="ritmas-start__number">{n} <Icon name="arrow_downward" className="text-lg" /></span>
          <h3>{title}</h3>
          <p>{body}</p>
        </button>;
      })}
    </div>
  </section>;
}

function WorksWith() {
  const items = [
    { icon: 'watch', name: 'Garmin Connect' },
    { icon: 'route', name: 'Strava' },
    { icon: 'neurology', name: t('Claude AI (optional)') },
    { icon: 'translate', name: t('Lithuanian & English') },
    { icon: 'smartphone', name: t('Phone & desktop') },
  ];
  return (
    <section className="border-b border-outline-variant bg-surface py-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-5 px-5 md:flex-row md:justify-between md:px-8">
        <p className="font-label text-sm font-semibold text-on-surface-variant">{t('Works with what you already use')}</p>
        <ul className="flex flex-wrap justify-center gap-x-8 gap-y-3">
          {items.map((i) => (
            <li key={i.name} className="flex items-center gap-2 font-headline text-[15px] text-on-surface-variant">
              <Icon name={i.icon} className="text-xl text-primary" /> {i.name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function HowItWorks() {
  const lt = getLang() === 'lt';
  const steps = [
    { icon: 'sync', title: lt ? 'Visa istorija vienoje vietoje' : 'Keep your runs together', text: lt ? 'Peržiūrėk RUNN išsaugotus bėgimus. Adaptyvus treneris analizuoja jo skiltyje tavo įrašytas veiklas.' : 'See runs already saved in RUNN. The adaptive coach uses the runs you log in its own workspace.', Scene: ConnectScene },
    { icon: 'calendar_month', title: lt ? 'Matyk savo savaitę' : 'See the week ahead', text: lt ? 'Atverk kitą treniruotę, peržiūrėk savaitę ir planuok aplink savo laisvas dienas.' : 'Open the next workout, look ahead or plan around your available days.', Scene: PlanScene },
    { icon: 'monitor_heart', title: lt ? 'Papasakok, kaip jautiesi' : 'Check in with yourself', text: lt ? 'Pridėk savijautą ir turimus atsistatymo rodiklius. Ko nėra, RUNN nelaiko nuliu.' : 'Log how you feel and any available recovery data. Missing values are not treated as zero.', Scene: MetricsScene },
    { icon: 'trending_up', title: lt ? 'Pastebėk pokytį' : 'Notice the progress', text: lt ? 'Pradėk nuo savaitės ir savo tikslo. Atskirame ekrane rasi detalius rodiklius.' : 'Start with the week and your goal. Open the detailed metrics when you need them.', Scene: ProgressScene },
  ];
  const [active, setActive] = useState(0);
  const Scene = steps[active].Scene;

  return <section id="how" className="ritmas-how" aria-labelledby="ritmas-how-title">
    <div>
      <Eyebrow>{t('How it works')}</Eyebrow>
      <h2 id="ritmas-how-title">{t('From first run to race day')}</h2>
      <ol className="ritmas-how__steps">
        {steps.map((s, i) => <li key={s.icon}>
          <button type="button" aria-expanded={active === i} aria-controls={'ritmas-step-'+i} onClick={() => setActive(i)}>
            <Icon name={s.icon} />
            <span>{s.title}</span>
            <Icon name={active === i ? 'remove' : 'add'} />
          </button>
          <p id={'ritmas-step-'+i} hidden={active !== i}>{s.text}</p>
        </li>)}
      </ol>
    </div>
    <div aria-hidden="true" className="ritmas-how__visual"><div key={active}><Scene on /></div></div>
  </section>;
}

function Features() {
  return (
    <section id="features" className="bg-surface py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal className="max-w-3xl">
          <Eyebrow>{t('Features')}</Eyebrow>
          <h2 className="mt-4 font-headline text-4xl md:text-6xl font-semibold tracking-[-0.03em] text-ink">{t('A modern training plan')}</h2>
        </Reveal>

        <div className="mt-14 grid gap-5 md:grid-cols-6">
          {/* Coach — big */}
          <Reveal className="md:col-span-4">
            <div className="group relative grid h-full gap-8 overflow-hidden rounded-[32px] bg-gradient-to-br from-brand-deep to-brand p-8 md:p-10 text-white lg:grid-cols-[1fr_auto]">
              <div aria-hidden className="pointer-events-none absolute -right-20 -bottom-24 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgba(105,141,88,0.6),transparent)] transition-transform duration-700 group-hover:scale-125" />
              <div className="relative">
                <Icon name="neurology" className="text-4xl text-brand-soft" />
                <h3 className="mt-6 font-headline text-3xl md:text-4xl font-semibold">{t('A coach in your pocket')}</h3>
                <p className="mt-3 max-w-lg font-body text-white/80 text-lg leading-relaxed">
                  {getLang() === 'lt' ? 'Pamatyk savaitės pasiūlymą pagal tavo įrašytus bėgimus ir savijautą. Rekomendaciją spręsti paliekame tau.' : 'See a weekly suggestion based on the runs and check-ins you log. You decide what to do next.'}
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <span className="rounded-full bg-white/15 px-4 py-2 font-label text-sm">{t('Daily recommendation · Auto mode')}</span>
                  <span className="rounded-full bg-white/15 px-4 py-2 font-label text-sm">{t('Insights on every run')}</span>
                  <span className="rounded-full bg-white/15 px-4 py-2 font-label text-sm">{t('You approve every plan')}</span>
                </div>
              </div>
              <MiniWeek />
            </div>
          </Reveal>
          <Reveal className="md:col-span-2" delay={0.1}>
            <FeatureCard icon="flag" title={t('Goal prediction')} text={t('Your predicted finish time next to your target, and how likely you are to make it. Updated after every run.')}>
              <MiniGoal />
            </FeatureCard>
          </Reveal>
          <Reveal className="md:col-span-2">
            <FeatureCard icon="event_available" title={t('Plan adherence')} text={t('Every run is matched to the plan: completed, partly, missed or excused.')}>
              <MiniAdherence />
            </FeatureCard>
          </Reveal>
          <Reveal className="md:col-span-2" delay={0.08}>
            <FeatureCard icon="monitoring" title={t('Fitness from heart rate')} text={t('A fitness score from your heart rate and pace sets your training paces automatically.')}>
              <MiniFitness />
            </FeatureCard>
          </Reveal>
          <Reveal className="md:col-span-2" delay={0.16}>
            <FeatureCard icon="battery_3_bar" title={t('Bad day? Say so')} text={t('Mark can’t-train or low-intensity days; plans move around them.')}>
              <MiniBadDay />
            </FeatureCard>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function FeatureCard({ icon, title, text, children }: { icon: string; title: string; text: string; children: ReactNode }) {
  return (
    <div className="group flex h-full flex-col rounded-[32px] bg-brand-mist p-7 transition-all duration-500 hover:-translate-y-1 hover:shadow-[0_30px_60px_-30px_rgba(47,28,106,0.35)]">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-surface-container-lowest text-primary shadow-sm">
        <Icon name={icon} />
      </span>
      <h3 className="mt-5 font-headline text-xl font-semibold text-ink">{title}</h3>
      <p className="mt-2 font-body text-[15px] leading-relaxed text-on-surface-variant">{text}</p>
      <div className="mt-auto pt-6">
        <div className="rounded-2xl bg-surface-container-lowest p-4 shadow-[0_12px_30px_-20px_rgba(47,28,106,0.4)]">{children}</div>
      </div>
    </div>
  );
}

const miniLabel = 'font-label text-[11px] text-on-surface-variant';

/** A week of the generated plan. */
function MiniWeek() {
  const days = [
    { d: t('Mon'), k: t('Easy run'), km: 8, c: 'bg-white/25' },
    { d: t('Tue'), k: t('Rest'), km: 0, c: '' },
    { d: t('Wed'), k: t('Tempo run'), km: 10, c: 'bg-white/45' },
    { d: t('Thu'), k: t('Easy run'), km: 6, c: 'bg-white/25' },
    { d: t('Sat'), k: t('Long run'), km: 18, c: 'bg-white' },
  ];
  return (
    <div className="relative w-full self-end rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 lg:w-[250px]">
      <p className="font-label text-[11px] font-semibold uppercase tracking-[0.12em] text-brand-soft">{t('Next week')}</p>
      <ul className="mt-3 space-y-2">
        {days.map((x) => (
          <li key={x.d} className="flex items-center gap-2 font-label text-xs">
            <span className="w-7 text-white/60">{x.d}</span>
            <span className="relative h-6 flex-1 overflow-hidden rounded-md bg-white/10">
              {x.km > 0 && <span className={`absolute inset-y-0 left-0 rounded-md ${x.c}`} style={{ width: `${(x.km / 18) * 100}%` }} />}
              <span className={`relative flex h-full items-center px-2 ${x.km === 18 ? 'text-brand-deep font-semibold' : 'text-white'}`}>{x.k}</span>
            </span>
            <span className="w-10 text-right tabular-nums text-white/80">{x.km ? `${x.km} km` : '—'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Predicted vs target time, with the chance of making it as a ring. */
function MiniGoal() {
  const p = 0.72;
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 64 64" className="h-16 w-16 flex-shrink-0 -rotate-90" role="img" aria-label={t('{p} chance of reaching the goal', { p: '72 %' })}>
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-surface-container-highest)" strokeWidth="7" />
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--color-chart)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} />
        <text x="32" y="37" textAnchor="middle" transform="rotate(90 32 32)" className="fill-ink font-headline text-[15px] font-semibold">72%</text>
      </svg>
      <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-label text-xs">
        <dt className="text-on-surface-variant">{t('Predicted')}</dt>
        <dd className="text-right font-semibold tabular-nums text-ink">1:43:20</dd>
        <dt className="text-on-surface-variant">{t('Your goal')}</dt>
        <dd className="text-right font-semibold tabular-nums text-ink">1:45:00</dd>
        <dd className="col-span-2 mt-1 text-[11px] text-success">{t('72% chance to finish under your goal')}</dd>
      </dl>
    </div>
  );
}

/** Last 6 weeks: one dot per planned run. */
function MiniAdherence() {
  const weeks = ['ddddp', 'dddmd', 'dddd', 'ddpde', 'ddddd', 'dddd'];
  const color: Record<string, string> = { d: 'bg-mint', p: 'bg-[#ffc24b]', m: 'bg-[#ff6b6b]', e: 'bg-[#c6d1c5]' };
  const legend: [string, string][] = [
    ['d', t('Completed')],
    ['p', t('Partly')],
    ['m', t('Missed')],
    ['e', t('Excused')],
  ];
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="font-headline text-2xl font-semibold text-ink">86%</p>
        <p className={miniLabel}>{t('runs done as planned, 6 weeks')}</p>
      </div>
      <div className="mt-3 flex justify-between gap-1">
        {weeks.map((w, i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            {w.split('').map((s, j) => (
              <span key={j} className={`h-2.5 w-2.5 rounded-full ${color[s]}`} />
            ))}
          </div>
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1">
        {legend.map(([k, l]) => (
          <li key={k} className={`flex items-center gap-1 ${miniLabel}`}>
            <span className={`h-2 w-2 rounded-full ${color[k]}`} /> {l}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Fitness score rising over 12 weeks. */
function MiniFitness() {
  const v = [41.2, 41.6, 41.5, 42.3, 42.8, 42.6, 43.4, 43.9, 44.1, 44.0, 44.8, 45.2];
  const W = 200;
  const H = 52;
  const pts = v.map((y, i) => [(i / (v.length - 1)) * (W - 8) + 4, H - 6 - ((y - 41) / 4.5) * (H - 12)]);
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="font-headline text-2xl font-semibold text-ink">
          {num(45.2, 1)} <span className="text-sm text-success">▲ {num(4, 1)}</span>
        </p>
        <p className={miniLabel}>{t('fitness score, 12 weeks')}</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={t('Fitness score rose from 41.2 to 45.2 in 12 weeks')}>
        <path d={`${d}L${last[0]},${H}L4,${H}Z`} fill="var(--color-chart)" opacity="0.08" />
        <path d={d} fill="none" stroke="var(--color-chart)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={last[0]} cy={last[1]} r="4" fill="var(--color-chart)" stroke="var(--color-surface-container-lowest)" strokeWidth="2" />
      </svg>
      <p className={`mt-1 ${miniLabel}`}>{t('Easy pace now 5:38/km instead of 6:05/km')}</p>
    </div>
  );
}

/** Marking a low day and the plan adjusting. */
function MiniBadDay() {
  return (
    <div>
      <p className={miniLabel}>{t('Thursday')}</p>
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-xl bg-brand-mist p-1 font-label text-[11px] font-semibold">
        <span className="rounded-lg px-1 py-1.5 text-center text-on-surface-variant">{t('Normal')}</span>
        <span className="rounded-lg bg-surface-container-lowest px-1 py-1.5 text-center text-primary shadow-sm">{t('Easy')}</span>
        <span className="rounded-lg px-1 py-1.5 text-center text-on-surface-variant">{t('Can’t train')}</span>
      </div>
      <p className="mt-3 font-label text-[13px] font-semibold text-ink">
        <span className="text-on-surface-variant line-through">{t('Intervals')}</span> → {t('Easy 5 km')}
      </p>
      <p className={`mt-1 ${miniLabel}`}>{t('Intervals moved to Saturday')}</p>
    </div>
  );
}

function ForWho() {
  const runner = [t('Plan and calendar in one place'), t('Activity history and source status'), t('Low days and days off in two taps'), t('Honest goal-race prediction')];
  const trainer = [t('All your runners on one screen'), t('Sorted by who needs attention'), t('Build and edit plans in minutes'), t('See adherence, fitness and alerts')];
  return (
    <section className="bg-surface pb-24 md:pb-32">
      <div className="mx-auto grid max-w-7xl gap-5 px-5 md:grid-cols-2 md:px-8">
        <Reveal>
          <div className="h-full rounded-[32px] border border-outline-variant p-8 md:p-10">
            <span className="inline-flex items-center gap-2 rounded-full bg-secondary-container px-3 py-1 font-label text-xs font-semibold text-on-secondary-container">
              <Icon name="directions_run" className="text-sm" /> {t('For runners')}
            </span>
            <h3 className="mt-5 font-headline text-3xl font-semibold text-ink">{t('Run your plan, not your spreadsheet.')}</h3>
            <ul className="mt-6 space-y-3">
              {runner.map((x) => (
                <li key={x} className="flex items-center gap-3 font-body text-[15px] text-on-surface-variant">
                  <Icon name="check_circle" filled className="text-mint" /> {x}
                </li>
              ))}
            </ul>
            <a href={href.signup} className={`${cta.primary} mt-8`}>
              {t('Join as a runner')}
            </a>
          </div>
        </Reveal>
        <Reveal delay={0.1}>
          <div className="h-full rounded-[32px] bg-brand-night p-8 md:p-10 text-white">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-label text-xs font-semibold text-brand-soft">
              <Icon name="sports" className="text-sm" /> {t('For trainers')}
            </span>
            <h3 className="mt-5 font-headline text-3xl font-semibold">{t('Coach more runners, with less guessing.')}</h3>
            <ul className="mt-6 space-y-3">
              {trainer.map((x) => (
                <li key={x} className="flex items-center gap-3 font-body text-[15px] text-white/75">
                  <Icon name="check_circle" filled className="text-brand-soft" /> {x}
                </li>
              ))}
            </ul>
            <a href={`${href.signup}?role=trainer`} className={`${cta.light} mt-8`}>
              {t('Join as a trainer')}
            </a>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function Stat({ to, decimals = 0, prefix = '', suffix = '', label, start }: { to: number; decimals?: number; prefix?: string; suffix?: string; label: string; start: boolean }) {
  const v = useCountUp(to, start);
  return (
    <div className="text-center">
      <p className="font-headline text-5xl md:text-7xl font-semibold tracking-[-0.03em] bg-gradient-to-b from-white to-brand-soft bg-clip-text text-transparent">
        {prefix}
        {v.toLocaleString(locale(), { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
        {suffix}
      </p>
      <p className="mt-2 font-label text-sm md:text-base text-white/65">{label}</p>
    </div>
  );
}

function Numbers() {
  const [ref, shown] = useInView<HTMLDivElement>(0.4);
  return (
    <section className="relative overflow-hidden bg-brand-night py-24 md:py-32">
      <div aria-hidden className="absolute left-1/2 top-1/2 h-[500px] w-[900px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/40 blur-[140px]" />
      <div ref={ref} className="relative mx-auto grid max-w-6xl gap-12 px-5 sm:grid-cols-3 md:px-8">
        <Stat to={0} prefix={getLang() === 'lt' ? '' : '€'} suffix={getLang() === 'lt' ? ' €' : ''} label={t('for runners and trainers')} start={shown} />
        <Stat to={12} label={t('weeks planned ahead in one go')} start={shown} />
      </div>
    </section>
  );
}

function Pricing() {
  const plans = [
    {
      name: t('Runner'),
      price: t('€0'),
      note: t('forever'),
      text: t('Everything you need to train with a plan.'),
      items: [t('Activity history'), t('Plan calendar and availability'), t('Join your personal trainer'), t('Goal prediction')],
      highlight: false,
    },
    {
      name: t('Runn trainer'),
      price: t('30 days free'),
      note: t('then 8,90 € a month · cancel any time'),
      text: t('An AI running coach every day. On its own, or next to your personal trainer.'),
      items: [t('Daily recommendation from your sleep'), t('Auto mode re-schedules your day'), t('Insights on every run'), t('Calendar insights'), t('Plans from your past performance')],
      highlight: true,
    },
    {
      name: t('Trainer'),
      price: t('€0'),
      note: t('during the beta'),
      text: t('Manage your runners and their plans.'),
      items: [t('Unlimited runners'), t('Plan builder'), t('Attention alerts'), t('Progress and goals per runner')],
      highlight: false,
    },
  ];
  return (
    <section id="pricing" className="bg-brand-mist py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal className="text-center">
          <Eyebrow>{t('Pricing')}</Eyebrow>
          <h2 className="mt-4 font-headline text-4xl md:text-6xl font-semibold tracking-[-0.03em] text-ink">{t('Free to start. Fair to grow.')}</h2>
          <p className="mx-auto mt-4 max-w-xl font-body text-lg text-on-surface-variant">{t('Runn is free for runners and trainers. The Runn trainer is the only paid extra: the first 30 days are free, then 8,90 € a month, cancel any time.')}</p>
        </Reveal>
        <div className="mt-14 grid gap-5 lg:grid-cols-3 lg:items-stretch">
          {plans.map((pl, i) => (
            <Reveal key={pl.name} delay={i * 0.08}>
              <div className={`relative flex h-full flex-col rounded-[32px] p-8 transition-transform duration-500 hover:-translate-y-1 ${pl.highlight ? 'bg-brand text-white shadow-[0_30px_60px_-20px_rgba(49,92,70,0.6)] lg:scale-[1.03]' : 'bg-surface-container-lowest text-on-surface'}`}>
                {pl.highlight && (
                  <span className="absolute -top-3 left-8 rounded-full bg-secondary-container px-3 py-1 font-label text-xs font-bold text-on-secondary-container">{t('Most personal')}</span>
                )}
                <p className={`font-label text-sm font-semibold ${pl.highlight ? 'text-brand-soft' : 'text-primary'}`}>{pl.name}</p>
                <p className="mt-4 font-headline text-4xl font-semibold tracking-tight">{pl.price}</p>
                <p className={`font-label text-sm ${pl.highlight ? 'text-white/70' : 'text-on-surface-variant'}`}>{pl.note}</p>
                <p className={`mt-4 font-body text-[15px] ${pl.highlight ? 'text-white/85' : 'text-on-surface-variant'}`}>{pl.text}</p>
                <ul className="mt-6 space-y-3">
                  {pl.items.map((x) => (
                    <li key={x} className="flex items-center gap-2.5 font-body text-[15px]">
                      <Icon name="check" className={pl.highlight ? 'text-white' : 'text-primary'} /> {x}
                    </li>
                  ))}
                </ul>
                <a href={href.signup} className={`mt-auto pt-8`}>
                  <span className={`${pl.highlight ? cta.light : cta.primary} w-full`}>{pl.highlight ? t('Try 30 days free') : t('Start free')}</span>
                </a>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function Faq() {
  const qs: [string, string][] = [
    [t('Is Runn really free?'), t('Yes. Runners and trainers use Runn for free. The Runn trainer is an optional extra: the first 30 days are free for every new runner, then 8,90 € a month. It gives daily recommendations from your sleep, Auto mode, insights on every run and plans from your past performance.')],
    [t('Which watches and apps work?'), t('See Settings → Data sources for current availability. New Garmin links are paused until the official integration is available.')],
    [t('How does the goal prediction work?'), t('It estimates your fitness (VDOT) from recent runs and heart rate, adds the expected gain until race day based on how well you follow the plan, and adjusts for weekly volume and long runs. It is an estimate, and it explains its reasons.')],
    [t('Do I need a trainer?'), t('No. Choose a personal trainer (enter their invite code), the Runn trainer, or both. The Runn trainer works next to a personal trainer: your trainer writes the plan, the Runn trainer reads every run and night.')],
    [t('Is my Garmin password stored?'), t('Runn no longer asks for a Garmin password. You can disconnect an earlier Garmin link at any time.')],
  ];
  return (
    <section id="faq" className="bg-surface py-24 md:py-32">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 md:px-8 lg:grid-cols-[1fr_1.4fr]">
        <Reveal>
          <Eyebrow>{t('FAQ')}</Eyebrow>
          <h2 className="mt-4 font-headline text-4xl md:text-5xl font-semibold tracking-[-0.03em] text-ink">{t('Questions, answered.')}</h2>
        </Reveal>
        <div className="space-y-3">
          {qs.map(([q, a], i) => (
            <Reveal key={q} delay={i * 0.05}>
              <details className="group rounded-3xl bg-brand-mist p-6 open:bg-surface-container-high transition-colors">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-headline text-lg text-ink">
                  {q}
                  <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-surface-container-lowest text-primary transition-transform duration-300 group-open:rotate-45">
                    <Icon name="add" />
                  </span>
                </summary>
                <p className="mt-3 font-body text-[15px] leading-relaxed text-on-surface-variant">{a}</p>
              </details>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="bg-surface px-5 pb-24 md:px-8">
      <Reveal>
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[40px] bg-gradient-to-br from-brand-deep via-brand to-brand-bright px-8 py-16 md:px-16 md:py-24 text-center text-white">
          <div aria-hidden className="glow-pan absolute inset-0 bg-[linear-gradient(110deg,transparent_30%,rgba(255,255,255,0.12)_50%,transparent_70%)]" />
          <h2 className="relative font-headline text-4xl md:text-6xl font-semibold tracking-[-0.03em]">{t('Your next race starts with this run.')}</h2>
          <p className="relative mx-auto mt-4 max-w-xl font-body text-lg text-white/80">{getLang() === 'lt' ? 'Susikurk nemokamą paskyrą ir pradėk nuo savo tikslo bei artimiausios treniruotės.' : 'Create a free account and start with your goal and your next workout.'}</p>
          <div className="relative mt-9 flex flex-col sm:flex-row justify-center gap-3">
            <a href={href.signup} className={cta.light}>
              {t('Start free')} <Icon name="arrow_forward" className="text-lg" />
            </a>
            <a href={href.login} className={cta.ghostDark}>
              {t('Sign in')}
            </a>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-outline-variant bg-surface py-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-5 md:flex-row md:px-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-brand-bright text-white">
            <Icon name="sprint" className="text-lg" />
          </span>
          <span className="font-headline text-lg font-bold text-ink">RUNN</span>
        </div>
        <p className="font-label text-sm text-on-surface-variant text-center">{t('Predictions are estimates based on your training data.')}</p>
        <p className="font-label text-sm text-on-surface-variant">
          <a href={href.privacy} className="hover:text-ink hover:underline">
            {t('Privacy policy')}
          </a>
          <span className="mx-2">·</span>© {new Date().getFullYear()} Runn
        </p>
      </div>
    </footer>
  );
}

export function Landing() {
  return (
    <div className="ritmas-landing bg-surface-container-lowest text-on-surface selection:bg-primary selection:text-on-primary">
      <Nav />
      <main>
        <Hero />
        <StartingPoints />
        <WorksWith />
        <HowItWorks />
        <Features />
        <ForWho />
        <Numbers />
        <section className="bg-surface px-5 pb-6 pt-2 md:px-8 md:pb-10">
          <div className="mx-auto max-w-7xl">
            <PromoBanner cta={{ href: href.signup, label: t('Start free') }} />
          </div>
        </section>
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}

