// Shared class names and chart colours (kept apart from components for fast refresh).

export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-primary text-on-primary rounded-full font-label text-sm font-semibold hover:bg-primary-container transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed',
  secondary:
    'inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-surface-container-high hover:bg-surface-variant text-on-surface rounded-full font-label text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
  ghost:
    'inline-flex items-center justify-center gap-1.5 px-3 py-2 text-primary rounded-full font-label text-sm font-semibold hover:bg-primary-fixed/50 transition-colors disabled:opacity-50',
  danger:
    'inline-flex items-center justify-center gap-2 px-5 py-2.5 text-error rounded-full font-label text-sm font-semibold hover:bg-error-container transition-colors disabled:opacity-50',
};

export const inputClass =
  'w-full rounded-lg bg-surface-container-low border border-outline-variant/50 px-3 py-2.5 font-body text-base sm:text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary/40';

// Validated two-series pair on the light surface (dataviz checks): actual vs planned.
// CSS variables, so charts follow the colour theme.
export const SERIES = { actual: 'var(--color-chart)', planned: 'var(--color-chart-planned)' };

/** Add to a btn.* class: smaller on a phone, the usual size from md up. */
export const btnCompact = 'max-md:px-3 max-md:py-1.5 max-md:text-xs max-md:gap-1.5';

/**
 * The main card at the top of each section (Today, Calendar, Activities, Goal): stands out with a
 * violet top bar, a soft violet wash and a deeper shadow. Add to a <Card>'s className.
 */
export const hero =
  'relative overflow-hidden !rounded-3xl !border-primary/25 bg-gradient-to-br from-primary-fixed/70 via-surface-container-lowest to-surface-container-lowest shadow-[0_22px_44px_-28px_rgba(91,52,214,0.75)] before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:h-1.5 before:bg-gradient-to-r before:from-primary before:to-primary-container';
