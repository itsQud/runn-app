import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { t } from '../i18n/i18n';
import { ParticleOrb } from './ParticleOrb';
import { hero } from './styles';
import './pages.css';

// Small shared building blocks so every page looks the same.

// Names the icon font (public/fonts/icons.css) has no glyph for: without a path here the name itself shows as text.
const RITMAS_LEGACY_ICONS: Record<string, string> = {
  auto_awesome: 'M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2Z M20 15v6m-3-3h6',
  expand_more: 'm6 9 6 6 6-6',
  expand_less: 'm6 15 6-6 6 6',
  emoji_events: 'M7 4h10v5a5 5 0 0 1-10 0V4Zm0 2H4v1a4 4 0 0 0 3.5 4M17 6h3v1a4 4 0 0 1-3.5 4M12 14v5m-4 1h8',
  insights: 'M4 18l5-6 4 3 7-9M4 18h.01M9 12h.01M13 15h.01M20 6h.01',
  credit_card: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm-2 5h18M7 15h4',
  smartphone: 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 15h2',
  send_to_mobile: 'M7 3h7a2 2 0 0 1 2 2v4M16 15v4a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm6 9h9m-3-3 3 3-3 3',
};

export function Icon({ name, className = '', filled, style }: { name: string; className?: string; filled?: boolean; style?: CSSProperties }) {
  const path = RITMAS_LEGACY_ICONS[name];
  if (path) return <svg aria-hidden="true" focusable="false" className={`material-symbols-outlined ritmas-inline-icon ${className}`}
    viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" style={style}>
    <path d={path} />
  </svg>;
  return (
    <span aria-hidden="true" className={`material-symbols-outlined ${className}`} style={filled ? { fontVariationSettings: "'FILL' 1", ...style } : style}>
      {name}
    </span>
  );
}

/** The top of every signed-in page: a small line, the title, and at most a few actions. */
export function PageHeader({ eyebrow, title, subtitle, actions }: { eyebrow?: ReactNode; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <div className="page-eyebrow">{eyebrow}</div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <div className="page-subtitle">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** Sections of a page, one look everywhere. The open one is scrolled into view when they don't all fit. */
export function PageTabs({ label, tabs }: { label: string; tabs: { key: string; label: string; icon: string; href: string; active: boolean }[] }) {
  const active = useRef<HTMLAnchorElement>(null);
  const current = tabs.find((x) => x.active)?.key;
  useEffect(() => {
    const el = active.current;
    const nav = el?.parentElement;
    const center = () => {
      if (el && nav) nav.scrollLeft += el.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - el.clientWidth) / 2;
    };
    center();
    // The tabs change width once the web fonts are in.
    void document.fonts?.ready.then(center);
  }, [current]);
  return (
    <nav aria-label={label} className="page-tabs" data-few={tabs.length <= 4 || undefined}>
      {tabs.map((tab) => (
        <a key={tab.key} ref={tab.active ? active : undefined} href={tab.href} aria-current={tab.active ? 'page' : undefined}>
          <Icon name={tab.icon} filled={tab.active} /> {tab.label}
        </a>
      ))}
    </nav>
  );
}

export function Card({ children, className = '', as: Tag = 'section' }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'li' | 'article' }) {
  return <Tag className={`card bg-surface-container-lowest ${className}`}>{children}</Tag>;
}

/** The page's one main card, in the brand's lime: what the page is about, its key figure and the next step. */
export function MainCard({ eyebrow, badge, title, value, text, actions, children }: { eyebrow?: ReactNode; badge?: ReactNode; title?: ReactNode; value?: ReactNode; text?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <section className={hero}>
      {(eyebrow || badge) && (
        <div className="main-card-top">
          <p className="main-card-eyebrow">{eyebrow}</p>
          {badge}
        </div>
      )}
      {title && <h2 className="main-card-title">{title}</h2>}
      {value != null && <p className="main-card-value">{value}</p>}
      {text && <div className="main-card-text">{text}</div>}
      {children}
      {actions && <div className="main-card-actions">{actions}</div>}
    </section>
  );
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-4">
      <h2 className="section-title">{children}</h2>
      {action}
    </div>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="page">{children}</div>;
}

export function ErrorNote({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 text-sm font-label text-on-error-container bg-error-container rounded-xl p-3">
      <Icon name="error" className="text-base" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-semibold underline">
          {t('Try again')}
        </button>
      )}
    </div>
  );
}

/** `large` is for a whole page that is loading, the normal size for a card or a list. */
export function Loading({ label, large }: { label?: string; large?: boolean }) {
  return (
    <div className="w-full flex flex-col items-center justify-center gap-2 text-center text-sm font-label text-on-surface-variant py-4" role="status">
      <ParticleOrb size={large ? 176 : 112} />
      {label ?? t('Loading…')}
    </div>
  );
}

/** `main`: the page has nothing else to show, so this is its main card. */
export function EmptyState({ icon, title, children, main }: { icon: string; title: string; children?: ReactNode; main?: boolean }) {
  return (
    <div className={`${main ? hero : 'card card-pad bg-surface-container-lowest'} flex flex-col items-center justify-center gap-3 text-center`}>
      <Icon name={icon} className="text-4xl text-on-surface-variant" />
      <p className="section-title">{title}</p>
      {children && <div className="text-sm font-body text-on-surface-variant max-w-md mx-auto space-y-3">{children}</div>}
    </div>
  );
}

export function DemoBadge() {
  return (
    <span className="px-1.5 py-0.5 rounded bg-surface-container-high text-on-surface-variant text-xs font-label font-semibold uppercase tracking-wide">
      {t('Demo')}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-label text-on-surface-variant">{label}</dt>
      <dd className="font-headline text-xl text-on-surface truncate">{value}</dd>
      {hint && <dd className="text-xs font-label text-on-surface-variant mt-0.5">{hint}</dd>}
    </div>
  );
}

/** Accessible modal dialog: Escape and backdrop close it, focus moves inside. */
export function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  size = 'md',
  variant = 'center',
  locked = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'md' | 'lg';
  /** 'drawer' slides in from the right edge at full height instead of sitting in the middle. */
  variant?: 'center' | 'drawer';
  /** Work is running whose result would be lost: no way to close, and the browser asks before leaving the page. */
  locked?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drawer = variant === 'drawer';
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !locked && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector<HTMLElement>('[data-autofocus], input, select, textarea, button')?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose, locked]);
  useEffect(() => {
    if (!locked) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [locked]);

  return (
    <div
      className={
        drawer
          ? 'fixed inset-0 m-0 z-[120] flex justify-end bg-inverse-surface/40 backdrop-blur-[2px]'
          : 'fixed inset-0 m-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-inverse-surface/40 backdrop-blur-sm'
      }
      onMouseDown={locked ? undefined : onClose}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onMouseDown={(e) => e.stopPropagation()}
        className={
          drawer
            ? `h-full w-full ${size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-lg'} bg-surface-container-lowest shadow-2xl flex flex-col animate-[drawer-in_0.35s_cubic-bezier(0.2,0.7,0.2,1)]`
            : `w-full ${size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-lg'} bg-surface-container-lowest rounded-t-3xl sm:rounded-2xl shadow-2xl max-h-[92vh] flex flex-col`
        }
      >
        <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4">
          <div className="min-w-0">
            <h2 id="modal-title" className="font-headline text-xl text-on-surface">
              {title}
            </h2>
            {subtitle && <p className="text-sm font-label text-on-surface-variant mt-1">{subtitle}</p>}
          </div>
          {!locked && (
            <button type="button" aria-label={t('Close')} onClick={onClose} className="-m-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface">
              <Icon name="close" />
            </button>
          )}
        </div>
        <div className={`px-6 pb-6 overflow-y-auto space-y-4 ${drawer ? 'flex-1' : ''}`}>{children}</div>
        {footer && <div className={`px-6 py-4 bg-surface-container-low ${drawer ? '' : 'rounded-b-2xl'} flex flex-wrap items-center justify-end gap-2`}>{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-label font-semibold text-on-surface">
        {label} {hint && <span className="font-normal text-on-surface-variant">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
