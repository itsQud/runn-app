import type { ActivityLabel, DayStatus, Outlook } from '../../lib/api';
import { t } from '../../i18n/i18n';

// Each status carries an icon and a word, never colour alone.

export const DAY_STATUS: Record<DayStatus, { label: string; icon: string; className: string }> = {
  completed: { get label() { return t('Completed'); }, icon: 'check_circle', className: 'text-secondary' },
  partial: { get label() { return t('Partly done'); }, icon: 'contrast', className: 'text-warning' },
  missed: { get label() { return t('Missed'); }, icon: 'cancel', className: 'text-error' },
  excused: { get label() { return t('Excused'); }, icon: 'event_busy', className: 'text-on-surface-variant' },
  unplanned: { get label() { return t('Unplanned run'); }, icon: 'add_circle', className: 'text-tertiary' },
  rest: { get label() { return t('Rested'); }, icon: 'bedtime', className: 'text-on-surface-variant' },
  pending: { get label() { return t('Today'); }, icon: 'radio_button_unchecked', className: 'text-primary' },
  upcoming: { get label() { return t('Planned'); }, icon: 'schedule', className: 'text-on-surface-variant' },
};

export const ACTIVITY_LABEL: Record<ActivityLabel, { label: string; icon: string; className: string }> = {
  on_plan: { get label() { return t('On plan'); }, icon: 'event_available', className: 'bg-secondary-container text-on-secondary-container' },
  partial: { get label() { return t('Partly on plan'); }, icon: 'contrast', className: 'bg-warning-container text-on-warning-container' },
  off_plan: { get label() { return t('Off plan'); }, icon: 'event_busy', className: 'bg-tertiary-fixed text-on-tertiary-fixed-variant' },
  not_evaluated: { get label() { return t('Not evaluated'); }, icon: 'history', className: 'bg-surface-container-high text-on-surface-variant' },
  cross_training: { get label() { return t('Cross-training'); }, icon: 'fitness_center', className: 'bg-surface-container-high text-on-surface-variant' },
};

export const OUTLOOK: Record<Outlook, { label: string; icon: string; className: string }> = {
  on_track: { get label() { return t('On track'); }, icon: 'trending_up', className: 'bg-secondary-container text-on-secondary-container' },
  within_reach: { get label() { return t('Within reach'); }, icon: 'trending_flat', className: 'bg-primary-fixed text-on-primary-fixed-variant' },
  at_risk: { get label() { return t('At risk'); }, icon: 'trending_down', className: 'bg-error-container text-on-error-container' },
  unknown: { get label() { return t('Not enough data'); }, icon: 'help', className: 'bg-surface-container-high text-on-surface-variant' },
};

export function typeIcon(type: string): string {
  const t = type.toLowerCase();
  if (/run|trail|treadmill|track/.test(t)) return 'directions_run';
  if (/walk|hik/.test(t)) return 'directions_walk';
  if (/cycl|bik|ride/.test(t)) return 'directions_bike';
  if (/swim/.test(t)) return 'pool';
  if (/strength|weight/.test(t)) return 'fitness_center';
  if (/yoga|pilates|mobility/.test(t)) return 'self_improvement';
  if (/basketball/.test(t)) return 'sports_basketball';
  return 'exercise';
}
