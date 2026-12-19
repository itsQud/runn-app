// A realistic phone frame drawn in CSS, showing real screenshots of the Runn app.
// Screenshots live in public/landing/screens/{lt|en}-{name}.jpg (750×1624, captured from the demo account).
import type { CSSProperties, ReactNode } from 'react';
import { getLang } from '../../i18n/i18n';

export type ScreenName = 'today' | 'activities' | 'calendar' | 'availability' | 'goal';
const screenSrc = (name: ScreenName) => `/landing/screens/${getLang()}-${name}.jpg`;

function StatusBar() {
  return (
    <div className="absolute inset-x-0 top-0 z-10 flex h-[7.5%] items-end justify-between bg-surface-container-lowest px-[9%] pb-[1.6%] font-label text-[clamp(5px,4.2cqw,13px)] font-semibold text-ink">
      <span>9:41</span>
      <span className="flex items-center gap-[4%]" aria-hidden>
        {/* signal */}
        <svg viewBox="0 0 18 12" className="h-[1em]">
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={i * 4.5} y={9 - i * 3} width="3" height={3 + i * 3} rx="0.8" fill="currentColor" />
          ))}
        </svg>
        {/* wifi */}
        <svg viewBox="0 0 16 12" className="h-[1em]">
          <path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0L8 11.5Zm-4.2-4.3L2.3 5.7a8 8 0 0 1 11.4 0l-1.5 1.5a5.9 5.9 0 0 0-8.4 0ZM.4 3.8-.9 2.4a12.6 12.6 0 0 1 17.8 0l-1.3 1.4a10.6 10.6 0 0 0-15.2 0Z" fill="currentColor" />
        </svg>
        {/* battery */}
        <svg viewBox="0 0 27 12" className="h-[1em]">
          <rect x="0.5" y="0.5" width="23" height="11" rx="3.2" fill="none" stroke="currentColor" opacity="0.4" />
          <rect x="2.2" y="2.2" width="17" height="7.6" rx="1.8" fill="currentColor" />
          <path d="M25 4v4a2 2 0 0 0 0-4Z" fill="currentColor" opacity="0.45" />
        </svg>
      </span>
    </div>
  );
}

/**
 * Size the phone with a width class (the frame scales with it).
 * screen: one screen, or several stacked ones that cross-fade to `active`.
 * eager: load immediately (hero); otherwise lazy.
 */
export function Device({
  screen = [],
  children,
  active = 0,
  eager = false,
  className = '',
  style,
  alt,
}: {
  screen?: ScreenName | ScreenName[];
  /** Custom screen content instead of screenshots (drawn below the status bar). */
  children?: ReactNode;
  active?: number;
  eager?: boolean;
  className?: string;
  style?: CSSProperties;
  alt?: string | string[];
}) {
  const screens = Array.isArray(screen) ? screen : [screen];
  const alts = Array.isArray(alt) ? alt : [alt ?? ''];
  return (
    <div className={`relative ${className}`} style={style}>
      {/* contact shadow */}
      <div aria-hidden className="absolute -bottom-[4%] left-[8%] right-[8%] h-[6%] rounded-[50%] bg-[#170d3a]/35 blur-xl" />
      {/* side buttons */}
      <span aria-hidden className="absolute left-[-1.1%] top-[17%] h-[4.5%] w-[1.6%] rounded-l-md bg-gradient-to-r from-[#5b5b62] to-[#a9a9b0]" />
      <span aria-hidden className="absolute left-[-1.1%] top-[24%] h-[8%] w-[1.6%] rounded-l-md bg-gradient-to-r from-[#5b5b62] to-[#a9a9b0]" />
      <span aria-hidden className="absolute left-[-1.1%] top-[34%] h-[8%] w-[1.6%] rounded-l-md bg-gradient-to-r from-[#5b5b62] to-[#a9a9b0]" />
      <span aria-hidden className="absolute right-[-1.1%] top-[27%] h-[12%] w-[1.6%] rounded-r-md bg-gradient-to-l from-[#5b5b62] to-[#a9a9b0]" />

      {/* titanium frame */}
      <div
        className="relative rounded-[17%/8%] p-[1.3%] shadow-[0_50px_100px_-30px_rgba(23,13,58,0.65),0_30px_60px_-30px_rgba(0,0,0,0.5)]"
        style={{ background: 'linear-gradient(145deg,#e4e4ea 0%,#9a9aa2 22%,#3a3a40 48%,#8d8d95 70%,#d6d6dc 100%)' }}
      >
        {/* bezel */}
        <div className="rounded-[16%/7.6%] bg-[#0b0b0d] p-[3.6%]">
          {/* screen */}
          <div className="relative aspect-[750/1624] overflow-hidden rounded-[12.5%/5.8%] bg-surface-container-lowest [container-type:inline-size]">
            <StatusBar />
            {children && <div className="absolute inset-x-0 bottom-0 top-[7.5%] overflow-hidden">{children}</div>}
            {screens.map((s, i) => (
              <img
                key={s}
                src={screenSrc(s)}
                alt={i === active ? alts[i] ?? alts[0] : ''}
                aria-hidden={i !== active}
                width={750}
                height={1624}
                loading={eager ? 'eager' : 'lazy'}
                decoding="async"
                {...(eager && i === 0 ? { fetchPriority: 'high' as const } : {})}
                className="absolute inset-x-0 top-[7.5%] w-full select-none transition-[opacity,transform] duration-700 ease-[cubic-bezier(0.2,0.7,0.2,1)] will-change-[opacity,transform]"
                style={{ opacity: i === active ? 1 : 0, transform: i === active ? 'none' : `translateY(${i < active ? -3 : 3}%) scale(0.985)` }}
                draggable={false}
              />
            ))}
            {/* dynamic island */}
            <div aria-hidden className="absolute left-1/2 top-[1.6%] z-20 h-[3.6%] w-[31%] -translate-x-1/2 rounded-full bg-black" />
            {/* glass reflection */}
            <div aria-hidden className="pointer-events-none absolute inset-0 z-30 bg-[linear-gradient(115deg,rgba(255,255,255,0.28)_0%,rgba(255,255,255,0.06)_28%,transparent_42%)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
