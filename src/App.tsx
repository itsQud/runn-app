import SideNavBar from './components/SideNavBar';
import TopAppBar from './components/TopAppBar';
import Dashboard from './components/Dashboard';

function App() {
  return (
    <div className="min-h-screen bg-surface selection:bg-primary-container selection:text-on-primary-container">
      <SideNavBar />
      <main className="md:ml-64 min-h-screen flex flex-col">
        <TopAppBar />
        <Dashboard />
      </main>
    </div>
  );
}

export default App;
