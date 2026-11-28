import { useState, type FormEvent, type ReactNode } from 'react';
import { timeAgo, useIntegrations, type ConnectionStatus } from '../integrations/IntegrationsContext';
import { stravaConfigured } from '../integrations/strava';
import { useSession } from '../session/SessionContext';

const STATUS_STYLE: Record<ConnectionStatus, { label: string; className: string }> = {
  connected: { label: 'Connected', className: 'bg-secondary-container text-on-secondary-container' },
  connecting: { label: 'Connecting…', className: 'bg-primary-fixed text-on-primary-fixed-variant' },
  error: { label: 'Error', className: 'bg-error-container text-on-error-container' },
  disconnected: { label: 'Not connected', className: 'bg-surface-container-high text-on-surface-variant' },
};

function StatusPill({ status }: { status: ConnectionStatus }) {
  const { label, className } = STATUS_STYLE[status];
  return <span className={`px-2.5 py-1 rounded-md text-xs font-label font-semibold ${className}`}>{label}</span>;
}

function SourceCard(props: { icon: string; name: string; via: string; status: ConnectionStatus; children: ReactNode }) {
  return (
    <section className="bg-surface-container-lowest rounded-xl p-6 md:p-8 border border-outline-variant/15 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-surface-container flex items-center justify-center text-primary">
            <span className="material-symbols-outlined">{props.icon}</span>
          </div>
          <div>
            <h3 className="font-headline text-xl text-on-surface">{props.name}</h3>
            <p className="text-sm font-label text-on-surface-variant">{props.via}</p>
          </div>
        </div>
        <StatusPill status={props.status} />
      </div>
      {props.children}
    </section>
  );
}

const inputClass =
  'w-full rounded-lg bg-surface-container-low border border-outline-variant/40 px-3 py-2 font-body text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/40';
const primaryButton =
  'px-5 py-2 bg-primary text-on-primary rounded-full font-label text-sm hover:bg-primary-container transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed';
const secondaryButton =
  'px-5 py-2 bg-surface-container-high hover:bg-surface-variant text-on-surface rounded-full font-label text-sm transition-colors';

function GarminCard() {
  const { garmin, connectGarmin, disconnectGarmin } = useIntegrations();
  const [serverUrl, setServerUrl] = useState(garmin.serverUrl ?? 'http://localhost:8000/mcp');
  const [authToken, setAuthToken] = useState('');

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void connectGarmin({ serverUrl: serverUrl.trim(), authToken: authToken.trim() || undefined });
  };

  return (
    <SourceCard icon="watch" name="Garmin Connect" via="Through your Garmin MCP server" status={garmin.status}>
      {garmin.status === 'connected' && garmin.info ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm font-label">
            <div>
              <dt className="text-on-surface-variant">Server</dt>
              <dd className="text-on-surface font-semibold break-all">{garmin.serverUrl}</dd>
            </div>
            <div>
              <dt className="text-on-surface-variant">MCP server</dt>
              <dd className="text-on-surface font-semibold">
                {garmin.info.serverName} {garmin.info.serverVersion}
              </dd>
            </div>
            <div>
              <dt className="text-on-surface-variant">Connected</dt>
              <dd className="text-on-surface font-semibold">{timeAgo(garmin.connectedAt)}</dd>
            </div>
          </dl>
          <div>
            <p className="text-sm font-label text-on-surface-variant mb-2">{garmin.info.tools.length} tools available</p>
            <div className="flex flex-wrap gap-2">
              {garmin.info.tools.map((t) => (
                <code key={t} className="px-2 py-1 rounded-md bg-surface-container text-xs text-on-surface-variant">
                  {t}
                </code>
              ))}
            </div>
          </div>
          <button type="button" onClick={disconnectGarmin} className={secondaryButton}>
            Disconnect
          </button>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          <p className="text-sm font-body text-on-surface-variant leading-relaxed">
            Run a Garmin Connect MCP server with HTTP transport and sign in to Garmin there. Your Garmin password stays on that
            server; this app only connects to its MCP endpoint.
          </p>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">MCP server URL</span>
            <input
              className={inputClass}
              type="url"
              required
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="http://localhost:8000/mcp"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm font-label font-semibold text-on-surface">
              Access token <span className="font-normal text-on-surface-variant">(optional, if the server requires one)</span>
            </span>
            <input
              className={inputClass}
              type="password"
              autoComplete="off"
              value={authToken}
              onChange={(e) => setAuthToken(e.target.value)}
            />
          </label>
          {garmin.status === 'error' && garmin.error && (
            <p role="alert" className="text-sm font-label text-error">
              {garmin.error}
            </p>
          )}
          <button type="submit" className={primaryButton} disabled={garmin.status === 'connecting'}>
            {garmin.status === 'connecting' ? 'Connecting…' : 'Connect Garmin'}
          </button>
        </form>
      )}
    </SourceCard>
  );
}

function StravaCard() {
  const { strava, connectStrava, disconnectStrava } = useIntegrations();

  return (
    <SourceCard icon="route" name="Strava" via="Through Strava sign-in (OAuth)" status={strava.status}>
      {strava.status === 'connected' && strava.athlete ? (
        <div className="space-y-4">
          <p className="text-sm font-label text-on-surface">
            Connected as <span className="font-semibold">{strava.athlete.name}</span> · {timeAgo(strava.connectedAt)}
          </p>
          <button type="button" onClick={disconnectStrava} className={secondaryButton}>
            Disconnect
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm font-body text-on-surface-variant leading-relaxed">
            Sign in with Strava to import your runs. We ask for read access to your activities only.
          </p>
          {!stravaConfigured && (
            <p className="text-sm font-label text-on-surface-variant bg-surface-container-low rounded-lg p-3">
              Strava isn't set up for this app yet. Add <code>VITE_STRAVA_CLIENT_ID</code> and{' '}
              <code>VITE_STRAVA_TOKEN_EXCHANGE_URL</code> to <code>.env.local</code>.
            </p>
          )}
          {strava.status === 'error' && strava.error && (
            <p role="alert" className="text-sm font-label text-error">
              {strava.error}
            </p>
          )}
          <button
            type="button"
            onClick={connectStrava}
            disabled={!stravaConfigured || strava.status === 'connecting'}
            className="px-5 py-2 rounded-full font-label text-sm font-semibold text-white bg-[#fc5200] hover:bg-[#e34a00] transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {strava.status === 'connecting' ? 'Redirecting…' : 'Connect with Strava'}
          </button>
        </div>
      )}
    </SourceCard>
  );
}

const DataSources = () => {
  const { role } = useSession();

  return (
    <div className="flex-1 p-8 md:p-12 space-y-10 max-w-4xl mx-auto w-full">
      <header>
        <p className="text-on-surface-variant font-label text-sm uppercase tracking-widest mb-2">Settings</p>
        <h2 className="font-headline text-4xl font-light text-on-surface tracking-tight">Data Sources</h2>
      </header>

      {role === 'runner' ? (
        <div className="space-y-6">
          <GarminCard />
          <StravaCard />
        </div>
      ) : (
        <div className="bg-surface-container-low rounded-xl p-8 flex items-start gap-4">
          <span className="material-symbols-outlined text-tertiary">info</span>
          <div className="space-y-1">
            <p className="font-headline text-lg text-on-surface">Data sources are managed by runners</p>
            <p className="text-sm font-body text-on-surface-variant">
              Each runner connects their own Garmin and Strava accounts. Their synced activities appear in your athlete views.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default DataSources;
