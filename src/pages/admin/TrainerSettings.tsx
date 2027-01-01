// Admin → Training intensity: limits per runner level, used when the next weeks of a catalog plan are written.
import { useEffect, useState } from 'react';
import { api, errorText } from '../../lib/api';
import { t } from '../../i18n/i18n';
import { Card, ErrorNote, Icon, Loading, MainCard } from '../../components/ui';
import { btn, inputClass } from '../../components/styles';

type Level = 'beginner' | 'recreational' | 'intermediate' | 'advanced';
interface LevelIntensity {
  maxDaysPerWeek: number;
  qualitySessions: number;
  longRunMaxKm: number;
  weeklyIncreasePct: number;
  easySharePct: number;
  note: string;
}
type Levels = Record<Level, LevelIntensity>;

const LEVELS: { id: Level; label: () => string; icon: string }[] = [
  { id: 'beginner', label: () => t('Beginner'), icon: 'directions_walk' },
  { id: 'recreational', label: () => t('Recreational'), icon: 'directions_run' },
  { id: 'intermediate', label: () => t('Intermediate'), icon: 'speed' },
  { id: 'advanced', label: () => t('Advanced'), icon: 'emoji_events' },
];

const FIELDS: { key: keyof Omit<LevelIntensity, 'note'>; label: () => string; unit: string; min: number; max: number }[] = [
  { key: 'maxDaysPerWeek', label: () => t('Training days per week (max)'), unit: '', min: 2, max: 7 },
  { key: 'qualitySessions', label: () => t('Hard sessions per week (tempo, intervals)'), unit: '', min: 0, max: 3 },
  { key: 'longRunMaxKm', label: () => t('Longest run'), unit: 'km', min: 5, max: 42 },
  { key: 'weeklyIncreasePct', label: () => t('Weekly volume increase (max)'), unit: '%', min: 0, max: 25 },
  { key: 'easySharePct', label: () => t('Share of easy running'), unit: '%', min: 50, max: 100 },
];

export function TrainerSettings() {
  const [levels, setLevels] = useState<Levels | null>(null);
  const [saved, setSaved] = useState<Levels | null>(null);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ levels: Levels }>('/api/admin/trainer-settings')
      .then((r) => {
        setLevels(r.levels);
        setSaved(r.levels);
      })
      .catch((e) => setError(errorText(e)));
  }, []);

  const send = async (method: 'PUT' | 'DELETE') => {
    setBusy(true);
    setError(undefined);
    try {
      const r = await api<{ levels: Levels }>('/api/admin/trainer-settings', { method, json: method === 'PUT' ? { levels } : undefined });
      setLevels(r.levels);
      setSaved(r.levels);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!levels) return error ? <ErrorNote message={error} /> : <Loading />;
  const dirty = JSON.stringify(levels) !== JSON.stringify(saved);
  const set = (l: Level, k: keyof LevelIntensity, v: string | number) => setLevels({ ...levels, [l]: { ...levels[l], [k]: v } });

  return (
    <>
      <MainCard
        eyebrow={t('Limits')}
        title={t('How hard plans may be')}
        text={t('How hard plans are for each runner level. These limits are used when a trainer previews or applies a catalog plan; plans already written stay as they are.')}
        actions={
          <>
            <button type="button" className={btn.primary} disabled={!dirty || busy} onClick={() => void send('PUT')}>
              {busy ? t('Saving…') : t('Save')}
            </button>
            <button type="button" className={btn.secondary} disabled={busy} onClick={() => void send('DELETE')}>
              <Icon name="undo" className="text-base" /> {t('Back to defaults')}
            </button>
          </>
        }
      />
      <ErrorNote message={error} />
      <div className="grid gap-[var(--page-gap)] md:grid-cols-2 xl:grid-cols-4">
        {LEVELS.map((lv) => (
          <Card key={lv.id} className="card-pad space-y-4">
            <h2 className="section-title flex items-center gap-2">
              <Icon name={lv.icon} className="text-primary" /> {lv.label()}
            </h2>
            {FIELDS.map((f) => (
              <label key={f.key} className="block">
                <span className="flex items-baseline justify-between text-xs font-label text-on-surface-variant">
                  {f.label()}
                  <span className="shrink-0 whitespace-nowrap pl-2 font-semibold text-on-surface tabular-nums">
                    {levels[lv.id][f.key]}
                    {f.unit && ` ${f.unit}`}
                  </span>
                </span>
                <input
                  type="range"
                  min={f.min}
                  max={f.max}
                  value={levels[lv.id][f.key]}
                  onChange={(e) => set(lv.id, f.key, Number(e.target.value))}
                  className="mt-1 w-full accent-[var(--color-primary)]"
                />
              </label>
            ))}
            <label className="block">
              <span className="text-xs font-label text-on-surface-variant">{t('Extra instruction for writing plans (optional)')}</span>
              <textarea
                className={`${inputClass} mt-1 text-sm`}
                rows={2}
                maxLength={300}
                value={levels[lv.id].note}
                placeholder={t('e.g. Prefer run-walk for the first month')}
                onChange={(e) => set(lv.id, 'note', e.target.value)}
              />
            </label>
          </Card>
        ))}
      </div>
    </>
  );
}
