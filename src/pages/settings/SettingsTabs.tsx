import { useMe } from '../../auth/AuthContext';
import { href } from '../../router';
import { Icon } from '../../components/ui';

export function SettingsTabs({ active }: { active: 'profile' | 'data-sources' }) {
  const me = useMe();
  if (me.role !== 'runner') return null;
  const tabs = [
    { key: 'profile', label: 'Profile & coach', icon: 'person', href: href.profile },
    { key: 'data-sources', label: 'Data sources', icon: 'hub', href: href.dataSources },
  ] as const;
  return (
    <nav aria-label="Settings sections" className="flex gap-1 border-b border-outline-variant/20">
      {tabs.map((t) => (
        <a
          key={t.key}
          href={t.href}
          aria-current={active === t.key ? 'page' : undefined}
          className={`flex items-center gap-2 px-4 py-3 text-sm font-label border-b-2 -mb-px ${
            active === t.key ? 'border-primary text-primary font-semibold' : 'border-transparent text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Icon name={t.icon} className="text-lg" filled={active === t.key} />
          {t.label}
        </a>
      ))}
    </nav>
  );
}
