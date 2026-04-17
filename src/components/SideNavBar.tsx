import { NavLink } from 'react-router-dom';

const SideNavBar = () => {
  const navItems = [
    { to: "/", icon: "dashboard", label: "Dashboard" },
    { to: "/plan", icon: "calendar_today", label: "Training Plan" },
    { to: "/insights", icon: "monitoring", label: "Athlete Insights" },
    { to: "/devices", icon: "sensors", label: "Devices" },
    { to: "/settings", icon: "settings", label: "Settings" },
  ];

  return (
    <nav className="hidden md:flex flex-col py-6 fixed left-0 top-0 h-full w-64 border-r-0 bg-slate-50 z-50">
      <div className="px-6 mb-10">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 font-headline">Kinetic Editorial</h1>
        <p className="text-[10px] uppercase tracking-widest text-on-surface-variant font-medium">Elite Performance</p>
      </div>
      <ul className="flex-1 px-4 space-y-1">
        {navItems.map((item) => (
          <li key={item.to}>
            <NavLink
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `flex items-center px-4 py-3 transition-all rounded-xl group ${
                  isActive
                    ? 'text-blue-700 font-semibold border-r-4 border-blue-700 bg-slate-200/30 rounded-l-xl rounded-r-none active'
                    : 'text-slate-500 hover:bg-slate-200/50 rounded-xl'
                }`
              }
            >
              <span
                className="material-symbols-outlined mr-3 transition-all group-[.active]:fill-1"
              >
                {item.icon}
              </span>
              <span className="text-sm font-medium">{item.label}</span>
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="px-4 mt-auto">
        <button className="w-full py-4 bg-gradient-to-br from-primary to-primary-container text-white rounded-full font-headline font-bold text-sm shadow-lg shadow-primary/10 hover:opacity-90 transition-all">
          New Workout
        </button>
        <div className="mt-6 flex items-center px-4 py-3 bg-surface-container-low rounded-xl">
          <img
            alt="Coach Profile"
            className="w-10 h-10 rounded-full object-cover border-2 border-white"
            src="https://lh3.googleusercontent.com/aida-public/AB6AXuAm76FHVzHyCLzO30u8vGkl3Wy9dAfuM82uA9ZL51gQ-47MkFAc-xlfcEDz-JE9bSaWP2-Lgx8wfnvs3m0IttIX7XO_6xVP6JTgIZk8upZCY59P25YN0A31EQtttLgsNAVauo245y5fzOoyB1GAE-yoc_WV6lQrKQhReXvhKVoYobb0tEGoyx8XUTeU2ZwBklLAj6cebEZJauItidBLL5hAG4NRYxlQyktdsXGMyVghGDv8m_YHxEW1YfOcPPwcJYY5Sb5pGJ40N1te"
          />
          <div className="ml-3">
            <p className="text-xs font-bold text-on-surface">Coach Marcus</p>
            <p className="text-[10px] text-on-surface-variant">Lead Strategist</p>
          </div>
        </div>
      </div>
    </nav>
  );
};

export default SideNavBar;
