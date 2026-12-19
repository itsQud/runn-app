import { useEffect, useState, type ReactNode } from 'react';
import { useBrandTheme } from '../../theme';
import { PromoBanner } from '../../components/PromoBanner';
import { getLang, locale, num, t } from '../../i18n/i18n';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';
import { href } from '../../router';
import { Icon } from '../../components/ui';
import { Device } from './Device';
import { ConnectScene, MetricsScene, PlanScene, ProgressScene } from './Scenes';
import { useCountUp, useInView, useScrollVar } from './motion';

// ---------- small building blocks ----------

const cta = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded-full bg-brand px-7 py-3.5 font-label text-[15px] font-semibold text-white shadow-[0_10px_30px_-10px_rgba(103,61,230,0.8)] transition-all hover:bg-brand-bright hover:-translate-y-0.5',
  light:
    'inline-flex items-center justify-center gap-2 rounded-full bg-white px-7 py-3.5 font-label text-[15px] font-semibold text-brand-deep transition-all hover:-translate-y-0.5 hover:shadow-lg',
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
    <p className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-label font-semibold uppercase tracking-[0.14em] ${dark ? 'bg-white/10 text-brand-soft' : 'bg-brand-soft text-brand'}`}>
      {children}
    </p>
  );
}

const scrollToId = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/** Splits a headline into words that blur in one after another. */
function WordsIn({ text, start = 0, wordClassName = '' }: { text: string; start?: number; wordClassName?: string }) {
  // Styles go on each word: gradient text (background-clip) does not reach into inline-block children.
  return (
    <>
      {text.split(' ').map((w, i) => (
        <span key={i} className={`word-in ${wordClassName}`} style={{ ['--delay' as string]: `${start + i * 0.07}s` }}>
          {w}&nbsp;
        </span>
      ))}
    </>
  );
}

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
    <header className={`fixed inset-x-0 top-0 z-50 transition-all duration-500 ${solid ? 'bg-white/80 backdrop-blur-xl shadow-[0_1px_0_rgba(29,30,32,0.06)]' : 'bg-transparent'}`}>
      <nav className="mx-auto flex h-16 md:h-20 max-w-7xl items-center justify-between gap-4 px-5 md:px-8" aria-label={t('Main')}>
        <a href={href.home} className="flex items-center gap-2.5" aria-label={t('Runn home')}>
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-bright text-white">
            <Icon name="sprint" className="text-xl" />
          </span>
          <span className={`font-headline text-xl font-bold tracking-tight transition-colors ${solid ? 'text-ink' : 'text-white'}`}>Runn</span>
        </a>
        <ul className="hidden lg:flex items-center gap-8">
          {links.map(([id, label]) => (
            <li key={id}>
              <button type="button" onClick={() => scrollToId(id)} className={`font-label text-sm font-medium transition-colors ${solid ? 'text-[#4b4760] hover:text-brand' : 'text-white/80 hover:text-white'}`}>
                {label}
              </button>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitch className={solid ? '' : 'bg-white/15 [&_button]:text-white/80 [&_button[aria-pressed=true]]:text-ink'} />
          <a href={href.login} className={`hidden sm:inline font-label text-sm font-semibold transition-colors ${solid ? 'text-ink hover:text-brand' : 'text-white hover:text-brand-soft'}`}>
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
  // --p: 0 → 1 while the hero scrolls through the viewport. Motion starts once it begins to leave.
  const ref = useScrollVar<HTMLElement>('through');
  const out = 'max(0, (var(--p, 0) - 0.5) * 2)';
  return (
    <section ref={ref} className="relative overflow-hidden bg-brand-night pt-28 md:pt-36 pb-20 md:pb-28">
      {/* glows: radial gradients instead of blur filters, so scrolling stays cheap */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(40%_50%_at_10%_10%,rgba(103,61,230,0.55),transparent),radial-gradient(35%_45%_at_90%_30%,rgba(140,107,255,0.4),transparent)]" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:28px_28px]" />

      <div className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 md:px-8 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="min-w-0 will-change-transform" style={{ opacity: `calc(1 - ${out} * 0.9)`, transform: `translateY(calc(${out} * -40px))` }}>
          <div className="word-in" style={{ ['--delay' as string]: '0s' }}>
            <Eyebrow dark>
              <Icon name="auto_awesome" className="text-sm" /> {t('New: the Runn trainer reads your sleep every morning')}
            </Eyebrow>
          </div>
          <h1 className="mt-6 font-headline text-[40px] leading-[1.04] sm:text-6xl lg:text-[60px] xl:text-[68px] font-semibold tracking-[-0.03em] text-white [overflow-wrap:anywhere]">
            <WordsIn text={t('Train with a plan.')} start={0.1} />
            <br />
            <WordsIn text={t('Know if it’s working.')} start={0.45} wordClassName="bg-gradient-to-r from-brand-soft to-[#b9a6ff] bg-clip-text text-transparent pb-[0.08em]" />
          </h1>
          <p className="word-in mt-6 max-w-lg font-body text-lg md:text-xl text-white/75 leading-relaxed" style={{ ['--delay' as string]: '0.9s' }}>
            {t('Runn turns your Garmin and Strava runs into a plan that adapts to you, and tells you honestly whether you’ll hit your goal time.')}
          </p>
          <div className="word-in mt-9" style={{ ['--delay' as string]: '1.05s' }}>
            <a href={href.signup} className={cta.primary}>
              {t('Start free')} <Icon name="arrow_forward" className="text-lg" />
            </a>
          </div>
        </div>

        {/* Two real app screens in phones, with gentle parallax as the hero scrolls away */}
        <div className="relative mx-auto h-[520px] sm:h-[600px] w-full max-w-[340px] sm:max-w-[420px]">
          <div className="absolute right-0 top-10 will-change-transform" style={{ transform: `translateY(calc(${out} * -30px)) rotate(calc(7deg - ${out} * 3deg))` }}>
            <div className="word-in" style={{ ['--delay' as string]: '0.55s' }}>
              <Device screen="goal" alt={t('Goal race prediction in Runn')} className="w-[190px] sm:w-[230px] opacity-90" />
            </div>
          </div>
          <div className="absolute left-0 top-0 will-change-transform" style={{ transform: `translateY(calc(${out} * -90px)) rotate(calc(-4deg + ${out} * 4deg))` }}>
            <div className="word-in" style={{ ['--delay' as string]: '0.35s' }}>
              <Device screen="today" eager alt={t('Today screen in Runn')} className="w-[230px] sm:w-[270px]" />
            </div>
          </div>
          <div className="absolute -left-3 sm:-left-10 bottom-16 will-change-transform" style={{ transform: `translateY(calc(${out} * -150px))` }}>
            <div className="word-in" style={{ ['--delay' as string]: '0.9s' }}>
              <div className="float-y rounded-2xl bg-white/95 px-4 py-3 shadow-2xl">
                <p className="text-[11px] font-label text-[#6b6880]">{t('Plan adherence')}</p>
                <p className="font-headline text-2xl text-ink">
                  81% <span className="text-sm text-mint">▲ 6%</span>
                </p>
              </div>
            </div>
          </div>
          <div className="absolute -right-2 sm:-right-8 bottom-4 will-change-transform" style={{ transform: `translateY(calc(${out} * -60px))` }}>
            <div className="word-in" style={{ ['--delay' as string]: '1.1s' }}>
              <div className="float-y [animation-delay:1.5s] rounded-2xl bg-brand px-4 py-3 text-white shadow-2xl shadow-brand/40">
                <p className="flex items-center gap-1.5 text-[11px] font-label text-white/80">
                  <Icon name="neurology" className="text-sm" /> {t('Runn trainer')}
                </p>
                <p className="font-headline text-[15px]">{t('Next 4 weeks are ready')}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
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
    <section className="border-b border-[#ece9f5] bg-white py-8">
      <div className="mx-auto flex max-w-7xl flex-col items-center gap-5 px-5 md:flex-row md:justify-between md:px-8">
        <p className="font-label text-sm font-semibold text-[#6b6880]">{t('Works with what you already use')}</p>
        <ul className="flex flex-wrap justify-center gap-x-8 gap-y-3">
          {items.map((i) => (
            <li key={i.name} className="flex items-center gap-2 font-headline text-[15px] text-[#4b4760]">
              <Icon name={i.icon} className="text-xl text-brand" /> {i.name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Apple-style statement: words light up as you scroll (CSS-only per frame, no re-render). */
function Statement() {
  const ref = useScrollVar<HTMLElement>('through');
  const words = t('A plan that adapts to your life — not the other way round. Miss a day, feel tired, travel: Runn adjusts and keeps you honest about your goal.').split(' ');
  const n = words.length;
  return (
    <section ref={ref} className="bg-white py-28 md:py-40">
      <p className="mx-auto max-w-5xl px-5 md:px-8 font-headline text-3xl leading-[1.25] sm:text-5xl md:text-[56px] md:leading-[1.15] font-semibold tracking-[-0.02em] text-ink">
        {words.map((w, i) => (
          <span key={i} style={{ opacity: `clamp(0.16, calc((var(--p, 1) - 0.2) / 0.42 * ${n} - ${i} + 0.6), 1)` }}>
            {w}{' '}
          </span>
        ))}
      </p>
    </section>
  );
}

/**
 * Pinned scroll story with real app screens. Scrolling only updates a CSS variable;
 * React re-renders when the active step changes (four times in total), not every frame.
 */
function HowItWorks() {
  const steps = [
    { icon: 'sync', title: t('Connect Garmin or Strava'), text: t('A couple of steps and you’re done. Every run is imported automatically and matched to your plan.'), Scene: ConnectScene },
    { icon: 'calendar_month', title: t('Get a plan from Runn or your own trainer'), text: t('Runn writes the weeks ahead in seconds, anonymously. Or a personal trainer builds an individual plan just for you.'), Scene: PlanScene },
    { icon: 'monitor_heart', title: t('Everything from your watch counts'), text: t('Heart rate, resting pulse, HRV and recovery are taken into account for your next plan. Slept badly? Runn and your trainer will see it.'), Scene: MetricsScene },
    { icon: 'trending_up', title: t('Run more, and faster'), text: t('Within a few months the results show: longer weeks, faster times and a new personal best.'), Scene: ProgressScene },
  ];
  const n = steps.length;
  const [active, setActive] = useState(0);
  const ref = useScrollVar<HTMLElement>('pinned', (p) => {
    const next = Math.min(n - 1, Math.floor(p * n));
    setActive((cur) => (cur === next ? cur : next));
  });

  return (
    <section
      id="how"
      ref={ref}
      className="relative bg-brand-mist bg-[radial-gradient(45%_40%_at_85%_35%,rgba(103,61,230,0.14),transparent)]"
      style={{ height: `${n * 85 + 40}vh` }}
    >
      <div className="sticky top-0 flex h-screen items-center overflow-hidden pt-16 md:pt-20 short:md:pt-16">
        <div className="relative mx-auto grid w-full max-w-7xl items-center gap-2 sm:gap-4 lg:gap-16 px-5 md:px-8 lg:grid-cols-2">
          <div className="order-2 lg:order-1">
            <div className="hidden sm:block tiny:hidden"><Eyebrow>{t('How it works')}</Eyebrow></div>
            <h2 className="mt-4 hidden sm:block short:hidden font-headline text-4xl md:text-5xl font-semibold tracking-[-0.02em] text-ink">{t('From first run to race day')}</h2>
            <ol className="mt-0 sm:mt-4 md:mt-10 short:md:mt-5 tiny:mt-0 space-y-1 md:space-y-2 short:md:space-y-1">
              {steps.map((s, i) => {
                const on = i === active;
                return (
                  <li key={s.title} className={`rounded-2xl px-3 py-2 md:p-5 short:md:px-5 short:md:py-3 transition-[background-color,box-shadow,opacity] duration-500 ${on ? 'bg-white shadow-[0_20px_40px_-24px_rgba(47,28,106,0.45)]' : 'opacity-45'}`}>
                    <div className="flex items-center gap-3">
                      <span className={`flex h-9 w-9 md:h-10 md:w-10 flex-shrink-0 items-center justify-center rounded-xl transition-colors duration-500 ${on ? 'bg-brand text-white' : 'bg-white text-brand'}`}>
                        <Icon name={s.icon} />
                      </span>
                      <p className="font-headline text-base md:text-xl text-ink">{s.title}</p>
                    </div>
                    <p className={`pl-12 md:pl-[52px] mt-1.5 font-body text-sm md:text-[15px] leading-relaxed text-[#4b4760] ${on ? '' : 'hidden'}`}>{s.text}</p>
                    <div className="ml-12 md:ml-[52px] mt-2 md:mt-3 h-1 rounded-full bg-brand-soft/70 overflow-hidden">
                      <div className="h-full rounded-full bg-brand" style={{ width: `clamp(0%, calc((var(--p, 0) * ${n} - ${i}) * 100%), 100%)` }} />
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="order-1 lg:order-2 relative h-[230px] max-lg:short:h-[200px] max-lg:tiny:h-[175px] lg:h-[540px] short:lg:h-[432px] tiny:lg:h-[350px]">
            {/* Scenes are drawn at 460×540 and scaled to fit; only the active one is visible. */}
            {steps.map(({ Scene, title }, i) => (
              <div
                key={title}
                aria-hidden={i !== active}
                className="absolute left-1/2 top-0 origin-top -translate-x-1/2 scale-[0.42] max-lg:short:scale-[0.37] max-lg:tiny:scale-[0.32] lg:scale-100 short:lg:scale-[0.8] tiny:lg:scale-[0.65] transition-opacity duration-500"
                style={{ opacity: i === active ? 1 : 0, pointerEvents: i === active ? 'auto' : 'none' }}
              >
                <Scene on={i === active} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Features() {
  return (
    <section id="features" className="bg-white py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal className="max-w-3xl">
          <Eyebrow>{t('Features')}</Eyebrow>
          <h2 className="mt-4 font-headline text-4xl md:text-6xl font-semibold tracking-[-0.03em] text-ink">{t('A modern training plan')}</h2>
        </Reveal>

        <div className="mt-14 grid gap-5 md:grid-cols-6">
          {/* Coach — big */}
          <Reveal className="md:col-span-4">
            <div className="group relative grid h-full gap-8 overflow-hidden rounded-[32px] bg-gradient-to-br from-brand-deep to-brand p-8 md:p-10 text-white lg:grid-cols-[1fr_auto]">
              <div aria-hidden className="pointer-events-none absolute -right-20 -bottom-24 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgba(140,107,255,0.6),transparent)] transition-transform duration-700 group-hover:scale-125" />
              <div className="relative">
                <Icon name="neurology" className="text-4xl text-brand-soft" />
                <h3 className="mt-6 font-headline text-3xl md:text-4xl font-semibold">{t('A coach in your pocket')}</h3>
                <p className="mt-3 max-w-lg font-body text-white/80 text-lg leading-relaxed">
                  {t('The Runn trainer reads every run and every night of sleep, recommends your day, and writes your plan from your past performance. With a personal trainer, it works next to them as an extra.')}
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
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-brand shadow-sm">
        <Icon name={icon} />
      </span>
      <h3 className="mt-5 font-headline text-xl font-semibold text-ink">{title}</h3>
      <p className="mt-2 font-body text-[15px] leading-relaxed text-[#4b4760]">{text}</p>
      <div className="mt-auto pt-6">
        <div className="rounded-2xl bg-white p-4 shadow-[0_12px_30px_-20px_rgba(47,28,106,0.4)]">{children}</div>
      </div>
    </div>
  );
}

const miniLabel = 'font-label text-[11px] text-[#6b6880]';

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
        <circle cx="32" cy="32" r={r} fill="none" stroke="#ebe4ff" strokeWidth="7" />
        <circle cx="32" cy="32" r={r} fill="none" stroke="#673de6" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${c * p} ${c}`} />
        <text x="32" y="37" textAnchor="middle" transform="rotate(90 32 32)" className="fill-ink font-headline text-[15px] font-semibold">72%</text>
      </svg>
      <dl className="grid flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-label text-xs">
        <dt className="text-[#6b6880]">{t('Predicted')}</dt>
        <dd className="text-right font-semibold tabular-nums text-ink">1:43:20</dd>
        <dt className="text-[#6b6880]">{t('Your goal')}</dt>
        <dd className="text-right font-semibold tabular-nums text-ink">1:45:00</dd>
        <dd className="col-span-2 mt-1 text-[11px] text-[#007a57]">{t('72% chance to finish under your goal')}</dd>
      </dl>
    </div>
  );
}

/** Last 6 weeks: one dot per planned run. */
function MiniAdherence() {
  const weeks = ['ddddp', 'dddmd', 'dddd', 'ddpde', 'ddddd', 'dddd'];
  const color: Record<string, string> = { d: 'bg-mint', p: 'bg-[#ffc24b]', m: 'bg-[#ff6b6b]', e: 'bg-[#c9c3dc]' };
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
          {num(45.2, 1)} <span className="text-sm text-[#007a57]">▲ {num(4, 1)}</span>
        </p>
        <p className={miniLabel}>{t('fitness score, 12 weeks')}</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={t('Fitness score rose from 41.2 to 45.2 in 12 weeks')}>
        <path d={`${d}L${last[0]},${H}L4,${H}Z`} fill="#673de6" opacity="0.08" />
        <path d={d} fill="none" stroke="#673de6" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={last[0]} cy={last[1]} r="4" fill="#673de6" stroke="#fff" strokeWidth="2" />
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
        <span className="rounded-lg px-1 py-1.5 text-center text-[#6b6880]">{t('Normal')}</span>
        <span className="rounded-lg bg-white px-1 py-1.5 text-center text-brand shadow-sm">{t('Easy')}</span>
        <span className="rounded-lg px-1 py-1.5 text-center text-[#6b6880]">{t('Can’t train')}</span>
      </div>
      <p className="mt-3 font-label text-[13px] font-semibold text-ink">
        <span className="text-[#9b97ad] line-through">{t('Intervals')}</span> → {t('Easy 5 km')}
      </p>
      <p className={`mt-1 ${miniLabel}`}>{t('Intervals moved to Saturday')}</p>
    </div>
  );
}

function ForWho() {
  const runner = [t('Plan and calendar in one place'), t('Runs imported from Garmin & Strava'), t('Low days and days off in two taps'), t('Honest goal-race prediction')];
  const trainer = [t('All your runners on one screen'), t('Sorted by who needs attention'), t('Build and edit plans in minutes'), t('See adherence, fitness and alerts')];
  return (
    <section className="bg-white pb-24 md:pb-32">
      <div className="mx-auto grid max-w-7xl gap-5 px-5 md:grid-cols-2 md:px-8">
        <Reveal>
          <div className="h-full rounded-[32px] border border-[#ece9f5] p-8 md:p-10">
            <span className="inline-flex items-center gap-2 rounded-full bg-brand-soft px-3 py-1 font-label text-xs font-semibold text-brand">
              <Icon name="directions_run" className="text-sm" /> {t('For runners')}
            </span>
            <h3 className="mt-5 font-headline text-3xl font-semibold text-ink">{t('Run your plan, not your spreadsheet.')}</h3>
            <ul className="mt-6 space-y-3">
              {runner.map((x) => (
                <li key={x} className="flex items-center gap-3 font-body text-[15px] text-[#4b4760]">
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
          <div className="h-full rounded-[32px] bg-ink p-8 md:p-10 text-white">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 font-label text-xs font-semibold text-brand-soft">
              <Icon name="sports" className="text-sm" /> {t('For trainers')}
            </span>
            <h3 className="mt-5 font-headline text-3xl font-semibold">{t('Coach more runners, with less guessing.')}</h3>
            <ul className="mt-6 space-y-3">
              {trainer.map((x) => (
                <li key={x} className="flex items-center gap-3 font-body text-[15px] text-white/75">
                  <Icon name="check_circle" filled className="text-brand-bright" /> {x}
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
        <Stat to={2} label={t('minutes to connect Garmin')} start={shown} />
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
      items: [t('Garmin & Strava sync'), t('Plan calendar and availability'), t('Join your personal trainer'), t('Goal prediction')],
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
          <p className="mx-auto mt-4 max-w-xl font-body text-lg text-[#4b4760]">{t('Runn is free for runners and trainers. The Runn trainer is the only paid extra: the first 30 days are free, then 8,90 € a month, cancel any time.')}</p>
        </Reveal>
        <div className="mt-14 grid gap-5 lg:grid-cols-3 lg:items-stretch">
          {plans.map((pl, i) => (
            <Reveal key={pl.name} delay={i * 0.08}>
              <div className={`relative flex h-full flex-col rounded-[32px] p-8 transition-transform duration-500 hover:-translate-y-1 ${pl.highlight ? 'bg-brand text-white shadow-[0_30px_60px_-20px_rgba(103,61,230,0.6)] lg:scale-[1.03]' : 'bg-white text-ink'}`}>
                {pl.highlight && (
                  <span className="absolute -top-3 left-8 rounded-full bg-mint px-3 py-1 font-label text-xs font-bold text-white">{t('Most personal')}</span>
                )}
                <p className={`font-label text-sm font-semibold ${pl.highlight ? 'text-brand-soft' : 'text-brand'}`}>{pl.name}</p>
                <p className="mt-4 font-headline text-4xl font-semibold tracking-tight">{pl.price}</p>
                <p className={`font-label text-sm ${pl.highlight ? 'text-white/70' : 'text-[#6b6880]'}`}>{pl.note}</p>
                <p className={`mt-4 font-body text-[15px] ${pl.highlight ? 'text-white/85' : 'text-[#4b4760]'}`}>{pl.text}</p>
                <ul className="mt-6 space-y-3">
                  {pl.items.map((x) => (
                    <li key={x} className="flex items-center gap-2.5 font-body text-[15px]">
                      <Icon name="check" className={pl.highlight ? 'text-white' : 'text-brand'} /> {x}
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
    [t('Which watches and apps work?'), t('Anything that syncs to Garmin Connect or Strava. Connect one or both; duplicate runs are merged automatically.')],
    [t('How does the goal prediction work?'), t('It estimates your fitness (VDOT) from recent runs and heart rate, adds the expected gain until race day based on how well you follow the plan, and adjusts for weekly volume and long runs. It is an estimate, and it explains its reasons.')],
    [t('Do I need a trainer?'), t('No. Choose a personal trainer (enter their invite code), the Runn trainer, or both. The Runn trainer works next to a personal trainer: your trainer writes the plan, the Runn trainer reads every run and night.')],
    [t('Is my Garmin password stored?'), t('No. It is sent to Garmin once to sign in; Runn keeps only a sign-in token, which you can remove at any time by disconnecting.')],
  ];
  return (
    <section id="faq" className="bg-white py-24 md:py-32">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 md:px-8 lg:grid-cols-[1fr_1.4fr]">
        <Reveal>
          <Eyebrow>{t('FAQ')}</Eyebrow>
          <h2 className="mt-4 font-headline text-4xl md:text-5xl font-semibold tracking-[-0.03em] text-ink">{t('Questions, answered.')}</h2>
        </Reveal>
        <div className="space-y-3">
          {qs.map(([q, a], i) => (
            <Reveal key={q} delay={i * 0.05}>
              <details className="group rounded-3xl bg-brand-mist p-6 open:bg-brand-soft transition-colors">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-headline text-lg text-ink">
                  {q}
                  <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white text-brand transition-transform duration-300 group-open:rotate-45">
                    <Icon name="add" />
                  </span>
                </summary>
                <p className="mt-3 font-body text-[15px] leading-relaxed text-[#4b4760]">{a}</p>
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
    <section className="bg-white px-5 pb-24 md:px-8">
      <Reveal>
        <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[40px] bg-gradient-to-br from-brand-deep via-brand to-brand-bright px-8 py-16 md:px-16 md:py-24 text-center text-white">
          <div aria-hidden className="glow-pan absolute inset-0 bg-[linear-gradient(110deg,transparent_30%,rgba(255,255,255,0.12)_50%,transparent_70%)]" />
          <h2 className="relative font-headline text-4xl md:text-6xl font-semibold tracking-[-0.03em]">{t('Your next race starts with this run.')}</h2>
          <p className="relative mx-auto mt-4 max-w-xl font-body text-lg text-white/80">{t('Create a free account, connect your watch and get your first plan in minutes.')}</p>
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
    <footer className="border-t border-[#ece9f5] bg-white py-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-5 md:flex-row md:px-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-brand to-brand-bright text-white">
            <Icon name="sprint" className="text-lg" />
          </span>
          <span className="font-headline text-lg font-bold text-ink">Runn</span>
        </div>
        <p className="font-label text-sm text-[#6b6880] text-center">{t('Predictions are estimates based on your training data.')}</p>
        <p className="font-label text-sm text-[#6b6880]">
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
  useBrandTheme();
  return (
    <div className="bg-white text-ink selection:bg-brand-soft selection:text-brand-deep">
      <Nav />
      <main>
        <Hero />
        <WorksWith />
        <Statement />
        <HowItWorks />
        <Features />
        <ForWho />
        <Numbers />
        <section className="bg-white px-5 pb-6 pt-2 md:px-8 md:pb-10">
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

