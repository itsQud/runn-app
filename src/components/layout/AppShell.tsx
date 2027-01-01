import { RitmasIcon } from './RitmasIcon';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth, useMe } from '../../auth/AuthContext';
import { href, type Route } from '../../router';
import { isNativeRecordingPlatform } from '../../lib/nativeRecording';
import { DemoBadge } from '../ui';
import { getLang, t } from '../../i18n/i18n';
import { LanguageSwitch } from '../../i18n/LanguageSwitch';
import './ritmas-shell.css';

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
      { label: t('Plans'), icon: 'list_alt', href: href.plans, active: route.name === 'plans' || route.name === 'plan-edit' },
      { label: t('Settings'), icon: 'settings', href: href.profile, active: route.name === 'profile' },
    ];
  }
  return [
    { label: t('Today'), icon: 'today', href: href.home, active: route.name === 'home' },
    { label: getLang()==='lt'?'Treniruočių planas':'Training plan', icon: 'calendar_month', href: href.calendar, active: route.name === 'calendar' },
    // GPS recording needs the phone app; browsers stop it when the screen locks.
    ...(isNativeRecordingPlatform() ? [{ label: getLang()==='lt'?'Įrašyti':'Record', icon: 'record', href: href.record, active: route.name === 'record' }] : []),
    { label: t('Activities'), icon: 'directions_run', href: href.activities, active: route.name === 'activities' },
    { label: t('Goal'), icon: 'flag', href: href.goal, active: route.name === 'goal' },
    { label: t('Progress'), icon: 'monitoring', href: href.progress, active: route.name === 'progress' },
    { label: getLang()==='lt'?'Atsigavimas':'Recovery', icon: 'bedtime', href: href.recovery, active: route.name === 'recovery' },
    { label: getLang()==='lt'?'Prognozės':'Predictions', icon: 'timer', href: href.forecast, active: route.name === 'forecast' },
    { label: getLang()==='lt'?'Varžybos':'Races', icon: 'emoji_events', href: href.races, active: route.name === 'races' },
    { label: t('Settings'), icon: 'settings', href: href.profile, active: route.name === 'profile' || route.name === 'coach' || route.name === 'level' || route.name === 'data-sources' || route.name === 'plans' || route.name === 'plan-edit' },
  ];
}

function Logo() {
  return (
    <a href={href.home} className="ritmas-shell-logo" aria-label={t('Runn home')}>
      <span className="ritmas-shell-mark"><RitmasIcon name="sprint" className="text-xl" /></span>
      <span>RUNN<span className="ritmas-shell-period">.</span></span>
    </a>
  );
}

function UserMenu({ adminActive }: { adminActive: boolean }) {
  const { logout, updateMe } = useAuth();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const initials = me.name.trim().split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="relative" ref={ref} onBlur={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
    }}>
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={t('Profile & settings')}
        aria-expanded={open}
        aria-controls={open ? 'ritmas-account-panel' : undefined}
        className="ritmas-shell-account"
      >
        <span className="ritmas-shell-avatar" aria-hidden>{initials}</span>
        <span className="hidden sm:block max-w-36 truncate">{me.name}</span>
        <RitmasIcon name="expand_more" className="text-base" />
      </button>
      {open && (
        <div id="ritmas-account-panel" className="ritmas-shell-account-panel">
          <div className="ritmas-shell-account-meta">
            <p className="text-sm font-semibold truncate">{me.name}</p>
            <p className="text-xs text-on-surface-variant truncate">{me.email}</p>
          </div>
          <div className="sm:hidden flex items-center justify-between gap-3 px-3 py-2">
            <span className="text-sm">{t('Language')}</span>
            <LanguageSwitch onChange={(language) => void updateMe({ language }).catch(() => undefined)} />
          </div>
          <a href={href.profile} onClick={() => setOpen(false)} className="ritmas-shell-account-link">
            <RitmasIcon name="person" className="text-lg" /> {t('Profile & settings')}
          </a>
          {me.isAdmin && (
            <a href={href.admin} aria-current={adminActive ? 'page' : undefined} onClick={() => setOpen(false)} className="ritmas-shell-account-link ritmas-shell-account-admin">
              <RitmasIcon name="admin_panel_settings" className="text-lg" /> {t('Admin (menu)')}
            </a>
          )}
          <button type="button" onClick={() => void logout()} className="ritmas-shell-account-link">
            <RitmasIcon name="logout" className="text-lg" /> {t('Sign out')}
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
  // Settings remains in the account menu on phones and in the desktop rail.
  const mobileItems = me.role === 'runner' ? [href.home,href.calendar,href.record,href.activities,href.progress].flatMap(link=>items.filter(item=>item.href===link)) : items;
  const adminActive = route.name === 'admin';
  const adminItem = me.isAdmin ? { label: t('Admin (menu)'), icon: 'admin_panel_settings', href: href.admin, active: adminActive } : null;
  const sectionName = adminActive ? adminItem?.label : items.find((item) => item.active)?.label;

  return (
    <div className="ritmas-shell min-h-screen">
      {/* A button, not a link: the address after # is the page. */}
      <button type="button" className="skip-link" onClick={() => document.getElementById('main')?.focus()}>{t('Skip to content')}</button>
      <nav aria-label={t('Main')} className="ritmas-shell-rail">
        <Logo />
        <p className="ritmas-shell-context">{me.role === 'trainer' ? t('Trainer workspace') : t('Runner workspace')}</p>
        <ul className="ritmas-shell-rail-list">
          {items.map((item) => (
            <li key={item.href}>
              <a href={item.href} aria-current={item.active ? 'page' : undefined} className="ritmas-shell-rail-link" data-record={item.href === href.record || undefined} aria-label={item.href===href.record?item.label:undefined}>
                <RitmasIcon name={item.icon} filled={item.active} /> {item.href!==href.record&&<span>{item.label}</span>}
              </a>
            </li>
          ))}
        </ul>
        <div className="ritmas-shell-rail-foot">
          {adminItem && (
            <a href={adminItem.href} aria-current={adminItem.active ? 'page' : undefined} className="ritmas-shell-rail-link">
              <RitmasIcon name={adminItem.icon} filled={adminItem.active} /> <span>{adminItem.label}</span>
            </a>
          )}
          <a href={href.privacy} className="ritmas-shell-privacy">{t('Privacy policy')}</a>
        </div>
      </nav>

      <div className="ritmas-shell-content">
        <header className="ritmas-shell-header">
          <div className="min-w-0 flex items-center gap-3">
            <div className="md:hidden shrink-0"><Logo /></div>
            {sectionName && <span className="ritmas-shell-stage hidden md:block">{sectionName}</span>}
            {me.isDemo && <DemoBadge />}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:block">
              <LanguageSwitch onChange={(language) => void updateMe({ language }).catch(() => undefined)} />
            </span>
            <UserMenu adminActive={adminActive} />
          </div>
        </header>
        {me.role==='runner'&&<nav className="center-subnav" aria-label={getLang()==='lt'?'Progreso skiltys':'Progress sections'}>{items.filter(i=>[href.goal,href.recovery,href.forecast,href.races].includes(i.href)).map(i=><a key={i.href} href={i.href} aria-current={i.active?'page':undefined}>{i.label}</a>)}</nav>}
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 flex flex-col outline-none">{children}</main>
        <footer className="md:hidden px-6 pt-2 pb-4 text-center text-xs text-on-surface-variant">
          <a href={href.privacy} className="hover:underline">{t('Privacy policy')}</a>
        </footer>
      </div>

      <nav aria-label={t('Main')} className="ritmas-shell-tabs">
        <ul>
          {mobileItems.map((item) => (
            <li key={item.href}>
              <a href={item.href} aria-current={item.active ? 'page' : undefined} data-record={item.href === href.record || undefined} aria-label={item.href===href.record?item.label:undefined}>
                <span className="ritmas-shell-tab-icon"><RitmasIcon name={item.icon} filled={item.active} className="!text-[21px]" /></span>
                {item.href!==href.record&&<span>{item.label}</span>}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
