import { useState } from 'react';
import { api, errorText } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { Icon } from '../ui';
import { btn } from '../styles';
import { t } from '../../i18n/i18n';

/** Pulls the latest activities from Garmin/Strava for a runner. */
export function SyncButton({ runnerId, lastSyncAt, onSynced }: { runnerId: string; lastSyncAt: string | null; onSynced: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  const sync = async () => {
    setBusy(true);
    setMessage(undefined);
    try {
      const r = await api<{ imported: number; errors: { source: string; message: string }[] }>(`/api/runners/${runnerId}/sync`, { method: 'POST' });
      setMessage(r.errors.length ? t('Some data couldn’t sync: {errors}', { errors: r.errors.map((e) => e.message).join('; ') }) : undefined);
      onSynced();
    } catch (err) {
      setMessage(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start sm:items-end gap-1">
      <button type="button" className={btn.secondary} onClick={() => void sync()} disabled={busy}>
        <Icon name="sync" className={`text-base ${busy ? 'animate-spin' : ''}`} />
        {busy ? t('Syncing…') : t('Sync now')}
      </button>
      <span className="text-[11px] font-label text-on-surface-variant">{message ?? t('Last synced {ago}', { ago: timeAgo(lastSyncAt) })}</span>
    </div>
  );
}
