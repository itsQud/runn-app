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
