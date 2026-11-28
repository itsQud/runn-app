import { AuthProvider, useAuth, useMe } from './auth/AuthContext';
import { IntegrationsProvider } from './integrations/IntegrationsContext';
import { AppShell } from './components/layout/AppShell';
import { EmptyState, Icon, Loading, Page } from './components/ui';
import { btn } from './components/styles';
import { AuthPage } from './pages/AuthPage';
import { RunnerHome } from './pages/runner/RunnerHome';
import { RunnerActivitiesPage, RunnerCalendarPage, RunnerProgressPage } from './pages/runner/RunnerPages';
import { DataSources } from './pages/settings/DataSources';
import { ProfileSettings } from './pages/settings/ProfileSettings';
import { Roster } from './pages/trainer/Roster';
import { RunnerDetail } from './pages/trainer/RunnerDetail';
import { href, useRoute, type Route } from './router';

function NotFound() {
  return (
    <Page>
      <EmptyState icon="explore_off" title="This page doesn’t exist">
        <a href={href.home} className={btn.primary}>
          Go home
        </a>
      </EmptyState>
    </Page>
  );
}

function RunnerRoutes({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <RunnerHome />;
    case 'calendar':
      return <RunnerCalendarPage />;
    case 'activities':
      return <RunnerActivitiesPage />;
    case 'progress':
      return <RunnerProgressPage />;
    case 'data-sources':
      return <DataSources />;
    case 'profile':
      return <ProfileSettings />;
    default:
      return <NotFound />;
  }
}

function TrainerRoutes({ route }: { route: Route }) {
  switch (route.name) {
    case 'home':
      return <Roster />;
    case 'runner':
      return <RunnerDetail key={route.id} id={route.id} tab={route.tab} />;
    case 'profile':
      return <ProfileSettings />;
    default:
      return <NotFound />;
  }
}

function SignedIn() {
  const me = useMe();
  const route = useRoute();
  return (
    <AppShell route={route}>
      {me.role === 'runner' ? (
        <IntegrationsProvider>
          <RunnerRoutes route={route} />
        </IntegrationsProvider>
      ) : (
        <TrainerRoutes route={route} />
      )}
    </AppShell>
  );
}

function Gate() {
  const { status, error, retry } = useAuth();
  if (status === 'loading')
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface">
        <Loading label="Starting Runn…" />
      </div>
    );
  if (status === 'offline')
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface p-6">
        <div className="max-w-md text-center space-y-4">
          <Icon name="cloud_off" className="text-5xl text-on-surface-variant" />
          <p className="font-headline text-xl text-on-surface">Can’t reach the app server</p>
          <p className="text-sm font-body text-on-surface-variant">{error}</p>
          <button type="button" className={btn.primary} onClick={retry}>
            Try again
          </button>
        </div>
      </div>
    );
  if (status === 'signed_out') return <AuthPage />;
  return <SignedIn />;
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
