import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../../i18n/i18n';
import { Icon } from '../ui';

export const inputClass =
  'w-full rounded-lg bg-surface-container-low border border-outline-variant/40 px-3 py-2.5 font-body text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/40';
export const primaryButton =
  'px-6 py-2.5 bg-primary text-on-primary rounded-full font-label text-sm font-semibold hover:bg-primary-container transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed';
export const secondaryButton =
  'px-5 py-2.5 bg-surface-container-high hover:bg-surface-variant text-on-surface rounded-full font-label text-sm transition-colors disabled:opacity-50';

export function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-surface-container-low px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs font-label text-on-surface-variant">{label}</p>
        <p className="text-sm font-label font-semibold text-on-surface truncate">{value}</p>
      </div>
      <button
        type="button"
        className="text-primary text-xs font-label font-semibold hover:underline flex-shrink-0"
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          });
        }}
      >
        {copied ? t('Copied') : t('Copy')}
      </button>
    </div>
  );
}

interface WizardProps {
  title: string;
  icon: string;
  steps: string[];
  current: number; // index into steps
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
}

/** Modal shell with a step indicator: Step 1 → Step 2 → Done. */
export function Wizard({ title, icon, steps, current, onClose, children, footer }: WizardProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    dialogRef.current?.querySelector<HTMLElement>('input, button[data-autofocus]')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, current]);

  return (
    <div className="fixed inset-0 m-0 z-[100] flex items-center justify-center p-4 bg-inverse-surface/40 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="wizard-title"
        className="w-full max-w-lg bg-surface-container-lowest rounded-2xl shadow-2xl overflow-hidden"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-8 pt-7 pb-5 border-b border-outline-variant/20">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center text-primary">
                <Icon name={icon} />
              </div>
              <h2 id="wizard-title" className="font-headline text-xl text-on-surface">
                {title}
              </h2>
            </div>
            <button type="button" aria-label={t('Close')} onClick={onClose} className="text-on-surface-variant hover:text-on-surface">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
          <ol className="flex items-center gap-2" aria-label={t('Progress')}>
            {steps.map((label, i) => (
              <li key={label} className="flex items-center gap-2 flex-1 min-w-0" aria-current={i === current ? 'step' : undefined}>
                <span
                  className={`flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-xs font-label font-semibold ${
                    i < current
                      ? 'bg-secondary text-on-secondary'
                      : i === current
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-high text-on-surface-variant'
                  }`}
                >
                  {i < current ? <span className="material-symbols-outlined text-sm">check</span> : i + 1}
                </span>
                <span className={`text-xs font-label truncate ${i === current ? 'text-on-surface font-semibold' : 'text-on-surface-variant'}`}>
                  {label}
                </span>
                {i < steps.length - 1 && <span className="flex-1 h-px bg-outline-variant/40 min-w-2" />}
              </li>
            ))}
          </ol>
        </div>
        <div className="px-8 py-6 space-y-4 max-h-[60vh] overflow-y-auto">{children}</div>
        <div className="px-8 py-5 bg-surface-container-low flex items-center justify-end gap-3">{footer}</div>
      </div>
    </div>
  );
}

export function ErrorNote({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="flex items-start gap-2 text-sm font-label text-on-error-container bg-error-container rounded-lg p-3">
      <span className="material-symbols-outlined text-base">error</span>
      {message}
    </p>
  );
}

export function DoneBlock({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="text-center py-4 space-y-3">
      <div className="mx-auto w-14 h-14 rounded-full bg-secondary-container text-on-secondary-container flex items-center justify-center">
        <span className="material-symbols-outlined text-3xl">check</span>
      </div>
      <p className="font-headline text-xl text-on-surface">{title}</p>
      {children && <div className="text-sm font-body text-on-surface-variant">{children}</div>}
    </div>
  );
}
