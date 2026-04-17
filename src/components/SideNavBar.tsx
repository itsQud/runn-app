import { NavLink } from 'react-router-dom';

const SideNavBar = () => {
  const navItems = [
    { name: 'Dashboard', icon: 'dashboard', path: '/' },
    { name: 'Training Plan', icon: 'calendar_today', path: '/plan' },
    { name: 'Athlete Insights', icon: 'monitoring', path: '/insights' },
    { name: 'Devices', icon: 'sensors', path: '/devices' },
    { name: 'Settings', icon: 'settings', path: '/settings' },
  ];

  return (
    <nav className="hidden md:flex flex-col py-6 fixed left-0 top-0 h-full w-64 border-r-0 bg-surface z-50">
      <div className="px-8 mb-10">
        <h1 className="text-xl font-bold tracking-tight text-on-surface font-headline">Kinetic Editorial</h1>
        <p className="text-sm text-on-surface-variant font-body">Elite Performance</p>
      </div>
      <ul className="flex-1 space-y-2 px-4">
        {navItems.map((item) => (
          <li key={item.path}>
            <NavLink
              to={item.path}
              className={({ isActive }) =>
                `flex items-center gap-4 px-4 py-3 rounded-lg transition-all ${
                  isActive
                    ? 'bg-surface-container-low text-primary font-semibold border-r-4 border-primary scale-98 opacity-80'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
                }`
              }
            >
              <span
                className="material-symbols-outlined"
                style={{ fontVariationSettings: item.icon === 'dashboard' || item.icon === 'monitoring' ? "'FILL' 1" : "'FILL' 0" }}
              >
                {item.icon}
              </span>
              <span className="font-label">{item.name}</span>
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="px-6 mt-auto">
        <button className="w-full py-3 px-4 rounded-full bg-gradient-to-br from-primary to-primary-container text-on-primary font-label font-medium shadow-sm hover:shadow-md transition-shadow flex items-center justify-center gap-2 cursor-pointer">
          <span className="material-symbols-outlined text-sm">add</span>
          New Workout
        </button>
      </div>
    </nav>
  );
};

export default SideNavBar;
