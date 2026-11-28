import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import { api, errorText, type Goal } from '../../lib/api';
import { addDays, formatDate, formatRaceTime, raceDistanceLabel, todayIso } from '../../lib/format';
import { ErrorNote, Field, Icon, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import { t, tn } from '../../i18n/i18n';

export function GeneratePlanModal({ runnerId, goal, onClose, onDone }: { runnerId: string; goal: Goal | null; onClose: () => void; onDone: (msg: string) => void }) {
  const me = useMe();
  const [startDate, setStartDate] = useState(addDays(todayIso(), 1));
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const generate = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ created: number }>(`/api/runners/${runnerId}/plan/generate`, { method: 'POST', json: { startDate, replace } });
      onDone(tn(r.created, 'Added {n} day to the plan.', 'Added {n} days to the plan.'));
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t('Build a plan toward the goal')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={btn.secondary} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="button" className={btn.primary} disabled={busy || !goal} onClick={() => void generate()}>
            <Icon name="auto_awesome" className="text-base" />
            {busy ? t('Building…') : t('Build plan')}
          </button>
        </>
      }
    >
      {goal ? (
        <>
          <div className="rounded-xl bg-surface-container-low p-4 flex items-center gap-3">
            <Icon name="flag" className="text-primary" />
            <div>
              <p className="font-label font-semibold text-on-surface">{goal.raceName}</p>
              <p className="text-xs font-label text-on-surface-variant">
                {raceDistanceLabel(goal.distanceM, me.units)} · {formatDate(goal.raceDate, { day: 'numeric', month: 'long', year: 'numeric' })} · {t('target')}{' '}
                {formatRaceTime(goal.targetTimeS)}
              </p>
            </div>
          </div>
          <ul className="space-y-2 text-sm font-body text-on-surface-variant">
            <li className="flex gap-2">
              <Icon name="stacked_line_chart" className="text-primary text-lg" /> {t('Base → build → peak → taper, starting from the runner’s current weekly volume.')}
            </li>
            <li className="flex gap-2">
              <Icon name="speed" className="text-primary text-lg" /> {t('Paces come from the target time (easy, long, tempo, intervals).')}
            </li>
            <li className="flex gap-2">
              <Icon name="event_busy" className="text-primary text-lg" /> {t('Days marked “can’t train” stay empty; “low intensity” days become short easy runs.')}
            </li>
            <li className="flex gap-2">
              <Icon name="edit_calendar" className="text-primary text-lg" /> {t('You can change any day afterwards.')}
            </li>
          </ul>
          <Field label={t('Start on')}>
            <input type="date" className={inputClass} value={startDate} min={addDays(todayIso(), 1)} max={goal.raceDate} onChange={(e) => setStartDate(e.target.value)} />
          </Field>
          <label className="flex items-start gap-3 text-sm font-body text-on-surface cursor-pointer">
            <input type="checkbox" className="mt-1 accent-[#0040a6]" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
            <span>
              {t('Replace workouts already planned in this period')}
              <span className="block text-xs text-on-surface-variant">{t('Leave unticked to only fill empty days.')}</span>
            </span>
          </label>
        </>
      ) : (
        <p className="text-sm font-body text-on-surface-variant">{t('Set a goal race first (on the Progress tab). The plan is built toward it.')}</p>
      )}
      <ErrorNote message={error} />
    </Modal>
  );
}
