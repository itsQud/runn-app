import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { href, type Route } from '../../router';
import { DemoBadge, Icon } from '../ui';
import { t } from '../../i18n/i18n';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';

interface NavItem {
  label: string;
  icon: string;
  href: string;
  active: boolean;
}

function navItems(role: 'runner' | 'trainer', route: Route): NavItem[] {
  if (role === 'trainer') {
    return [
      { label: t('Roster'), icon: 'groups', href: href.home, active: route.name === 'home' || route.name === 'runner' },
      { label: t('Settings'), icon: 'settings', href: href.profile, active: route.name === 'profile' },
    ];
  }
  return [
    { label: t('Today'), icon: 'today', href: href.home, active: route.name === 'home' },
    { label: t('Calendar'), icon: 'calendar_month', href: href.calendar, active: route.name === 'calendar' },
    { label: t('Activities'), icon: 'directions_run', href: href.activities, active: route.name === 'activities' },
    { label: t('Progress'), icon: 'monitoring', href: href.progress, active: route.name === 'progress' },
    { label: t('Settings'), icon: 'settings', href: href.profile, active: route.name === 'profile' || route.name === 'coach' || route.name === 'data-sources' },
  ];
}

function Logo() {
  return (
    <a href={href.home} className="flex items-center gap-2.5 group" aria-label={t('Runn home')}>
      <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-primary-container text-on-primary flex items-center justify-center shadow-sm">
        <Icon name="sprint" className="text-xl" />
      </span>
      <span className="font-headline text-xl font-bold tracking-tight text-on-surface">Runn</span>
    </a>
  );
}

function UserMenu() {
  const { logout, updateMe } = useAuth();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const initials = me.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2 rounded-full pl-1 pr-2 py-1 hover:bg-surface-container-low transition-colors"
      >
        <span className="w-8 h-8 rounded-full bg-primary-fixed text-on-primary-fixed-variant flex items-center justify-center text-xs font-label font-bold">
          {initials}
        </span>
        <span className="hidden sm:block text-sm font-label text-on-surface max-w-40 truncate">{me.name}</span>
        <Icon name="expand_more" className="text-base text-on-surface-variant" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-60 bg-surface-container-lowest rounded-xl shadow-xl border border-outline-variant/20 py-2 z-50">
          <div className="px-4 py-2 border-b border-outline-variant/20 mb-1">
            <p className="text-sm font-label font-semibold text-on-surface truncate">{me.name}</p>
            <p className="text-xs font-label text-on-surface-variant truncate">{me.email}</p>
          </div>
          <div className="sm:hidden flex items-center justify-between gap-3 px-4 py-2 border-b border-outline-variant/20 mb-1">
            <span className="text-sm font-label text-on-surface">{t('Language')}</span>
            <LanguageSwitch onChange={(language) => void updateMe({ language }).catch(() => undefined)} />
          </div>
          <a role="menuitem" href={href.profile} onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-2 text-sm font-label text-on-surface hover:bg-surface-container-low">
            <Icon name="person" className="text-lg" /> {t('Profile & settings')}
          </a>
          <button
            role="menuitem"
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center gap-3 px-4 py-2 text-sm font-label text-on-surface hover:bg-surface-container-low"
          >
            <Icon name="logout" className="text-lg" /> {t('Sign out')}
          </button>
        </div>
      )}
    </div>
  );
}

export function AppShell({ route, children }: { route: Route; children: ReactNode }) {
  const me = useMe();
  const { updateMe } = useAuth();
  const items = navItems(me.role, route);
  if (me.isAdmin) items.push({ label: t('Admin (menu)'), icon: 'admin_panel_settings', href: href.admin, active: route.name === 'admin' });

  return (
    <div className="min-h-screen bg-surface selection:bg-primary-container selection:text-on-primary-container">
      {/* Desktop side menu */}
      <nav aria-label={t('Main')} className="hidden md:flex flex-col fixed left-0 top-0 h-full w-60 bg-surface border-r border-outline-variant/15 z-40 py-6">
        <div className="px-6 mb-10">
          <Logo />
        </div>
        <ul className="flex-1 space-y-1 px-3">
          {items.map((item) => (
            <li key={item.label}>
              <a
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                className={`flex items-center gap-3.5 px-4 py-2.5 rounded-xl font-label text-sm transition-colors ${
                  item.active ? 'bg-primary-fixed/60 text-primary font-semibold' : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
                }`}
              >
                <Icon name={item.icon} filled={item.active} />
                {item.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="px-6 text-[11px] font-label text-on-surface-variant leading-relaxed">
          {me.role === 'trainer' ? t('Trainer workspace') : t('Runner workspace')}
        </div>
      </nav>

      <div className="md:ml-60 min-h-screen flex flex-col pb-20 md:pb-0">
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-surface/85 backdrop-blur-md border-b border-outline-variant/10">
          <div className="flex items-center justify-between gap-3 px-4 sm:px-6 md:px-10 h-16">
            <div className="flex items-center gap-3 min-w-0">
              <div className="md:hidden">
                <Logo />
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-xs font-semibold whitespace-nowrap ${
                  me.role === 'runner' ? 'bg-primary-fixed text-on-primary-fixed-variant' : 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
                }`}
              >
                <Icon name={me.role === 'runner' ? 'directions_run' : 'sports'} className="text-sm" />
                <span className="sm:hidden">{me.role === 'runner' ? t('Runner') : t('Trainer')}</span>
                <span className="hidden sm:inline">{me.role === 'runner' ? t('Runner session') : t('Trainer session')}</span>
              </span>
              {me.isDemo && <DemoBadge />}
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden sm:block">
                <LanguageSwitch onChange={(language) => void updateMe({ language }).catch(() => undefined)} />
              </span>
              <UserMenu />
            </div>
          </div>
        </header>

        <main className="flex-1 flex flex-col">{children}</main>
      </div>

      {/* Mobile tab bar */}
      <nav aria-label={t('Main')} className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-surface-container-lowest/95 backdrop-blur border-t border-outline-variant/20 pb-[env(safe-area-inset-bottom)]">
        <ul className="flex">
          {items.map((item) => (
            <li key={item.label} className="flex-1">
              <a
                href={item.href}
                aria-current={item.active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-label ${item.active ? 'text-primary font-semibold' : 'text-on-surface-variant'}`}
              >
                <span className={`px-4 py-0.5 rounded-full ${item.active ? 'bg-primary-fixed' : ''}`}>
                  <Icon name={item.icon} filled={item.active} className="text-[22px]" />
                </span>
                {item.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
