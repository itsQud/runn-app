import { BrowserRouter, Routes, Route } from 'react-router-dom';
import SideNavBar from './components/SideNavBar';
import TopAppBar from './components/TopAppBar';
import Dashboard from './components/Dashboard';
import Settings from './components/Settings';
import ApproveActivity from './components/ApproveActivity';
import AthleteInsights from './components/AthleteInsights';

function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-surface selection:bg-primary-container selection:text-on-primary-container">
        <SideNavBar />
        <main className="md:ml-64 min-h-screen flex flex-col">
          <TopAppBar />
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/insights" element={<AthleteInsights />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/approve" element={<ApproveActivity />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}

export default App;
