import { useState } from 'react';
import { routeHref, type Route } from '../router';
import { useSession } from '../session/SessionContext';

const linkBase = 'flex items-center gap-4 px-4 py-3 rounded-lg transition-colors';
const linkActive = 'bg-surface-container-low text-primary font-semibold border-r-4 border-primary';
const linkIdle = 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low';

function NavIcon({ name, filled }: { name: string; filled?: boolean }) {
  return (
    <span className="material-symbols-outlined" style={filled ? { fontVariationSettings: "'FILL' 1" } : undefined}>
      {name}
    </span>
  );
}

const SideNavBar = ({ route }: { route: Route }) => {
  const { role } = useSession();
  const inSettings = route === 'data-sources';
  const [settingsOpen, setSettingsOpen] = useState(inSettings);
  const showSettingsMenu = settingsOpen || inSettings;

  return (
    <nav className="hidden md:flex flex-col py-6 fixed left-0 top-0 h-full w-64 border-r-0 bg-surface z-50">
      <div className="px-8 mb-10">
        <h1 className="text-xl font-bold tracking-tight text-on-surface font-headline">Kinetic Editorial</h1>
        <p className="text-sm text-on-surface-variant font-body">Elite Performance</p>
      </div>
      <ul className="flex-1 space-y-2 px-4">
        <li>
          <a
            className={`${linkBase} ${route === 'dashboard' ? linkActive : linkIdle}`}
            href={routeHref.dashboard}
            aria-current={route === 'dashboard' ? 'page' : undefined}
          >
            <NavIcon name="dashboard" filled={route === 'dashboard'} />
            <span className="font-label">Dashboard</span>
          </a>
        </li>
        <li>
          <a className={`${linkBase} ${linkIdle}`} href="#">
            <NavIcon name="calendar_today" />
            <span className="font-label">Training Plan</span>
          </a>
        </li>
        <li>
          <a className={`${linkBase} ${linkIdle}`} href="#">
            <NavIcon name="monitoring" />
            <span className="font-label">Athlete Insights</span>
          </a>
        </li>
        <li>
          <a className={`${linkBase} ${linkIdle}`} href="#">
            <NavIcon name="sensors" />
            <span className="font-label">Devices</span>
          </a>
        </li>
        <li>
          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-expanded={showSettingsMenu}
            className={`${linkBase} w-full ${inSettings ? 'text-primary font-semibold' : linkIdle}`}
          >
            <NavIcon name="settings" filled={inSettings} />
            <span className="font-label flex-1 text-left">Settings</span>
            <span className="material-symbols-outlined text-base">{showSettingsMenu ? 'expand_less' : 'expand_more'}</span>
          </button>
          {showSettingsMenu && (
            <ul className="mt-1 ml-8 space-y-1">
              {role === 'runner' ? (
                <li>
                  <a
                    href={routeHref['data-sources']}
                    aria-current={route === 'data-sources' ? 'page' : undefined}
                    className={`flex items-center gap-3 px-4 py-2 rounded-lg text-sm font-label transition-colors ${
                      route === 'data-sources' ? linkActive : linkIdle
                    }`}
                  >
                    <span className="material-symbols-outlined text-base">hub</span>
                    Data Sources
                  </a>
                </li>
              ) : (
                <li className="px-4 py-2 text-xs font-label text-on-surface-variant">No trainer settings yet</li>
              )}
            </ul>
          )}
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
