import { useEffect, useState, type ReactNode } from 'react';
import { timeAgo, useIntegrations } from '../../integrations/IntegrationsContext';
import { GarminWizard } from '../../components/wizard/GarminWizard';
import { StravaWizard } from '../../components/wizard/StravaWizard';
import { primaryButton, secondaryButton } from '../../components/wizard/Wizard';
import { Page, PageHeader } from '../../components/ui';
import { SettingsTabs } from './SettingsTabs';

function StatusPill({ connected }: { connected: boolean }) {
  return connected ? (
    <span className="px-2.5 py-1 rounded-md text-xs font-label font-semibold bg-secondary-container text-on-secondary-container">Connected</span>
  ) : (
    <span className="px-2.5 py-1 rounded-md text-xs font-label font-semibold bg-surface-container-high text-on-surface-variant">Not connected</span>
  );
}

function SourceCard(props: { icon: string; name: string; description: string; connected: boolean; children: ReactNode }) {
  return (
    <section className="bg-surface-container-lowest rounded-xl p-6 md:p-8 border border-outline-variant/15 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-surface-container flex items-center justify-center text-primary">
            <span className="material-symbols-outlined">{props.icon}</span>
          </div>
          <div>
            <h3 className="font-headline text-xl text-on-surface">{props.name}</h3>
            <p className="text-sm font-label text-on-surface-variant">{props.description}</p>
          </div>
        </div>
        <StatusPill connected={props.connected} />
      </div>
      {props.children}
    </section>
  );
}

function useAsyncAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}

/** Lists the tools our Garmin MCP server offers, proving the MCP connection works end to end. */
function GarminMcpDetails({ url, token }: { url: string; token: string }) {
  const [tools, setTools] = useState<string[]>();
  const [error, setError] = useState<string>();
  const [showToken, setShowToken] = useState(false);

  useEffect(() => {
    let cancelled = false;
    import('../../integrations/garminMcp')
      .then(({ probeGarminMcp, describeMcpError }) =>
        probeGarminMcp({ serverUrl: url, authToken: token })
          .then((info) => !cancelled && setTools(info.tools))
          .catch((err: unknown) => !cancelled && setError(describeMcpError(err))),
      )
      .catch(() => !cancelled && setError('Could not load the MCP client.'));
    return () => {
      cancelled = true;
    };
  }, [url, token]);

  return (
    <details className="rounded-lg bg-surface-container-low p-4 text-sm font-label">
      <summary className="cursor-pointer text-on-surface font-semibold">
        MCP connection {tools ? `· ${tools.length} tools` : error ? '· problem' : '· checking…'}
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-on-surface-variant font-body">Use these to add your Garmin data to Claude or another MCP app.</p>
        <div>
          <p className="text-on-surface-variant">Server URL</p>
          <code className="text-on-surface break-all">{url}</code>
        </div>
        <div>
          <p className="text-on-surface-variant">Token</p>
          <div className="flex items-center gap-3">
            <code className="text-on-surface break-all">{showToken ? token : '••••••••••••••••'}</code>
            <button type="button" className="text-primary font-semibold hover:underline" onClick={() => setShowToken((s) => !s)}>
              {showToken ? 'Hide' : 'Show'}
            </button>
            <button type="button" className="text-primary font-semibold hover:underline" onClick={() => void navigator.clipboard.writeText(token)}>
              Copy
            </button>
          </div>
        </div>
        {tools && (
          <div className="flex flex-wrap gap-2">
            {tools.map((t) => (
              <code key={t} className="px-2 py-1 rounded-md bg-surface-container text-xs text-on-surface-variant">
                {t}
              </code>
            ))}
          </div>
        )}
        {error && <p className="text-error">{error}</p>}
      </div>
    </details>
  );
}

export const DataSources = () => {
  const { loading, loadError, garmin, strava, disconnectGarmin, disconnectStrava, stravaReturn, clearStravaReturn } = useIntegrations();
  const [open, setOpen] = useState<'garmin' | 'strava' | null>(stravaReturn ? 'strava' : null);
  const garminAction = useAsyncAction();
  const stravaAction = useAsyncAction();

  const closeWizard = () => {
    setOpen(null);
    clearStravaReturn();
  };

  return (
    <Page>
      <PageHeader eyebrow="Settings" title="Data sources" subtitle="Connect once; new runs are imported automatically and matched to your plan." />
      <SettingsTabs active="data-sources" />

      {loadError ? (
        <p role="alert" className="text-sm font-label text-on-error-container bg-error-container rounded-lg p-4">
          {loadError}
        </p>
      ) : loading ? (
        <p className="text-sm font-label text-on-surface-variant">Loading…</p>
      ) : (
        <div className="space-y-6">
          <SourceCard
            icon="watch"
            name="Garmin Connect"
            description={garmin.connected ? `${garmin.displayName} · connected ${timeAgo(garmin.connectedAt)}` : 'Runs, heart rate and recovery'}
            connected={garmin.connected}
          >
            {garmin.connected ? (
              <>
                {garmin.mcpUrl && garmin.mcpToken && <GarminMcpDetails url={garmin.mcpUrl} token={garmin.mcpToken} />}
                <button type="button" className={secondaryButton} disabled={garminAction.busy} onClick={() => void garminAction.run(disconnectGarmin)}>
                  {garminAction.busy ? 'Disconnecting…' : 'Disconnect'}
                </button>
              </>
            ) : (
              <button type="button" className={primaryButton} onClick={() => setOpen('garmin')}>
                Connect
              </button>
            )}
            {garminAction.error && <p className="text-sm font-label text-error">{garminAction.error}</p>}
          </SourceCard>

          <SourceCard
            icon="route"
            name="Strava"
            description={strava.connected ? `${strava.athlete?.name} · connected ${timeAgo(strava.connectedAt)}` : 'Runs and routes'}
            connected={strava.connected}
          >
            {strava.connected ? (
              <button type="button" className={secondaryButton} disabled={stravaAction.busy} onClick={() => void stravaAction.run(disconnectStrava)}>
                {stravaAction.busy ? 'Disconnecting…' : 'Disconnect'}
              </button>
            ) : (
              <button type="button" className={primaryButton} onClick={() => setOpen('strava')}>
                Connect
              </button>
            )}
            {stravaAction.error && <p className="text-sm font-label text-error">{stravaAction.error}</p>}
          </SourceCard>
        </div>
      )}

      {open === 'garmin' && <GarminWizard onClose={closeWizard} />}
      {open === 'strava' && <StravaWizard onClose={closeWizard} returned={stravaReturn} />}
    </Page>
  );
};


