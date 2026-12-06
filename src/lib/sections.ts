// Cards the admin can show or hide per user group (Admin → Groups & cards). The key is stored on the
// server; a card is hidden for a user only when every one of their groups hides it.
import { useMe } from '../auth/AuthContext';
import { t } from '../i18n/i18n';

export const SECTION_PAGES = (): { page: string; icon: string; sections: { key: string; label: string }[] }[] => [
  {
    page: t('Today'),
    icon: 'today',
    sections: [
      { key: 'today.connect', label: t('Connect Garmin or Strava') },
      { key: 'today.aiPlan', label: t('Runn trainer · plan') },
      { key: 'today.daily', label: t('Runn trainer · daily recommendation') },
      { key: 'today.recovery', label: t('Sleep and recovery') },
      { key: 'today.today', label: t('Today') },
      { key: 'today.week', label: t('This week') },
      { key: 'today.weekStrip', label: t('Week at a glance') },
      { key: 'today.recent', label: t('Recent activities') },
      { key: 'today.goal', label: t('Goal') },
      { key: 'today.coach', label: t('Coach') },
    ],
  },
  {
    page: t('Calendar'),
    icon: 'calendar_month',
    sections: [
      { key: 'calendar.insights', label: t('Runn trainer · calendar insights') },
      { key: 'calendar.garmin', label: t('Send plan to Garmin') },
    ],
  },
  {
    page: t('Activities'),
    icon: 'directions_run',
    sections: [{ key: 'activity.insights', label: t('Runn trainer insights') }],
  },
  {
    page: t('Progress'),
    icon: 'monitoring',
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
      { key: 'settings.appearance', label: t('Appearance') },
    ],
  },
];

/** Should this card be shown to the signed-in user? */
export function useSection(key: string): boolean {
  const me = useMe();
  return !(me.hiddenSections ?? []).includes(key);
}
