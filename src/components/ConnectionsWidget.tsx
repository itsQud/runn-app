import { timeAgo, useIntegrations, type ConnectionStatus } from '../integrations/IntegrationsContext';
import { routeHref } from '../router';

const DOT: Record<ConnectionStatus, string> = {
  connected: 'bg-secondary',
  connecting: 'bg-primary animate-pulse',
  error: 'bg-error',
  disconnected: 'bg-outline-variant',
};

function subtitle(status: ConnectionStatus, connectedAt?: string): string {
  switch (status) {
    case 'connected':
      return `Connected ${timeAgo(connectedAt)}`;
    case 'connecting':
      return 'Connecting…';
    case 'error':
      return 'Connection problem';
    default:
      return 'Not connected';
  }
}

function Row({ icon, name, status, connectedAt }: { icon: string; name: string; status: ConnectionStatus; connectedAt?: string }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-surface flex items-center justify-center">
          <span className="material-symbols-outlined text-on-surface">{icon}</span>
        </div>
        <div>
          <p className="font-label font-semibold text-on-surface">{name}</p>
          <p className="text-xs font-label text-on-surface-variant">{subtitle(status, connectedAt)}</p>
        </div>
      </div>
      <span className={`w-2 h-2 rounded-full ${DOT[status]}`} aria-label={status}></span>
    </div>
  );
}

const ConnectionsWidget = () => {
  const { garmin, strava } = useIntegrations();

  return (
    <div className="space-y-6">
      <h3 className="font-headline text-xl text-on-surface font-medium">Connections</h3>
      <div className="bg-surface-container-low rounded-xl p-6 space-y-6">
        <Row icon="watch" name="Garmin Connect" status={garmin.status} connectedAt={garmin.connectedAt} />
        <Row icon="route" name="Strava" status={strava.status} connectedAt={strava.connectedAt} />
        <div className="pt-4 mt-4 border-t border-outline-variant/15 text-center">
          <a href={routeHref['data-sources']} className="text-primary text-sm font-label hover:text-primary-container transition-colors">
            Manage Data Sources
          </a>
        </div>
      </div>
    </div>
  );
};

export default ConnectionsWidget;
