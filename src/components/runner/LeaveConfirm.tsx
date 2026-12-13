// Leaving a trainer, the same way for both kinds (personal trainer and the Runn trainer): one red text
// button at the right of the card's header, then a short confirmation inside the card.
import type { ReactNode } from 'react';
import { btn } from '../styles';
import { t } from '../../i18n/i18n';

export function LeaveButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={`${btn.danger} shrink-0`} disabled={disabled} onClick={onClick}>
      {t('Leave trainer')}
    </button>
  );
}

export function LeaveConfirm({
  title,
  points,
  children,
  busy,
  onConfirm,
  onCancel,
}: {
  title: string;
  /** What stops and what stays, one short line each. */
  points: string[];
  /** Extra choices, such as clearing the plan. */
  children?: ReactNode;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-4 space-y-3">
      <p className="font-label font-semibold text-on-surface">{title}</p>
      <ul className="space-y-1 text-sm font-body text-on-surface-variant">
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
      {children}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${btn.danger} !bg-error !text-on-error hover:!opacity-90`} disabled={busy} onClick={onConfirm}>
          {busy ? t('Saving…') : t('Leave')}
        </button>
        <button type="button" className={btn.secondary} disabled={busy} onClick={onCancel}>
          {t('Stay')}
        </button>
      </div>
    </div>
  );
}
