// The two plan dialogs opened from the calendar toolbar: delete planned workouts, and refresh the RUNN coach week.
import { useState } from 'react';
import { api, errorText } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { t, tn } from '../../i18n/i18n';
import { ErrorNote, Icon, Modal } from '../ui';
import { btn } from '../styles';

const day = (date: string) => formatDate(date, { month: 'short', day: 'numeric' });

interface DialogProps {
  onClose: () => void;
  onDone: (message: string) => void;
}

/** `range` is the part of the shown week or month from tomorrow on; null when nothing planned is left in it. */
export function DeletePlanModal({ runnerId, view, range, onClose, onDone }: DialogProps & { runnerId: string; view: 'week' | 'month'; range: { from: string; to: string } | null }) {
  const [scope, setScope] = useState<'period' | 'all'>(range ? 'period' : 'all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const remove = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const query = scope === 'period' && range ? `?from=${range.from}&to=${range.to}` : '';
      const r = await api<{ deleted: number }>(`/api/runners/${runnerId}/plan${query}`, { method: 'DELETE' });
      onDone(tn(r.deleted, 'Removed {n} planned day.', 'Removed {n} planned days.'));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  const options = [
    {
      value: 'period' as const,
      label: view === 'week' ? t('The week shown') : t('The month shown'),
      hint: range ? `${day(range.from)} – ${day(range.to)}` : t('No upcoming workouts here'),
      disabled: !range,
    },
    { value: 'all' as const, label: t('All upcoming workouts'), hint: t('From tomorrow on'), disabled: false },
  ];
  return (
    <Modal
      title={t('Delete planned workouts')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.secondary} disabled={busy} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="button" className={btn.danger} disabled={busy} onClick={() => void remove()}>
            <Icon name="delete" className="text-base" /> {busy ? t('Saving…') : t('Delete')}
          </button>
        </>
      }
    >
      <fieldset className="space-y-2">
        <legend className="sr-only">{t('Delete planned workouts')}</legend>
        {options.map((o) => (
          <label key={o.value} className={`flex items-center gap-3 rounded-xl border border-outline-variant p-3 ${o.disabled ? 'opacity-50' : 'cursor-pointer'}`}>
            <input type="radio" name="delete-scope" value={o.value} checked={scope === o.value} disabled={o.disabled || busy} onChange={() => setScope(o.value)} />
            <span>
              <span className="block font-label font-semibold text-on-surface">{o.label}</span>
              <span className="block text-sm text-on-surface-variant">{o.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-on-surface-variant">{t('Today’s workout, past days and finished runs stay.')}</p>
      <ErrorNote message={error} />
    </Modal>
  );
}

/** Writes the RUNN coach's current seven-day proposal over what is saved in the calendar. */
export function UpdateWeekModal({ onClose, onDone }: DialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const update = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ created: number }>('/api/adaptive-coach/apply', { method: 'POST', json: { replace: true } });
      onDone(tn(r.created, 'Plan updated: {n} workout in the next 7 days.', 'Plan updated: {n} workouts in the next 7 days.'));
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t('Update the plan')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.secondary} disabled={busy} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="button" className={btn.primary} disabled={busy} onClick={() => void update()}>
            <Icon name="refresh" className="text-base" /> {busy ? t('Saving…') : t('Update')}
          </button>
        </>
      }
    >
      <p className="font-body text-on-surface">{t('The RUNN coach replaces the workouts in your calendar for the next 7 days, starting today, with its latest suggestion.')}</p>
      <p className="text-sm text-on-surface-variant">{t('Days you have already run and later weeks stay as they are.')}</p>
      <ErrorNote message={error} />
    </Modal>
  );
}
