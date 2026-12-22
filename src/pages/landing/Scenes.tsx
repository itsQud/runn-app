// Animated illustrations for the "How it works" steps. Each scene animates in when its step is active
// (opacity/transform only, so scrolling stays smooth). Real app screenshots are used where it helps.
import type { CSSProperties, ReactNode } from 'react';
import { t } from '../../i18n/i18n';
import { Icon } from '../../components/ui';
import { Device } from './Device';

/** Element that pops in (with a delay) when its scene becomes active. */
function Pop({ on, delay = 0, from = 'translateY(18px) scale(0.94)', className = '', style, children }: { on: boolean; delay?: number; from?: string; className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div
      className={`transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)] will-change-transform ${className}`}
      style={{ ...style, opacity: on ? 1 : 0, transform: on ? 'none' : from, transitionDelay: on ? `${delay}ms` : '0ms' }}
    >
      {children}
    </div>
  );
}

const card = 'rounded-2xl bg-surface-container-lowest shadow-[0_24px_48px_-24px_rgba(47,28,106,0.45)] ring-1 ring-black/5';

// ---------- 1. Connect Garmin or Oura ----------

function ServiceRow({ name, tile, on, delay }: { name: string; tile: string; on: boolean; delay: number }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-surface-container-lowest p-2.5 shadow-sm">
      <span className={`flex h-8 w-8 items-center justify-center rounded-lg text-[9px] font-bold text-white ${tile}`}>{name.slice(0, 1)}</span>
      <span className="flex-1 text-[12px] font-semibold text-ink">{name}</span>
      <span
        className="rounded-full px-2 py-0.5 text-[9px] font-semibold transition-all duration-500"
        style={{ background: on ? 'var(--color-success-container)' : 'var(--color-surface-container-high)', color: on ? 'var(--color-on-success-container)' : 'var(--color-on-surface-variant)', transitionDelay: on ? `${delay}ms` : '0ms' }}
      >
        {on ? `✓ ${t('Connected')}` : t('Connect')}
      </span>
    </div>
  );
}

export function ConnectScene({ on }: { on: boolean }) {
  return (
    <div className="relative mx-auto h-[540px] w-[440px]">
      <div className="absolute left-1/2 top-6 -translate-x-1/2"><Device className="w-[236px]">
        <div className="h-full bg-surface-container-low px-3 pt-4">
          <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-on-surface-variant">{t('Settings')}</p>
          <p className="font-headline text-[17px] text-ink">{t('Data sources')}</p>
          <div className="mt-3 space-y-2">
            <ServiceRow name="Garmin Connect" tile="bg-[#111]" on={on} delay={900} />
            <ServiceRow name="Oura Ring" tile="bg-[#8a7a5c]" on={on} delay={1300} />
          </div>
          <div className="mt-4 rounded-xl bg-surface-container-lowest p-3 shadow-sm">
            <p className="text-[10px] font-semibold text-ink">{t('Activities imported')}</p>
            {[0, 1, 2].map((i) => (
              <Pop key={i} on={on} delay={1500 + i * 150} from="translateX(-12px)">
                <div className="mt-2 flex items-center gap-2">
                  <span className="h-6 w-6 rounded-md bg-secondary-container" />
                  <span className="h-2 flex-1 rounded-full bg-surface-container-high" />
                  <span className="text-[9px] font-semibold text-success">✓</span>
                </div>
              </Pop>
            ))}
          </div>
        </div>
      </Device></div>
      {/* Garmin and Oura pop out of the phone */}
      <Pop on={on} delay={200} from="translate(110px, -40px) scale(0.4)" className="absolute -left-6 top-[330px]">
        <div className={`${card} flex items-center gap-3 px-4 py-3`}>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#111] text-white">
            <Icon name="watch" />
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">Garmin Connect</p>
            <p className="text-xs text-success">✓ {t('Connected in 3 steps')}</p>
          </div>
        </div>
      </Pop>
      <Pop on={on} delay={450} from="translate(-110px, -80px) scale(0.4)" className="absolute -right-6 top-[405px]">
        <div className={`${card} flex items-center gap-3 px-4 py-3`}>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#8a7a5c] text-white">
            <Icon name="radio_button_unchecked" />
          </span>
          <div>
            <p className="text-sm font-semibold text-ink">Oura Ring</p>
            <p className="text-xs text-success">✓ {t('Connected in 2 steps')}</p>
          </div>
        </div>
      </Pop>
      {/* The few steps */}
      <Pop on={on} delay={700} className="absolute bottom-2 left-1/2 -translate-x-1/2">
        <div className={`${card} flex items-center gap-2 px-3 py-2 text-[11px] font-semibold`}>
          {[t('Sign in'), t('Allow access'), t('Done')].map((label, i) => (
            <span key={label} className="flex items-center gap-1.5">
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] text-white ${i === 2 ? 'bg-mint' : 'bg-brand'}`}>{i === 2 ? '✓' : i + 1}</span>
              <span className="whitespace-nowrap text-ink">{label}</span>
              {i < 2 && <Icon name="chevron_right" className="text-sm text-outline" />}
            </span>
          ))}
        </div>
      </Pop>
    </div>
  );
}

// ---------- 2. A plan from Runn or your own trainer ----------

export function PlanScene({ on }: { on: boolean }) {
  const rows = [
    { d: t('Mon'), k: t('Easy run'), km: '8 km', c: 'bg-secondary-container text-on-secondary-container' },
    { d: t('Wed'), k: t('Tempo run'), km: '10 km', c: 'bg-info-container text-on-info-container' },
    { d: t('Sat'), k: t('Long run'), km: '18 km', c: 'bg-brand text-white' },
  ];
  return (
    <div className="relative mx-auto h-[540px] w-[460px]">
      <div className="absolute left-1/2 top-10 -translate-x-1/2"><Device screen="calendar" alt={t('Plan calendar in Runn')} className="w-[210px]" /></div>
      {/* Fast and anonymous: the Runn program */}
      <Pop on={on} delay={150} from="translateX(-40px) scale(0.95)" className="absolute left-0 top-4 w-[230px]">
        <div className={`${card} p-4`}>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand to-brand-bright text-white">
              <Icon name="auto_awesome" className="text-lg" />
            </span>
            <div>
              <p className="text-sm font-semibold text-ink">{t('Runn plan')}</p>
              <p className="text-[11px] text-on-surface-variant">{t('≈ 10 seconds · anonymous')}</p>
            </div>
          </div>
          <div className="mt-3 space-y-1.5">
            {rows.map((r, i) => (
              <Pop key={r.d} on={on} delay={450 + i * 180} from="translateX(-10px)">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="w-6 font-semibold text-on-surface-variant">{r.d}</span>
                  <span className={`flex-1 rounded-md px-2 py-1 font-semibold ${r.c}`}>{r.k}</span>
                  <span className="text-on-surface-variant">{r.km}</span>
                </div>
              </Pop>
            ))}
          </div>
        </div>
      </Pop>
      {/* Personal: a human trainer */}
      <Pop on={on} delay={650} from="translateX(40px) scale(0.95)" className="absolute bottom-8 right-0 w-[240px]">
        <div className={`${card} p-4`}>
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#ffd8b8] text-sm font-bold text-[#7a3d00]">LK</span>
            <div>
              <p className="text-sm font-semibold text-ink">{t('Your trainer')}</p>
              <p className="text-[11px] text-on-surface-variant">{t('Personal · made by a person')}</p>
            </div>
          </div>
          <p className="mt-3 rounded-2xl rounded-tl-sm bg-brand-mist px-3 py-2 text-[12px] leading-snug text-ink">
            {t('I moved your long run to Saturday, so you can rest after the work trip. Keep Friday easy!')}
          </p>
        </div>
      </Pop>
      <Pop on={on} delay={950} className="absolute left-4 bottom-24">
        <span className="rounded-full bg-brand-night px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg">{t('You choose: quick or personal')}</span>
      </Pop>
    </div>
  );
}

// ---------- 3. Everything from your watch counts ----------

export function MetricsScene({ on }: { on: boolean }) {
  const chips = [
    { icon: 'bedtime', label: t('Sleep'), value: t('5 h 10 min'), warn: true, pos: 'left-0 top-10', from: 'translate(80px, 40px) scale(0.6)' },
    { icon: 'favorite', label: t('Resting heart rate'), value: '58 → 64', warn: true, pos: 'right-0 top-6', from: 'translate(-80px, 40px) scale(0.6)' },
    { icon: 'monitor_heart', label: 'HRV', value: '38 ms ↓', warn: true, pos: 'left-2 top-48', from: 'translate(80px, 0) scale(0.6)' },
    { icon: 'battery_3_bar', label: 'Body Battery', value: '31', warn: false, pos: 'right-2 top-44', from: 'translate(-80px, 0) scale(0.6)' },
  ];
  return (
    <div className="relative mx-auto h-[540px] w-[460px]">
      <div className="absolute left-1/2 top-4 -translate-x-1/2"><Device screen="today" alt={t('Today screen in Runn')} className="w-[210px]" /></div>
      {chips.map((c, i) => (
        <Pop key={c.label} on={on} delay={150 + i * 170} from={c.from} className={`absolute ${c.pos}`}>
          <div className={`${card} flex items-center gap-2.5 px-3 py-2.5`}>
            <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${c.warn ? 'bg-warning-container text-on-warning-container' : 'bg-secondary-container text-on-secondary-container'}`}>
              <Icon name={c.icon} className="text-lg" />
            </span>
            <div>
              <p className="text-[10px] text-on-surface-variant">{c.label}</p>
              <p className="text-sm font-semibold text-ink tabular-nums">{c.value}</p>
            </div>
          </div>
        </Pop>
      ))}
      <Pop on={on} delay={950} className="absolute bottom-4 left-1/2 w-[330px] -translate-x-1/2">
        <div className={`${card} p-4`}>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-warning">
            <Icon name="bedtime" className="text-sm" /> {t('You slept badly, so today is easier')}
          </p>
          <p className="mt-1 text-[15px] font-semibold text-ink">
            <span className="text-on-surface-variant line-through">{t('Intervals')}</span> → {t('5 km recovery run')}
          </p>
          <div className="mt-3 flex items-center gap-2 text-[11px] text-on-surface-variant">
            <span className="flex -space-x-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-brand to-brand-bright text-white ring-2 ring-surface-container-lowest">
                <Icon name="sprint" className="text-xs" />
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#ffd8b8] text-[9px] font-bold text-[#7a3d00] ring-2 ring-surface-container-lowest">LK</span>
            </span>
            {t('Runn and your trainer both see it')}
          </div>
        </div>
      </Pop>
    </div>
  );
}

// ---------- 4. Faster and further within a few months ----------

export function ProgressScene({ on }: { on: boolean }) {
  // Illustrative 16-week progression: weekly distance and 10 km time.
  const km = [14, 16, 18, 15, 20, 22, 25, 21, 26, 28, 31, 26, 32, 34, 36, 30];
  const tenK = [62.5, 62, 61.5, 61.4, 60.6, 60, 59.2, 59, 58.2, 57.6, 56.8, 56.6, 55.9, 55.2, 54.6, 54.2];
  const maxKm = 40;
  const W = 380;
  const H = 120;
  const barW = W / km.length - 6;
  const ys = tenK.map((v) => 10 + ((v - 54) / (63 - 54)) * 70);
  const line = ys.map((y, i) => `${i ? 'L' : 'M'}${(i + 0.5) * (W / km.length)},${y}`).join('');
  return (
    <div className="relative mx-auto flex h-[540px] w-[460px] flex-col justify-center gap-4">
      <Pop on={on} delay={100}>
        <div className={`${card} p-5`}>
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold text-ink">{t('Weekly distance')}</p>
            <p className="text-[11px] text-on-surface-variant">{t('16 weeks')}</p>
          </div>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={t('Weekly distance grows from 14 to 36 km over 16 weeks')}>
            {km.map((v, i) => (
              <rect
                key={i}
                x={i * (W / km.length) + 3}
                width={barW}
                rx={3}
                y={on ? H - (v / maxKm) * H : H}
                height={on ? (v / maxKm) * H : 0}
                fill={(i + 1) % 4 === 0 ? 'var(--color-chart-planned)' : 'var(--color-chart)'}
                style={{ transition: `y 0.8s cubic-bezier(0.2,0.8,0.2,1) ${200 + i * 45}ms, height 0.8s cubic-bezier(0.2,0.8,0.2,1) ${200 + i * 45}ms` }}
              />
            ))}
          </svg>
          <p className="mt-2 text-[11px] text-on-surface-variant">{t('Lighter every fourth week, so the body can adapt.')}</p>
        </div>
      </Pop>
      <Pop on={on} delay={350}>
        <div className={`${card} p-5`}>
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold text-ink">{t('10 km time')}</p>
            <p className="text-[11px] text-on-surface-variant">{t('lower is faster')}</p>
          </div>
          <svg viewBox={`0 0 ${W} 90`} className="mt-3 w-full" role="img" aria-label={t('10 km time improves from 62:30 to 54:10')}>
            <path d={line} fill="none" stroke="var(--color-chart)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={on ? 0 : 1} style={{ transition: 'stroke-dashoffset 1.6s cubic-bezier(0.2,0.8,0.2,1) 0.5s' }} />
            <circle cx={(km.length - 0.5) * (W / km.length)} cy={ys[ys.length - 1]} r={5} fill="var(--color-chart)" stroke="var(--color-surface-container-lowest)" strokeWidth={2} style={{ opacity: on ? 1 : 0, transition: 'opacity 0.3s 2s' }} />
          </svg>
        </div>
      </Pop>
      <div className="grid grid-cols-3 gap-3">
        {[
          { v: '+157 %', l: t('weekly distance') },
          { v: '−8:20', l: t('on 10 km') },
          { v: '54:10', l: t('new 10 km best') },
        ].map((s, i) => (
          <Pop key={s.l} on={on} delay={900 + i * 150}>
            <div className={`${card} p-3 text-center`}>
              <p className="font-headline text-xl font-semibold text-primary">{s.v}</p>
              <p className="text-[11px] text-on-surface-variant">{s.l}</p>
            </div>
          </Pop>
        ))}
      </div>
      <p className="text-center text-[10px] text-on-surface-variant">{t('Illustration: results depend on your training.')}</p>
    </div>
  );
}
