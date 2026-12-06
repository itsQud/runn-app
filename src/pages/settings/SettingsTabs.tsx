import { useMe } from '../../auth/AuthContext';
import { href } from '../../router';
import { Icon } from '../../components/ui';
import { t } from '../../i18n/i18n';

export function SettingsTabs({ active }: { active: 'profile' | 'coach' | 'data-sources' }) {
  const me = useMe();
  if (me.role !== 'runner') return null;
  const tabs = [
    { key: 'profile', label: t('Profile'), icon: 'person', href: href.profile },
    { key: 'coach', label: t('Trainer'), icon: 'sports', href: href.coach },
    { key: 'data-sources', label: t('Data sources'), icon: 'hub', href: href.dataSources },
  ] as const;
  return (
    <nav aria-label={t('Settings sections')} className="flex gap-1 border-b border-outline-variant/20">
      {tabs.map((tab) => (
        <a
          key={tab.key}
          href={tab.href}
          aria-current={active === tab.key ? 'page' : undefined}
          className={`flex items-center gap-2 px-4 py-3 text-sm font-label border-b-2 -mb-px ${
            active === tab.key ? 'border-primary text-primary font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Icon name={tab.icon} className="text-lg" filled={active === tab.key} />
          {tab.label}
        </a>
      ))}
    </nav>
  );
}
