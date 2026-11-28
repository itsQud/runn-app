import SideNavBar from './components/SideNavBar';
import TopAppBar from './components/TopAppBar';
import Dashboard from './components/Dashboard';
import DataSources from './components/DataSources';
import { SessionProvider } from './session/SessionContext';
import { IntegrationsProvider } from './integrations/IntegrationsContext';
import { useRoute } from './router';

function App() {
  const route = useRoute();

  return (
    <SessionProvider>
      <IntegrationsProvider>
        <div className="min-h-screen bg-surface selection:bg-primary-container selection:text-on-primary-container">
          <SideNavBar route={route} />
          <main className="md:ml-64 min-h-screen flex flex-col">
            <TopAppBar />
            {route === 'data-sources' ? <DataSources /> : <Dashboard />}
          </main>
        </div>
      </IntegrationsProvider>
    </SessionProvider>
  );
}

export default App;
