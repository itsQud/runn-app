import { useLocation } from 'react-router-dom';

const TopAppBar = () => {
  const location = useLocation();

  const getTitle = () => {
    switch (location.pathname) {
      case '/':
        return 'Dashboard';
      case '/plan':
        return 'Training Plan';
      case '/insights':
        return 'Athlete Insights';
      case '/devices':
        return 'Devices';
      case '/settings':
        return 'Settings';
      default:
        return 'The Kinetic Editorial';
    }
  };

  return (
    <header className="fixed top-0 right-0 left-0 md:left-64 bg-surface/80 backdrop-blur-md z-40 px-8 py-4 flex justify-between items-center border-b border-surface-container-low">
      <div className="flex items-center space-x-2">
        <h2 className="text-2xl font-black text-blue-800 font-headline tracking-tighter md:hidden block">Kinetic</h2>
        <h2 className="text-2xl font-black text-blue-800 font-headline tracking-tighter hidden md:block">{getTitle()}</h2>
      </div>
      <div className="flex items-center space-x-6">
        <div className="relative hidden lg:block">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-sm">search</span>
          <input
            className="pl-10 pr-4 py-2 bg-surface-container-low border-none rounded-full text-sm focus:ring-1 focus:ring-surface-tint w-64"
            placeholder="Search sessions..."
            type="text"
          />
        </div>
        <div className="flex items-center space-x-4">
          <button className="text-on-surface-variant hover:text-primary transition-opacity" aria-label="Sync">
            <span className="material-symbols-outlined">sync</span>
          </button>
          <button className="text-on-surface-variant hover:text-primary transition-opacity relative" aria-label="Notifications">
            <span className="material-symbols-outlined">notifications</span>
            <span className="absolute top-0 right-0 w-2 h-2 bg-error rounded-full border-2 border-white"></span>
          </button>
          <button className="text-on-surface-variant hover:text-primary transition-opacity" aria-label="Account">
            <span className="material-symbols-outlined">account_circle</span>
          </button>
        </div>
      </div>
    </header>
  );
};

export default TopAppBar;
