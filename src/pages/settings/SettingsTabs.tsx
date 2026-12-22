import { RitmasIcon } from '../../components/layout/RitmasIcon';
import { useMe } from '../../auth/AuthContext';
import { href } from '../../router';
import { useSection } from '../../lib/sections';
import { t } from '../../i18n/i18n';

export function SettingsTabs({ active }: { active: 'profile' | 'level' | 'coach' | 'data-sources' }) {
  const me = useMe();
  const showLevel = useSection('settings.level');
  if (me.role !== 'runner') return null;
  const tabs = [
    { key: 'profile', label: t('Profile'), icon: 'person', href: href.profile },
    ...(showLevel ? [{ key: 'level', label: t('Running level'), icon: 'directions_run', href: href.level } as const] : []),
    { key: 'coach', label: t('Trainer'), icon: 'sports', href: href.coach },
    { key: 'data-sources', label: t('Data sources'), icon: 'hub', href: href.dataSources },
  ] as const;
  return (
    <nav aria-label={t('Settings sections')} className="ritmas-settings-tabs flex flex-wrap gap-1">
      {tabs.map((tab) => (
        <a
          key={tab.key}
          href={tab.href}
          aria-current={active === tab.key ? 'page' : undefined}
          className="ritmas-settings-tab"
        >
          <RitmasIcon name={tab.icon} className="hidden min-[380px]:inline-block" filled={active === tab.key} />
          {tab.label}
        </a>
      ))}
    </nav>
  );
}
