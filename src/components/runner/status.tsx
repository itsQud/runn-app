import type { ActivityLabel, DayStatus, Outlook } from '../../lib/api';
import { ACTIVITY_LABEL, DAY_STATUS, OUTLOOK } from './statusMeta';
import { Icon } from '../ui';

// Each status carries an icon and a word, never colour alone.


export function StatusIcon({ status, className = '' }: { status: DayStatus; className?: string }) {
  const meta = DAY_STATUS[status];
  return (
    <span title={meta.label} className={`inline-flex ${meta.className} ${className}`}>
      <Icon name={meta.icon} filled={status === 'completed' || status === 'missed'} className="text-[18px]" />
      <span className="sr-only">{meta.label}</span>
    </span>
  );
}


export function ActivityLabelPill({ label }: { label: ActivityLabel }) {
  const meta = ACTIVITY_LABEL[label];
  return (
    <span className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-md text-[11px] sm:text-xs font-label font-semibold whitespace-nowrap ${meta.className}`}>
      <Icon name={meta.icon} className="text-sm" />
      {meta.label}
    </span>
  );
}


export function OutlookPill({ outlook, probability }: { outlook: Outlook; probability?: number | null }) {
  const meta = OUTLOOK[outlook];
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-label font-semibold whitespace-nowrap ${meta.className}`}>
      <Icon name={meta.icon} className="text-sm" />
      {meta.label}
      {probability != null && <span className="font-normal opacity-80">· {Math.round(probability * 100)}%</span>}
    </span>
  );
}

