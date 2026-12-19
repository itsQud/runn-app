// Connect the plan to Google Calendar (or Apple Calendar / Outlook) with a private subscription link.
import { useState } from 'react';
import { useMe } from '../../auth/AuthContext';
import { api, errorText } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { t } from '../../i18n/i18n';
import { ErrorNote, Icon } from '../ui';
import { btn } from '../styles';

interface Feed {
  enabled: boolean;
  url?: string;
  webcalUrl?: string;
  googleUrl?: string;
  publiclyReachable?: boolean;
}

export function CalendarFeedCard() {
  const me = useMe();
  const feed = useApi<Feed>(`/api/runners/${me.id}/calendar-feed`);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();

  const act = async (method: 'POST' | 'DELETE', confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    setError(undefined);
    try {
      feed.setData(await api<Feed>(`/api/runners/${me.id}/calendar-feed`, { method }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const f = feed.data;

  return (
    <section className="bg-surface-container-lowest rounded-xl p-6 md:p-8 border border-outline-variant/15 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-surface-container flex items-center justify-center text-primary">
            <Icon name="event" />
          </div>
          <div>
            <h3 className="font-headline text-xl text-on-surface">Google Calendar</h3>
            <p className="text-sm font-label text-on-surface-variant">{t('Your planned workouts in Google Calendar, Apple Calendar or Outlook')}</p>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-md text-xs font-label font-semibold ${f?.enabled ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container-high text-on-surface-variant'}`}
        >
          {f?.enabled ? t('Connected') : t('Not connected')}
        </span>
      </div>

      {f && !f.enabled && (
        <div className="space-y-3">
          <p className="text-sm font-body text-on-surface-variant">
            {t('Runn makes a private calendar link with every planned workout. Google Calendar subscribes to it and updates by itself when your plan changes (usually within a few hours).')}
          </p>
          <button type="button" className={btn.primary} disabled={busy} onClick={() => void act('POST')}>
            <Icon name="link" className="text-base" /> {t('Create calendar link')}
          </button>
        </div>
      )}

      {f?.enabled && f.url && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <a className={btn.primary} href={f.googleUrl} target="_blank" rel="noreferrer">
              <Icon name="add" className="text-base" /> {t('Add to Google Calendar')}
            </a>
            <a className={btn.secondary} href={f.webcalUrl}>
              <Icon name="calendar_add_on" className="text-base" /> {t('Apple Calendar / Outlook')}
            </a>
          </div>
          <div className="rounded-lg bg-surface-container-low p-3">
            <p className="text-xs font-label text-on-surface-variant mb-1">{t('Private calendar link')}</p>
            <div className="flex items-center gap-3">
              <code className="flex-1 min-w-0 truncate text-xs text-on-surface">{f.url}</code>
              <button
                type="button"
                className="text-primary text-sm font-label font-semibold hover:underline flex-shrink-0"
                onClick={() =>
                  void navigator.clipboard.writeText(f.url!).then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                }
              >
                {copied ? t('Copied') : t('Copy')}
              </button>
            </div>
          </div>
          {!f.publiclyReachable && (
            <p className="text-xs font-body text-on-warning-container bg-warning-container rounded-lg p-3 flex gap-2">
              <Icon name="info" className="text-sm" />
              {t('Google Calendar fetches the link from Google’s servers, so it works once Runn is online. On this computer you can already add it to Apple Calendar.')}
            </p>
          )}
          <p className="text-xs font-body text-on-surface-variant">
            {t('Anyone with the link can see your plan. If you shared it by mistake, make a new one; the old link stops working.')}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => void act('POST', t('Make a new link? The old one stops working and calendars subscribed to it must be added again.'))}>
              <Icon name="refresh" className="text-base" /> {t('Make a new link')}
            </button>
            <button type="button" className={btn.danger} disabled={busy} onClick={() => void act('DELETE', t('Turn off the calendar link? Subscribed calendars stop updating.'))}>
              {t('Turn off')}
            </button>
          </div>
        </div>
      )}
      <ErrorNote message={error ?? feed.error} />
    </section>
  );
}
