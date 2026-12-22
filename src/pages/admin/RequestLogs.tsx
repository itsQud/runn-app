// Admin → request logs. Two tabs share this view:
//   sync   – every connected-service request a sync made: what was asked, the answer, which retry it was
//   claude – every Claude call: how often each kind ran, what it was sent and what came back
// Secrets are removed on the server before anything is stored.
import { useState } from 'react';
import { api, errorText } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { locale, num, t, tn } from '../../i18n/i18n';
import { ParticleOrb } from '../../components/ParticleOrb';
import { Card, CardTitle, ErrorNote, Icon, Loading } from '../../components/ui';
import { btn } from '../../components/styles';

type Kind = 'sync' | 'claude';

interface Entry {
  id: number;
  at: string;
  service: string;
  operation: string;
  user: { id: string; name: string } | null;
  trigger: string | null;
  retry: number;
  attempts: number;
  ok: boolean;
  status: number | null;
  durationMs: number | null;
  error: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  responsePreview?: string | null;
  request?: string | null;
  response?: string | null;
}

interface SummaryRow {
  service: string;
  operation: string;
  calls: number;
  errors: number;
  retried: number;
  extraAttempts: number;
  avgMs: number | null;
  inputTokens: number;
  outputTokens: number;
  lastAt: string;
}

interface LogPage {
  entries: Entry[];
  more: boolean;
  summary: { days: number; total: number; errors: number; rows: SummaryRow[] };
}

const when = (iso: string) => new Date(iso).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const TRIGGERS: Record<string, () => string> = {
  'manual sync': () => t('Manual sync'),
  'daily update': () => t('Daily update'),
  'sleep & HRV retry': () => t('Sleep & HRV retry'),
};
const triggerLabel = (x: string | null) => (x ? (TRIGGERS[x]?.() ?? x) : t('In the app'));
const ms = (x: number | null) => (x == null ? '–' : x < 1000 ? `${num(x)} ms` : `${num(x / 1000, 1)} s`);

/** "Retry 2 of the morning" for sync rows; "2 attempts" for Claude rows the SDK had to repeat. */
function RetryBadge({ e, kind }: { e: Entry; kind: Kind }) {
  const n = kind === 'claude' ? e.attempts - 1 : e.operation === 'Sleep & HRV retries' ? e.attempts : e.retry;
  if (n <= 0) return <span className="text-on-surface-variant">–</span>;
  return (
    <span className="rounded-full bg-tertiary-container/60 px-2 py-0.5 text-xs font-label font-semibold text-on-surface tabular-nums">
      {kind === 'claude' ? tn(n, '{n} extra try', '{n} extra tries', { n }) : e.operation === 'Sleep & HRV retries' ? tn(n, '{n} retry', '{n} retries', { n }) : t('retry {n}', { n })}
    </span>
  );
}

function StatusBadge({ e }: { e: Entry }) {
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-label font-semibold ${e.ok ? 'text-primary' : 'text-error'}`}>
      <Icon name={e.ok ? 'check_circle' : 'error'} className="text-base" />
      {e.status ?? (e.ok ? 'OK' : t('Failed'))}
    </span>
  );
}

function Body({ label, text }: { label: string; text: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-label font-semibold text-on-surface-variant">{label}</p>
      <pre className="max-h-96 overflow-auto rounded-lg bg-surface-container-low p-3 text-xs leading-relaxed whitespace-pre-wrap break-words text-on-surface">{text || '—'}</pre>
    </div>
  );
}

function Details({ id }: { id: number }) {
  const { data, error } = useApi<Entry>(`/api/admin/logs/${id}`);
  if (!data) return error ? <ErrorNote message={error} /> : <Loading />;
  return (
    <div className="space-y-3">
      {data.error && (
        <p className="rounded-lg bg-error-container/40 p-2 text-xs font-body text-on-surface">
          <span className="font-semibold">{t('Error')}:</span> {data.error}
        </p>
      )}
      <div className="grid lg:grid-cols-2 gap-3">
        <Body label={t('Request')} text={data.request} />
        <Body label={t('Response')} text={data.response} />
      </div>
    </div>
  );
}

function Summary({ kind, summary, days, setDays }: { kind: Kind; summary: LogPage['summary']; days: number; setDays: (d: number) => void }) {
  return (
    <Card className="p-6 overflow-x-auto">
      <CardTitle
        action={
          <div className="flex gap-1">
            {[1, 7, 30].map((d) => (
              <button key={d} type="button" onClick={() => setDays(d)} className={`${btn.ghost} ${d === days ? 'bg-primary-fixed/60' : ''}`}>
                {d === 1 ? t('24 h') : t('{n} days (log)', { n: d })}
              </button>
            ))}
          </div>
        }
      >
        {kind === 'claude' ? t('Claude requests by kind') : t('Sync requests by kind')}
      </CardTitle>
      <p className="mb-3 text-sm font-body text-on-surface-variant">
        {t('{n} requests, {e} failed', { n: num(summary.total), e: num(summary.errors) })}
      </p>
      {summary.rows.length === 0 ? (
        <p className="text-sm font-body text-on-surface-variant">{t('No requests in this period.')}</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs font-label text-on-surface-variant border-b border-outline-variant/40">
              <th className="p-2 font-semibold">{kind === 'claude' ? t('Kind') : t('Request')}</th>
              <th className="p-2 font-semibold text-right">{t('Times')}</th>
              <th className="p-2 font-semibold text-right">{t('Failed')}</th>
              <th className="p-2 font-semibold text-right">{kind === 'claude' ? t('Extra tries') : t('On a retry')}</th>
              <th className="p-2 font-semibold text-right">{t('Avg. time')}</th>
              {kind === 'claude' && <th className="p-2 font-semibold text-right">{t('Tokens in / out')}</th>}
              <th className="p-2 font-semibold">{t('Last')}</th>
            </tr>
          </thead>
          <tbody>
            {summary.rows.map((r) => (
              <tr key={`${r.service} ${r.operation}`} className="border-b border-outline-variant/20">
                <td className="p-2 font-label text-on-surface">
                  {kind === 'sync' && <span className="mr-1.5 text-xs uppercase text-on-surface-variant">{r.service}</span>}
                  <span className="font-mono text-xs">{r.operation}</span>
                </td>
                <td className="p-2 text-right tabular-nums">{num(r.calls)}</td>
                <td className={`p-2 text-right tabular-nums ${r.errors ? 'text-error font-semibold' : ''}`}>{num(r.errors)}</td>
                <td className="p-2 text-right tabular-nums">{num(kind === 'claude' ? r.extraAttempts : r.retried)}</td>
                <td className="p-2 text-right tabular-nums">{ms(r.avgMs)}</td>
                {kind === 'claude' && (
                  <td className="p-2 text-right tabular-nums">
                    {num(r.inputTokens)} / {num(r.outputTokens)}
                  </td>
                )}
                <td className="p-2 text-xs text-on-surface-variant whitespace-nowrap">{when(r.lastAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

export function RequestLogs({ kind }: { kind: Kind }) {
  const [days, setDays] = useState(7);
  const [errorsOnly, setErrorsOnly] = useState(false);
  const path = `/api/admin/logs?kind=${kind}&days=${days}${errorsOnly ? '&errors=1' : ''}`;
  const { data, error, reload } = useApi<LogPage>(path);
  const [older, setOlder] = useState<{ path: string; entries: Entry[]; more: boolean } | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string>();

  if (!data) return error ? <ErrorNote message={error} onRetry={reload} /> : <Loading />;
  const extra = older?.path === path ? older : null;
  const entries = [...data.entries, ...(extra?.entries ?? [])];
  const more = extra ? extra.more : data.more;

  const loadMore = async () => {
    setLoadingMore(true);
    setMoreError(undefined);
    try {
      const last = entries[entries.length - 1];
      const page = await api<LogPage>(`${path}&before=${last.id}`);
      setOlder({ path, entries: [...(extra?.entries ?? []), ...page.entries], more: page.more });
    } catch (err) {
      setMoreError(errorText(err));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="space-y-6">
      <p className="text-sm font-body text-on-surface-variant">
        {kind === 'claude'
          ? t('Every request sent to Claude: what it asked, what came back, and how many times it had to be sent. Kept for 30 days.')
          : t('Every request a sync sent to connected services: what was asked, what came back, and which retry it was. Kept for 30 days; tokens and passwords are never stored.')}
      </p>
      <Summary kind={kind} summary={data.summary} days={days} setDays={setDays} />
      <Card className="overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 border-b border-outline-variant/40">
          <label className="inline-flex items-center gap-2 text-sm font-label text-on-surface">
            <input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} /> {t('Only failed')}
          </label>
          <button type="button" className={btn.ghost} onClick={reload}>
            <Icon name="refresh" className="text-base" /> {t('Refresh')}
          </button>
        </div>
        {entries.length === 0 ? (
          <p className="p-6 text-sm font-body text-on-surface-variant">{t('Nothing logged yet.')}</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-label text-on-surface-variant border-b border-outline-variant/40">
                <th className="p-3 font-semibold">{t('Time')}</th>
                <th className="p-3 font-semibold">{t('Request')}</th>
                <th className="p-3 font-semibold">{t('User')}</th>
                <th className="p-3 font-semibold">{t('Started by')}</th>
                <th className="p-3 font-semibold">{t('Result')}</th>
                <th className="p-3 font-semibold">{t('Retries')}</th>
                <th className="p-3 font-semibold text-right">{t('Time taken')}</th>
                {kind === 'claude' && <th className="p-3 font-semibold text-right">{t('Tokens in / out')}</th>}
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <EntryRow key={e.id} e={e} kind={kind} open={open === e.id} toggle={() => setOpen(open === e.id ? null : e.id)} />
              ))}
            </tbody>
          </table>
        )}
        {more && (
          <div className="p-4 flex items-center gap-3">
            <button type="button" className={btn.secondary} onClick={loadMore} disabled={loadingMore}>
              {loadingMore && <ParticleOrb size={16} />}
              {loadingMore ? t('Loading…') : t('Show older')}
            </button>
            <ErrorNote message={moreError} />
          </div>
        )}
      </Card>
    </div>
  );
}

function EntryRow({ e, kind, open, toggle }: { e: Entry; kind: Kind; open: boolean; toggle: () => void }) {
  const cols = kind === 'claude' ? 8 : 7;
  return (
    <>
      <tr className={`border-b border-outline-variant/20 align-top cursor-pointer hover:bg-surface-container-low ${open ? 'bg-surface-container-low' : ''}`} onClick={toggle}>
        <td className="p-3 text-xs text-on-surface-variant whitespace-nowrap tabular-nums">{when(e.at)}</td>
        <td className="p-3 max-w-md">
          <p className="font-mono text-xs text-on-surface break-all">
            {kind === 'sync' && <span className="mr-1.5 uppercase text-on-surface-variant">{e.service}</span>}
            {e.operation}
          </p>
          {!open && (e.error || e.responsePreview) && <p className={`mt-1 text-xs truncate ${e.error ? 'text-error' : 'text-on-surface-variant'}`}>{e.error ?? e.responsePreview}</p>}
        </td>
        <td className="p-3 text-xs font-label text-on-surface">{e.user?.name ?? '–'}</td>
        <td className="p-3 text-xs font-label text-on-surface-variant">{triggerLabel(e.trigger)}</td>
        <td className="p-3">
          <StatusBadge e={e} />
        </td>
        <td className="p-3">
          <RetryBadge e={e} kind={kind} />
        </td>
        <td className="p-3 text-right text-xs tabular-nums">{ms(e.durationMs)}</td>
        {kind === 'claude' && (
          <td className="p-3 text-right text-xs tabular-nums">
            {e.inputTokens == null ? '–' : `${num(e.inputTokens)} / ${num(e.outputTokens ?? 0)}`}
          </td>
        )}
      </tr>
      {open && (
        <tr className="border-b border-outline-variant/20 bg-surface-container-low">
          <td colSpan={cols} className="p-3">
            <Details id={e.id} />
          </td>
        </tr>
      )}
    </>
  );
}
