// "Runn trainer: first 30 days free" promo, drawn in code (brand gradient, a runner and a 30-day
// ring), so the text stays exact and translatable. Used on the landing page and for new runners.
import { t } from '../i18n/i18n';
import { Icon } from './ui';

export function PromoBanner({ cta, compact }: { cta?: { href: string; label: string }; compact?: boolean }) {
  return (
    <section
      aria-label={t('Runn trainer: first 30 days free')}
      className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2f1c6a] via-[#5b34d6] to-[#8c6bff] text-white ${compact ? 'p-5' : 'p-6 md:p-10'}`}
    >
      {/* Decoration: soft glows and a running track curve */}
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-[radial-gradient(closest-side,rgba(255,255,255,0.28),transparent)]" />
      <span aria-hidden className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-[radial-gradient(closest-side,rgba(0,196,140,0.35),transparent)]" />
      <svg aria-hidden className="pointer-events-none absolute bottom-0 right-0 h-full w-2/3 opacity-25" viewBox="0 0 400 200" preserveAspectRatio="none">
        <path d="M0 190 C 120 190, 160 40, 260 60 S 380 160, 400 120" fill="none" stroke="white" strokeWidth="10" strokeLinecap="round" strokeDasharray="2 22" />
      </svg>

      <div className={`relative flex items-center gap-5 ${compact ? '' : 'md:gap-10'}`}>
        {/* 30-day ring with a runner */}
        <span className={`relative flex shrink-0 items-center justify-center rounded-[9999px] bg-white/10 ring-4 ring-white/30 ${compact ? 'h-16 w-16' : 'h-20 w-20 md:h-32 md:w-32'}`}>
          {/* The icon font fixes its own size, so it is set inline. */}
          <span aria-hidden className="material-symbols-outlined" style={{ fontSize: compact ? 34 : 'clamp(40px, 6vw, 64px)' }}>
            sprint
          </span>
          <span className="absolute -bottom-1 -right-1 rounded-[9999px] bg-[#00c48c] px-2 py-0.5 font-headline text-xs md:text-sm font-bold text-[#0b2e22] shadow">30 d.</span>
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-label text-xs font-bold uppercase tracking-[0.16em] text-white/80">{t('Runn trainer')}</p>
          <p className={`font-headline font-semibold leading-tight ${compact ? 'text-xl' : 'text-2xl md:text-5xl'}`}>{t('First 30 days free')}</p>
          <p className={`mt-1 font-body text-white/85 ${compact ? 'text-sm' : 'text-sm md:text-lg'}`}>{t('For every new runner. No card needed, then {price} a month if you stay.', { price: '8,90 €' })}</p>
        </div>
        {cta && (
          <a href={cta.href} className="hidden sm:inline-flex shrink-0 items-center gap-2 rounded-[9999px] bg-white px-5 py-3 font-label text-sm font-semibold text-[#2f1c6a] shadow-lg hover:bg-[#ebe4ff]">
            {cta.label} <Icon name="arrow_forward" className="text-base" />
          </a>
        )}
      </div>
      {cta && (
        <a href={cta.href} className="relative mt-4 flex sm:hidden items-center justify-center gap-2 rounded-[9999px] bg-white px-5 py-3 font-label text-sm font-semibold text-[#2f1c6a]">
          {cta.label} <Icon name="arrow_forward" className="text-base" />
        </a>
      )}
    </section>
  );
}
