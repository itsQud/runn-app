// Cards the admin can show or hide per user group (Admin → Groups & cards). The key is stored on the
// server; a card is hidden for a user only when every one of their groups hides it.
import { useMe } from '../auth/AuthContext';
import { t } from '../i18n/i18n';

export const SECTION_PAGES = (): { page: string; icon: string; sections: { key: string; label: string }[] }[] => [
  {
    page: t('Goal'),
    icon: 'flag',
    sections: [
      { key: 'progress.goal', label: t('Goal') },
      { key: 'progress.adherence', label: t('Plan adherence') },
      { key: 'progress.weekly', label: t('Weekly distance') },
      { key: 'progress.fitness', label: t('Fitness trend') },
      { key: 'progress.weeklyAdherence', label: t('Weekly adherence') },
      { key: 'progress.predictions', label: t('Race predictions today') },
    ],
  },
  {
    page: t('Settings'),
    icon: 'settings',
    sections: [
      { key: 'settings.level', label: t('Running level') },
    ],
  },
];

/** Should this card be shown to the signed-in user? */
export function useSection(key: string): boolean {
  const me = useMe();
  return !(me.hiddenSections ?? []).includes(key);
}
