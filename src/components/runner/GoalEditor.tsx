import { useState, type FormEvent } from 'react';
import { useMe } from '../../auth/AuthContext';
import { api, errorText, type Goal } from '../../lib/api';
import { addDays, formatRaceTime, metresToUnit, parseTime, RACE_PRESETS, todayIso, unitLabel, unitToMetres } from '../../lib/format';
import { ErrorNote, Field, Modal } from '../ui';
import { btn, inputClass } from '../styles';
import { t } from '../../i18n/i18n';
import { RaceNameInput } from './RaceNameInput';
import { RaceDetails } from './RaceDetails';
import { acceptsRaceDistance, formatOfficialDistance, officialDistances, type PublicRace } from '../../lib/raceCatalog';

export function GoalEditor({ runnerId, goal, initialRace, onClose, onSaved }: { runnerId: string; goal: Goal | null; initialRace?: PublicRace; onClose: () => void; onSaved: () => void }) {
  const me = useMe();
  const u = me.units;
  const presetMatch = goal ? RACE_PRESETS.find((p) => Math.abs(p.distanceM - goal.distanceM) < 50) : RACE_PRESETS[3];
  const [selectedRace, setSelectedRace] = useState<PublicRace | undefined>(initialRace);
  const [raceName, setRaceName] = useState(initialRace?.name ?? goal?.raceName ?? '');
  const [raceDate, setRaceDate] = useState(initialRace?.date ?? goal?.raceDate ?? addDays(todayIso(), 16 * 7));
  const [preset, setPreset] = useState<number | 'custom'>(initialRace ? (officialDistances(initialRace).filter(m=>m>=1000).length===1 ? officialDistances(initialRace).filter(m=>m>=1000)[0] : 'custom') : presetMatch ? presetMatch.distanceM : 'custom');
  const [customDistance, setCustomDistance] = useState(!initialRace && goal && !presetMatch ? metresToUnit(goal.distanceM, u).toFixed(1) : '');
  const [target, setTarget] = useState(goal ? formatRaceTime(goal.targetTimeS) : '3:30:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const distances = selectedRace ? officialDistances(selectedRace) : [];
  const manual = () => { setSelectedRace(undefined); setPreset('custom'); setCustomDistance(''); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const targetTimeS = parseTime(target);
    if (!targetTimeS) return setError(t('Write the target time as h:mm:ss (e.g. 3:30:00) or mm:ss.'));
    const distanceM = preset === 'custom' ? unitToMetres(Number(customDistance), u) : preset;
    if (!acceptsRaceDistance(selectedRace, distanceM)) return setError(t('Enter the race distance.'));
    setBusy(true);
    setError(undefined);
    try {
      await api(`/api/runners/${runnerId}/goal`, { method: 'PUT', json: { raceName: raceName.trim(), raceDate, distanceM, targetTimeS } });
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(t('Remove this goal? The plan stays, but there will be no prediction.'))) return;
    setBusy(true);
    try {
      await api(`/api/runners/${runnerId}/goal`, { method: 'DELETE' });
      onSaved();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={goal ? t('Edit goal') : t('Set a goal race')}
      subtitle={t('The prediction compares the runner’s training with this target.')}
      onClose={onClose}
      footer={
        <>
          {goal && (
            <button type="button" className={`${btn.danger} mr-auto`} onClick={() => void remove()} disabled={busy}>
              {t('Remove goal')}
            </button>
          )}
          <button type="button" className={btn.secondary} onClick={onClose}>
            {t('Cancel')}
          </button>
          <button type="submit" form="goal-form" className={btn.primary} disabled={busy}>
            {busy ? t('Saving…') : t('Save goal')}
          </button>
        </>
      }
    >
      <form id="goal-form" onSubmit={submit} className="space-y-4">
        <RaceNameInput
          className={inputClass}
          label={t('Race name')}
          value={raceName}
          minDate={addDays(todayIso(), 1)}
          required
          onChange={(name) => { if (selectedRace) manual(); setRaceName(name); }}
          onSelect={(event) => {
            const choices = officialDistances(event).filter((m) => m >= 1000);
            setSelectedRace(event);
            setRaceName(event.name);
            setRaceDate(event.date);
            setPreset(choices.length === 1 ? choices[0] : 'custom');
            setCustomDistance('');
          }}
        />
        {selectedRace && <RaceDetails race={selectedRace} onManual={manual} />}
        <Field label={t('Race date')}>
          <input type="date" className={inputClass} readOnly={Boolean(selectedRace)} required min={addDays(todayIso(), 1)} value={raceDate} onChange={(e) => setRaceDate(e.target.value)} />
        </Field>
        {selectedRace ? <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t('Distance')}</legend>
          {distances.length ? <div className="flex flex-wrap gap-2">
            {distances.map((m) => <button key={m} type="button" disabled={m < 1000}
              aria-pressed={preset === m} onClick={() => setPreset(m)}
              className={`${preset === m ? btn.primary : btn.secondary} disabled:opacity-50`}>
              {formatOfficialDistance(m)}
            </button>)}
          </div> : <p>{t('Official distances have not been verified.')}</p>}
          {distances.some((m) => m < 1000) && <p className="mt-2 text-sm">{t('Training goals require at least 1 km.')}</p>}
        </fieldset> : <fieldset>
          <legend className="text-sm font-label font-semibold text-on-surface mb-2">{t('Distance')}</legend>
          <div className="flex flex-wrap gap-2">
            {RACE_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={preset === p.distanceM}
                onClick={() => setPreset(p.distanceM)}
                className={`px-3 py-1.5 rounded-full text-sm font-label border ${
                  preset === p.distanceM ? 'border-primary bg-primary-fixed text-on-primary-fixed-variant font-semibold' : 'border-outline-variant/50 text-on-surface-variant'
                }`}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={preset === 'custom'}
              onClick={() => setPreset('custom')}
              className={`px-3 py-1.5 rounded-full text-sm font-label border ${
                preset === 'custom' ? 'border-primary bg-primary-fixed text-on-primary-fixed-variant font-semibold' : 'border-outline-variant/50 text-on-surface-variant'
              }`}
            >
              {t('Other')}
            </button>
          </div>
          {preset === 'custom' && (
            <input
              className={`${inputClass} mt-2`}
              inputMode="decimal"
              aria-label={t('Distance in {unit}', { unit: unitLabel(u) })}
              placeholder={t('Distance in {unit}', { unit: unitLabel(u) })}
              value={customDistance}
              onChange={(e) => setCustomDistance(e.target.value.replace(',', '.'))}
            />
          )}
        </fieldset>}
        <Field label={t('Target time')} hint={t('(h:mm:ss)')}>
          <input className={inputClass} required value={target} onChange={(e) => setTarget(e.target.value)} placeholder="3:30:00" />
        </Field>
        <ErrorNote message={error} />
      </form>
    </Modal>
  );
}
