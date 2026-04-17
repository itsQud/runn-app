const TopAppBar = () => {
  return (
    <header className="flex justify-between items-center w-full px-8 py-4 top-0 sticky z-40 bg-surface/80 backdrop-blur-md">
      <div className="md:hidden">
        <h1 className="text-2xl font-black text-primary font-headline tracking-tight">The Kinetic Editorial</h1>
      </div>
      <div className="hidden md:block flex-1"></div>
      <div className="flex items-center gap-6 text-primary">
        <button aria-label="Sync" className="hover:text-primary-container transition-opacity">
          <span className="material-symbols-outlined">sync</span>
        </button>
        <button aria-label="Notifications" className="hover:text-primary-container transition-opacity">
          <span className="material-symbols-outlined">notifications</span>
        </button>
        <button aria-label="Account" className="hover:text-primary-container transition-opacity">
          <span className="material-symbols-outlined">account_circle</span>
        </button>
      </div>
    </header>
  );
};

export default TopAppBar;
