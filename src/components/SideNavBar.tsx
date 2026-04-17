const SideNavBar = () => {
  return (
    <nav className="hidden md:flex flex-col py-6 fixed left-0 top-0 h-full w-64 border-r-0 bg-surface z-50">
      <div className="px-8 mb-10">
        <h1 className="text-xl font-bold tracking-tight text-on-surface font-headline">Kinetic Editorial</h1>
        <p className="text-sm text-on-surface-variant font-body">Elite Performance</p>
      </div>
      <ul className="flex-1 space-y-2 px-4">
        <li>
          <a className="flex items-center gap-4 px-4 py-3 rounded-lg bg-surface-container-low text-primary font-semibold border-r-4 border-primary transition-all scale-98 opacity-80" href="#">
            <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>dashboard</span>
            <span className="font-label">Dashboard</span>
          </a>
        </li>
        <li>
          <a className="flex items-center gap-4 px-4 py-3 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors" href="#">
            <span className="material-symbols-outlined">calendar_today</span>
            <span className="font-label">Training Plan</span>
          </a>
        </li>
        <li>
          <a className="flex items-center gap-4 px-4 py-3 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors" href="#">
            <span className="material-symbols-outlined">monitoring</span>
            <span className="font-label">Athlete Insights</span>
          </a>
        </li>
        <li>
          <a className="flex items-center gap-4 px-4 py-3 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors" href="#">
            <span className="material-symbols-outlined">sensors</span>
            <span className="font-label">Devices</span>
          </a>
        </li>
        <li>
          <a className="flex items-center gap-4 px-4 py-3 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-colors" href="#">
            <span className="material-symbols-outlined">settings</span>
            <span className="font-label">Settings</span>
          </a>
        </li>
      </ul>
      <div className="px-6 mt-auto">
        <button className="w-full py-3 px-4 rounded-full bg-gradient-to-br from-primary to-primary-container text-on-primary font-label font-medium shadow-sm hover:shadow-md transition-shadow flex items-center justify-center gap-2">
          <span className="material-symbols-outlined text-sm">add</span>
          New Workout
        </button>
      </div>
    </nav>
  );
};

export default SideNavBar;
