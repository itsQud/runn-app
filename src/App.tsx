import { Routes, Route } from 'react-router-dom';
import SideNavBar from './components/SideNavBar';
import TopAppBar from './components/TopAppBar';
import Dashboard from './components/Dashboard';
import TrainingPlan from './components/TrainingPlan';

function App() {
  return (
    <div className="min-h-screen bg-surface selection:bg-primary-container selection:text-on-primary-container font-body">
      <SideNavBar />
      <main className="md:ml-64 min-h-screen flex flex-col">
        <TopAppBar />
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/plan" element={<TrainingPlan />} />
          <Route path="/insights" element={<div className="pt-24 px-8">Athlete Insights (Placeholder)</div>} />
          <Route path="/devices" element={<div className="pt-24 px-8">Devices (Placeholder)</div>} />
          <Route path="/settings" element={<div className="pt-24 px-8">Settings (Placeholder)</div>} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
