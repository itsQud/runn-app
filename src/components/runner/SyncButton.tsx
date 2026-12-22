// Sync status: three icons (data imported, plan updated, plan sent to the Garmin watch), green when
// that step worked in the last sync, grey when it didn't run or failed. Hover (or tap) for details.
// The last button syncs again and shows how long ago the last sync was.
// On a phone the three steps are just tiny dots (green = done, grey = not), to keep the screen quiet.
import { useEffect, useState } from 'react';
import { api, errorText } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { t } from '../../i18n/i18n';
import { Icon } from '../ui';
import { ParticleOrb } from '../ParticleOrb';

type StepState = 'ok' | 'error' | 'skipped';
interface SyncStep {
  state: StepState;
  detail: string;
}
interface SyncRun {
  at: string;
  import: SyncStep & { imported: number; sources: string[] };
  plan: SyncStep;
  garmin: SyncStep;
}

const STEPS = [
  { key: 'import', icon: 'cloud_download', title: () => t('Data imported') },
  { key: 'plan', icon: 'event_available', title: () => t('Training plan updated') },
  { key: 'garmin', icon: 'watch', title: () => t('Plan sent to the Garmin watch') },
] as const;

const STATE_LABEL: Record<StepState, () => string> = {
  ok: () => t('Done'),
  error: () => t('Didn’t work'),
  skipped: () => t('Not done'),
};

/** A small bubble under an icon, shown on hover or keyboard focus (and on tap, which focuses). */
function Tip({ title, lines }: { title: string; lines: string[] }) {
  return (
    <span
      role="tooltip"
      className="pointer-events-none absolute left-0 sm:left-auto sm:right-0 top-full z-30 mt-2 w-64 rounded-xl border border-outline-variant/40 bg-surface-container-lowest p-3 text-left opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 group-focus:opacity-100"
    >
      <span className="block font-label text-sm font-semibold text-on-surface">{title}</span>
      {lines.map((l) => (
        <span key={l} className="mt-1 block font-body text-xs leading-snug text-on-surface-variant">
          {l}
        </span>
      ))}
    </span>
  );
}

export function SyncButton({ runnerId, lastSyncAt, onSynced }: { runnerId: string; lastSyncAt: string | null; onSynced: () => void }) {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<SyncRun | null>(null);
  const [error, setError] = useState<string>();
  const [, tick] = useState(0);

  useEffect(() => {
    void api<{ last: SyncRun | null }>(`/api/runners/${runnerId}/sync`)
      .then((r) => setLast(r.last))
      .catch(() => undefined);
    const timer = window.setInterval(() => tick((n) => n + 1), 60_000); // keep "x min ago" fresh
    return () => window.clearInterval(timer);
  }, [runnerId]);

  const sync = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setLast(await api<SyncRun>(`/api/runners/${runnerId}/sync`, { method: 'POST' }));
      onSynced();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const when = last?.at ?? lastSyncAt;
  return (
    <div className="flex flex-col items-start sm:items-end gap-1">
      <div className="flex items-center gap-0.5 sm:gap-1.5" aria-label={t('Sync status')}>
        {STEPS.map((s) => {
          const step = last?.[s.key];
          const state: StepState = step?.state ?? 'skipped';
          const ok = state === 'ok' && !busy;
          return (
            <span
              key={s.key}
              tabIndex={0}
              aria-label={`${s.title()}: ${STATE_LABEL[state]()}`}
              className={`group relative flex h-6 w-3 sm:h-10 sm:w-10 items-center justify-center sm:rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                ok ? 'sm:bg-secondary-container sm:text-on-secondary-container' : 'sm:bg-surface-container-high sm:text-on-surface-variant/70'
              }`}
            >
              {/* Phone: a dot. Larger screens: the icon tile. */}
              <span aria-hidden className={`sm:hidden h-1.5 w-1.5 rounded-[9999px] ${ok ? 'bg-[#2fae6b]' : 'bg-outline-variant'}`} />
              <span className="hidden sm:inline-flex">
                <Icon name={s.icon} className="text-xl" filled={ok} />
              </span>
              {state === 'error' && !busy && <span className="absolute right-1 top-1 hidden sm:block h-2 w-2 rounded-full bg-error" />}
              <Tip
                title={`${s.title()} · ${STATE_LABEL[state]()}`}
                lines={[step ? step.detail : t('Not synced yet.'), ...(last ? [t('Last sync {ago}', { ago: timeAgo(last.at) })] : [])]}
              />
            </span>
          );
        })}
        <button
          type="button"
          onClick={() => void sync()}
          disabled={busy}
          className="group relative ml-1 flex h-6 sm:h-10 items-center gap-1 sm:gap-1.5 rounded-lg sm:rounded-xl px-1 sm:px-3 text-on-surface-variant sm:text-on-surface sm:bg-surface-container-high hover:bg-surface-container-highest disabled:opacity-70"
          aria-label={t('Sync again')}
        >
          {busy ? <ParticleOrb size={18} /> : <Icon name="sync" className="!text-[14px] sm:!text-xl" />}
          <span className="text-[11px] sm:text-xs font-label tabular-nums text-on-surface-variant">{busy ? t('Syncing…') : when ? timeAgo(when) : t('never')}</span>
          <Tip title={t('Sync again')} lines={[t('Imports new data, updates the plan and sends it to the watch.')]} />
        </button>
      </div>
      {error && <span className="max-w-xs text-[11px] font-label text-error">{error}</span>}
    </div>
  );
}
