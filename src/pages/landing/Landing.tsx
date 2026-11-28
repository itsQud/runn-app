import { useEffect, useState, type ReactNode } from 'react';
import { getLang, locale, t } from '../../i18n/i18n';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';
import { href } from '../../router';
import { Icon } from '../../components/ui';
import { Device, type ScreenName } from './Device';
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
              <Icon name="auto_awesome" className="text-sm" /> {t('New: the free Simple Runn program')}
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
          <div className="word-in mt-9 flex flex-col sm:flex-row gap-3" style={{ ['--delay' as string]: '1.05s' }}>
            <a href={href.signup} className={cta.primary}>
              {t('Start free')} <Icon name="arrow_forward" className="text-lg" />
            </a>
            <button type="button" onClick={() => scrollToId('how')} className={cta.ghostDark}>
              <Icon name="play_circle" className="text-lg" /> {t('See how it works')}
            </button>
          </div>
          <ul className="word-in mt-8 flex flex-wrap gap-x-6 gap-y-2 font-label text-sm text-white/70" style={{ ['--delay' as string]: '1.2s' }}>
            {[t('Free for runners'), t('Garmin & Strava'), t('Lithuanian & English')].map((x) => (
              <li key={x} className="flex items-center gap-1.5">
                <Icon name="check_circle" filled className="text-base text-mint" /> {x}
              </li>
            ))}
          </ul>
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
                  <Icon name="neurology" className="text-sm" /> {t('Runn coach')}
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
  const steps: { icon: string; title: string; text: string; screen: ScreenName }[] = [
    { icon: 'sync', title: t('Connect Garmin or Strava'), text: t('Sign in once. Every run is imported automatically and matched to your plan — on plan, partly, or off plan.'), screen: 'activities' },
    { icon: 'calendar_month', title: t('Follow your plan'), text: t('Your trainer, the free Simple Runn program or the AI coach writes the weeks ahead. See them in a calendar next to what you actually ran.'), screen: 'calendar' },
    { icon: 'battery_3_bar', title: t('Tell it how you feel'), text: t('Mark days you can’t train or want to keep easy. The plan bends around your life instead of breaking.'), screen: 'availability' },
    { icon: 'flag', title: t('Know if you’ll make it'), text: t('Runn predicts your race time from fitness, heart rate, volume and how well you follow the plan — and explains why.'), screen: 'goal' },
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
      <div className="sticky top-0 flex h-screen items-center overflow-hidden pt-16 md:pt-20">
        <div className="relative mx-auto grid w-full max-w-7xl items-center gap-4 lg:gap-16 px-5 md:px-8 lg:grid-cols-2">
          <div className="order-2 lg:order-1">
            <Eyebrow>{t('How it works')}</Eyebrow>
            <h2 className="mt-4 hidden sm:block font-headline text-4xl md:text-5xl font-semibold tracking-[-0.02em] text-ink">{t('From first run to race day')}</h2>
            <ol className="mt-4 md:mt-10 space-y-1 md:space-y-2">
              {steps.map((s, i) => {
                const on = i === active;
                return (
                  <li key={s.title} className={`rounded-2xl p-3 md:p-5 transition-[background-color,box-shadow,opacity] duration-500 ${on ? 'bg-white shadow-[0_20px_40px_-24px_rgba(47,28,106,0.45)]' : 'opacity-45'}`}>
                    <div className="flex items-center gap-3">
                      <span className={`flex h-9 w-9 md:h-10 md:w-10 flex-shrink-0 items-center justify-center rounded-xl transition-colors duration-500 ${on ? 'bg-brand text-white' : 'bg-white text-brand'}`}>
                        <Icon name={s.icon} />
                      </span>
                      <p className="font-headline text-base md:text-xl text-ink">{s.title}</p>
                    </div>
                    <p className={`pl-12 md:pl-[52px] mt-1.5 font-body text-sm md:text-[15px] leading-relaxed text-[#4b4760] ${on ? '' : 'hidden'}`}>{s.text}</p>
                    <div className="ml-12 md:ml-[52px] mt-3 h-1 rounded-full bg-brand-soft/70 overflow-hidden">
                      <div className="h-full rounded-full bg-brand" style={{ width: `clamp(0%, calc((var(--p, 0) * ${n} - ${i}) * 100%), 100%)` }} />
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="order-1 lg:order-2 flex justify-center">
            <Device
              screen={steps.map((s) => s.screen)}
              active={active}
              alt={steps.map((s) => s.title)}
              className="w-[118px] sm:w-[250px] lg:w-[300px]"
            />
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
          <h2 className="mt-4 font-headline text-4xl md:text-6xl font-semibold tracking-[-0.03em] text-ink">{t('Everything a training plan should have been.')}</h2>
        </Reveal>

        <div className="mt-14 grid gap-5 md:grid-cols-6">
          {/* Coach — big */}
          <Reveal className="md:col-span-4">
            <div className="group relative h-full overflow-hidden rounded-[32px] bg-gradient-to-br from-brand-deep to-brand p-8 md:p-10 text-white">
              <div aria-hidden className="absolute -right-20 -bottom-24 h-72 w-72 rounded-full bg-brand-bright/50 blur-3xl transition-transform duration-700 group-hover:scale-125" />
              <Icon name="neurology" className="text-4xl text-brand-soft" />
              <h3 className="mt-6 font-headline text-3xl md:text-4xl font-semibold">{t('A coach in your pocket')}</h3>
              <p className="mt-3 max-w-lg font-body text-white/80 text-lg leading-relaxed">
                {t('No trainer? The free Simple Runn program builds your next weeks from your recent running. Want it more personal? Switch on the optional AI coach.')}
              </p>
              <div className="relative mt-8 flex flex-wrap gap-3">
                <span className="rounded-full bg-white/15 px-4 py-2 font-label text-sm">{t('Simple Runn program · free')}</span>
                <span className="rounded-full bg-white/15 px-4 py-2 font-label text-sm">{t('AI coach · optional')}</span>
                <span className="rounded-full bg-white/15 px-4 py-2 font-label text-sm">{t('You approve every plan')}</span>
              </div>
            </div>
          </Reveal>
          <Reveal className="md:col-span-2" delay={0.1}>
            <FeatureCard icon="flag" title={t('Goal prediction')} text={t('Predicted finish time and the chance of hitting your target, updated with every run.')} big="72%" bigLabel={t('chance of 1:45')} />
          </Reveal>
          <Reveal className="md:col-span-2">
            <FeatureCard icon="event_available" title={t('Plan adherence')} text={t('Every run is matched to the plan: completed, partly, missed or excused.')} big="86%" bigLabel={t('last 6 weeks')} />
          </Reveal>
          <Reveal className="md:col-span-2" delay={0.08}>
            <FeatureCard icon="monitoring" title={t('Fitness from heart rate')} text={t('A fitness score from your heart rate and pace sets your training paces automatically.')} big="45,2" bigLabel={t('fitness score')} />
          </Reveal>
          <Reveal className="md:col-span-2" delay={0.16}>
            <FeatureCard icon="battery_3_bar" title={t('Bad day? Say so')} text={t('Mark can’t-train or low-intensity days; plans move around them.')} big="2" bigLabel={t('taps')} />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function FeatureCard({ icon, title, text, big, bigLabel }: { icon: string; title: string; text: string; big: string; bigLabel: string }) {
  return (
    <div className="group flex h-full flex-col rounded-[32px] bg-brand-mist p-7 transition-all duration-500 hover:-translate-y-1 hover:bg-brand-soft">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-brand shadow-sm">
        <Icon name={icon} />
      </span>
      <h3 className="mt-5 font-headline text-xl font-semibold text-ink">{title}</h3>
      <p className="mt-2 font-body text-[15px] leading-relaxed text-[#4b4760]">{text}</p>
      <p className="mt-auto pt-6 font-headline text-4xl font-semibold text-brand">
        {big} <span className="font-label text-sm font-medium text-[#6b6880]">{bigLabel}</span>
      </p>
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
      items: [t('Garmin & Strava sync'), t('Plan calendar and availability'), t('Simple Runn program'), t('Goal prediction')],
      highlight: false,
    },
    {
      name: t('Runner + AI coach'),
      price: t('~$0.10–0.30'),
      note: t('per AI plan'),
      text: t('Paid directly to Anthropic with your own key. Only when you ask for a plan.'),
      items: [t('Everything in Runner'), t('Plans that read your notes'), t('Re-plan any time'), t('Cost shown on each plan')],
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
          <p className="mx-auto mt-4 max-w-xl font-body text-lg text-[#4b4760]">{t('No subscriptions, no card needed. The AI coach is the only thing that costs money, and you see the price every time.')}</p>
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
                  <span className={`${pl.highlight ? cta.light : cta.primary} w-full`}>{t('Start free')}</span>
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
    [t('Is Runn really free?'), t('Yes. Runners and trainers use Runn for free. The optional AI coach uses your own Anthropic account and costs roughly $0.10–0.30 per plan; the Simple Runn program is always free.')],
    [t('Which watches and apps work?'), t('Anything that syncs to Garmin Connect or Strava. Connect one or both; duplicate runs are merged automatically.')],
    [t('How does the goal prediction work?'), t('It estimates your fitness (VDOT) from recent runs and heart rate, adds the expected gain until race day based on how well you follow the plan, and adjusts for weekly volume and long runs. It is an estimate, and it explains its reasons.')],
    [t('Do I need a trainer?'), t('No. You can coach yourself, use the free Simple Runn program, or switch on the AI coach. If you have a trainer, enter their invite code and they manage your plan.')],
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
        <p className="font-label text-sm text-[#6b6880]">© {new Date().getFullYear()} Runn</p>
      </div>
    </footer>
  );
}

export function Landing() {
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
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}

