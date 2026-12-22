import { useEffect, useState, type ReactNode } from 'react';
import { timeAgo, useIntegrations } from '../../integrations/IntegrationsContext';
import { StravaWizard } from '../../components/wizard/StravaWizard';
import { OuraWizard } from '../../components/wizard/OuraWizard';
import { primaryButton, secondaryButton } from '../../components/wizard/Wizard';
import { Icon, Page, PageHeader } from '../../components/ui';
import { SettingsTabs } from './SettingsTabs';
import { t, tn } from '../../i18n/i18n';
import { CalendarFeedCard } from '../../components/runner/CalendarFeedCard';

function StatusPill({ connected, legacy }: { connected: boolean; legacy?: boolean }) {
  if(connected&&legacy) return <span className="px-2.5 py-1 rounded-md text-xs bg-surface-container-high font-semibold">{t('Legacy connection')}</span>;
  return connected ? (
    <span className="px-2.5 py-1 rounded-md text-xs font-label font-semibold bg-secondary-container text-on-secondary-container">{t('Connected')}</span>
  ) : (
    <span className="px-2.5 py-1 rounded-md text-xs font-label font-semibold bg-surface-container-high text-on-surface-variant">{t('Not connected')}</span>
  );
}

function SourceCard(props: { icon: string; name: string; description: string; connected: boolean; legacy?:boolean; children: ReactNode }) {
  return (
    <section className="bg-surface-container-lowest rounded-xl p-6 md:p-8 border border-outline-variant/15 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-surface-container flex items-center justify-center text-primary">
            <Icon name={props.icon} />
          </div>
          <div>
            <h3 className="font-headline text-xl text-on-surface">{props.name}</h3>
            <p className="text-sm font-label text-on-surface-variant">{props.description}</p>
          </div>
        </div>
        <StatusPill connected={props.connected} legacy={props.legacy} />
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

/** Lists the tools our Garmin MCP server offers, not proving the provider returned any records. */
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
      .catch(() => !cancelled && setError(t('Could not load the MCP client.')));
    return () => {
      cancelled = true;
    };
  }, [url, token]);

  return (
    <details className="rounded-lg bg-surface-container-low p-4 text-sm font-label">
      <summary className="cursor-pointer text-on-surface font-semibold">
        {t('MCP connection')} {tools ? `· ${tn(tools.length, '{n} tool', '{n} tools')}` : error ? `· ${t('problem')}` : `· ${t('checking…')}`}
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-on-surface-variant font-body">{t('Use these to add your Garmin data to Claude or another MCP app.')}</p>
        <div>
          <p className="text-on-surface-variant">{t('Server URL')}</p>
          <code className="text-on-surface break-all">{url}</code>
        </div>
        <div>
          <p className="text-on-surface-variant">{t('Token')}</p>
          <div className="flex items-center gap-3">
            <code className="text-on-surface break-all">{showToken ? token : '••••••••••••••••'}</code>
            <button type="button" className="text-primary font-semibold hover:underline" onClick={() => setShowToken((s) => !s)}>
              {showToken ? t('Hide') : t('Show')}
            </button>
            <button type="button" className="text-primary font-semibold hover:underline" onClick={() => void navigator.clipboard.writeText(token)}>
              {t('Copy')}
            </button>
          </div>
        </div>
        {tools && (
          <div className="flex flex-wrap gap-2">
            {tools.map((tool) => (
              <code key={tool} className="px-2 py-1 rounded-md bg-surface-container text-xs text-on-surface-variant">
                {tool}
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
  const { loading, loadError, garmin, strava, suunto, startSuuntoSignIn, disconnectSuunto, suuntoReturn, clearSuuntoReturn, whoop, disconnectGarmin, disconnectStrava, stravaReturn, clearStravaReturn, whoopReturn, clearWhoopReturn, startWhoopSignIn, disconnectWhoop, oura, ouraReturn, clearOuraReturn, startOuraSignIn, disconnectOura } =
    useIntegrations();
  const [open, setOpen] = useState<'strava' | 'oura' | null>(stravaReturn ? 'strava' : ouraReturn ? 'oura' : null);
  const garminAction = useAsyncAction();
  const stravaAction = useAsyncAction();
  const suuntoAction = useAsyncAction();
  const suuntoNotice =
    suuntoReturn === 'connected'
      ? t('Suunto is connected. Your workouts, sleep and recovery are being imported.')
      : suuntoReturn === 'denied'
        ? t('Suunto access was not allowed.')
        : suuntoReturn === 'expired'
          ? t('The Suunto sign-in took too long. Please try again.')
          : suuntoReturn === 'error'
            ? t('Suunto could not be connected. Please try again.')
            : undefined;
  const whoopAction = useAsyncAction();
  const ouraAction = useAsyncAction();
  const whoopNote: Record<NonNullable<typeof whoopReturn>, string> = {
    connected: t('WHOOP is connected. Your workouts, sleep and recovery are being imported.'),
    denied: t('WHOOP access was not allowed, so nothing was connected.'),
    expired: t('The WHOOP sign-in took too long. Please try again.'),
    error: t('WHOOP could not be connected. Please try again.'),
  };

  const closeWizard = () => {
    setOpen(null);
    clearStravaReturn();
    clearOuraReturn();
  };

  return (
    <Page>
      <PageHeader eyebrow={t('Settings')} title={t('Data sources')} subtitle={t('Connect once; new runs are imported automatically and matched to your plan.')} />
      <SettingsTabs active="data-sources" />

      {loadError ? (
        <p role="alert" className="text-sm font-label text-on-error-container bg-error-container rounded-lg p-4">
          {loadError}
        </p>
      ) : loading ? (
        <p className="text-sm font-label text-on-surface-variant">{t('Loading…')}</p>
      ) : (
        <div className="space-y-6">
          <SourceCard
            icon="watch"
            name="Garmin Connect"
            description={garmin.connected ? `${garmin.displayName} · ${t('connected {ago}', { ago: timeAgo(garmin.connectedAt) })}` : t('Runs, heart rate and recovery')}
            connected={garmin.connected}
            legacy
          >
            <div className="space-y-2 rounded-lg bg-surface-container-low p-4 text-sm">
              <p>{t('Saved Garmin runs are used only after you give explicit consent.')}</p>
              {Boolean(garmin.storedRuns) && <p>{t('Stored Garmin runs: {count}', {count:garmin.storedRuns??0})} · {garmin.firstRunDate} – {garmin.lastRunDate}</p>}
              {garmin.lastAttempt === 'not-authorized' && <p>{t('Garmin did not authorize the last activity request.')}</p>}
              {garmin.lastAttempt === 'rate-limited' && <p>{t('Garmin rate-limited the last activity request.')}</p>}
              {garmin.lastAttempt === 'failed' && <p>{t('The last Garmin activity request failed.')}</p>}
            </div>
            {garmin.connected ? (
              <>
                {garmin.mcpUrl && garmin.mcpToken && <GarminMcpDetails url={garmin.mcpUrl} token={garmin.mcpToken} />}
                <button type="button" className={secondaryButton} disabled={garminAction.busy} onClick={() => void garminAction.run(disconnectGarmin)}>
                  {garminAction.busy ? t('Disconnecting…') : t('Disconnect')}
                </button>
              </>
            ) : null}
            {garminAction.error && <p className="text-sm font-label text-error">{garminAction.error}</p>}
          </SourceCard>

          <SourceCard
            icon="route"
            name="Strava"
            description={strava.connected ? `${strava.athlete?.name} · ${t('connected {ago}', { ago: timeAgo(strava.connectedAt) })}` : t('Runs and routes')}
            connected={strava.connected}
          >
            {strava.connected ? (
              <button type="button" className={secondaryButton} disabled={stravaAction.busy} onClick={() => void stravaAction.run(disconnectStrava)}>
                {stravaAction.busy ? t('Disconnecting…') : t('Disconnect')}
              </button>
            ) : (
              <button type="button" className={primaryButton} onClick={() => setOpen('strava')}>
                {t('Connect')}
              </button>
            )}
            {stravaAction.error && <p className="text-sm font-label text-error">{stravaAction.error}</p>}
          </SourceCard>

          <SourceCard
            icon="ecg_heart"
            name="WHOOP"
            description={whoop.connected ? `${whoop.user?.name ?? 'WHOOP'} · ${t('connected {ago}', { ago: timeAgo(whoop.connectedAt) })}` : t('Sleep, recovery, HRV, strain and workouts')}
            connected={whoop.connected}
          >
            {whoopReturn && (
              <p role="status" className={`text-sm font-label ${whoopReturn === 'connected' ? 'text-on-surface-variant' : 'text-error'}`}>
                {whoopNote[whoopReturn]}{' '}
                <button type="button" className="text-primary font-semibold hover:underline" onClick={clearWhoopReturn}>
                  {t('Close')}
                </button>
              </p>
            )}
            {whoop.connected ? (
              <button type="button" className={secondaryButton} disabled={whoopAction.busy} onClick={() => void whoopAction.run(disconnectWhoop)}>
                {whoopAction.busy ? t('Disconnecting…') : t('Disconnect')}
              </button>
            ) : whoop.configured ? (
              <button type="button" className={primaryButton} disabled={whoopAction.busy} onClick={() => void whoopAction.run(startWhoopSignIn)}>
                {whoopAction.busy ? t('Opening WHOOP…') : t('Connect')}
              </button>
            ) : (
              <p className="text-sm font-label text-on-surface-variant">{t('WHOOP is not available yet: the app administrator still has to set it up.')}</p>
            )}
            {whoopAction.error && <p className="text-sm font-label text-error">{whoopAction.error}</p>}
          </SourceCard>

          <SourceCard
            icon="radio_button_unchecked"
            name="Oura Ring"
            description={
              oura.connected
                ? `${oura.email ? `${oura.email} · ` : ''}${t('connected {ago}', { ago: timeAgo(oura.connectedAt) })}`
                : t('Sleep, HRV, readiness and workouts')
            }
            connected={oura.connected}
          >
            {oura.connected ? (
              <button type="button" className={secondaryButton} disabled={ouraAction.busy} onClick={() => void ouraAction.run(disconnectOura)}>
                {ouraAction.busy ? t('Disconnecting…') : t('Disconnect')}
              </button>
            ) : oura.configured ? (
              <>
                <p className="text-sm font-body text-on-surface-variant">{t('You sign in with your Oura account on Oura’s page and allow access. Your password never reaches Runn.')}</p>
                <button type="button" className={primaryButton} disabled={ouraAction.busy} onClick={() => void ouraAction.run(startOuraSignIn)}>
                  {ouraAction.busy ? t('Opening Oura…') : t('Connect')}
                </button>
              </>
            ) : oura.canSetUp ? (
              <button type="button" className={primaryButton} onClick={() => setOpen('oura')}>
                {t('Set up Oura')}
              </button>
            ) : (
              <p className="text-sm font-label text-on-surface-variant">{t('Oura is not available yet: the app administrator still has to set it up.')}</p>
            )}
            {ouraAction.error && <p className="text-sm font-label text-error">{ouraAction.error}</p>}
          </SourceCard>

          <SourceCard
            icon="watch"
            name="Suunto"
            description={
              suunto.connected ? `${suunto.username} · ${t('connected {ago}', { ago: timeAgo(suunto.connectedAt) })}` : t('Runs, heart rate, sleep and recovery')
            }
            connected={suunto.connected}
          >
            {suuntoNotice && (
              <p role="status" className={`text-sm font-label ${suuntoReturn === 'connected' ? 'text-on-surface' : 'text-error'}`}>
                {suuntoNotice}{' '}
                <button type="button" className="text-primary font-semibold hover:underline" onClick={clearSuuntoReturn}>
                  {t('OK')}
                </button>
              </p>
            )}
            {suunto.connected ? (
              <button type="button" className={secondaryButton} disabled={suuntoAction.busy} onClick={() => void suuntoAction.run(disconnectSuunto)}>
                {suuntoAction.busy ? t('Disconnecting…') : t('Disconnect')}
              </button>
            ) : suunto.configured ? (
              <>
                <p className="text-sm font-body text-on-surface-variant">{t('You sign in on Suunto’s site and allow Runn to read your workouts and sleep. Your password never reaches Runn.')}</p>
                <button type="button" className={primaryButton} disabled={suuntoAction.busy} onClick={() => void suuntoAction.run(startSuuntoSignIn)}>
                  {suuntoAction.busy ? t('Opening Suunto…') : t('Connect')}
                </button>
              </>
            ) : (
              <p className="text-sm font-body text-on-surface-variant">{t('Suunto is coming soon: the app is waiting for its Suunto partner access.')}</p>
            )}
            {suuntoAction.error && <p className="text-sm font-label text-error">{suuntoAction.error}</p>}
          </SourceCard>

          <CalendarFeedCard />
        </div>
      )}

      {open === 'strava' && <StravaWizard onClose={closeWizard} returned={stravaReturn} />}
      {open === 'oura' && <OuraWizard onClose={closeWizard} returned={ouraReturn} />}
    </Page>
  );
};


