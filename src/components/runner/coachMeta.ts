import { t } from '../../i18n/i18n';

/** What the Runn trainer subscription gives, for settings, onboarding and the landing page. */
export const RUNN_TRAINER_FEATURES = () => [
  { icon: 'bedtime', text: t('Reads last night’s sleep and recovery every morning and recommends your day') },
  { icon: 'bolt', text: t('Auto mode: re-schedules today’s session for you, no approval needed') },
  { icon: 'monitoring', text: t('Insights and advice on every run, from every data point your watch records') },
  { icon: 'calendar_month', text: t('Calendar insights: past months, last week, recent days and what’s ahead') },
  { icon: 'auto_awesome', text: t('Writes your training plan from your past performance (if you have no personal trainer)') },
];
