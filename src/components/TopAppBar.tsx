import { useSession, type SessionRole } from '../session/SessionContext';

const ROLE_LABEL: Record<SessionRole, string> = {
  runner: 'Runner session',
  trainer: 'Trainer session',
};

const ROLE_ICON: Record<SessionRole, string> = {
  runner: 'directions_run',
  trainer: 'sports',
};

const TopAppBar = () => {
  const { role, setRole } = useSession();

  return (
    <header className="flex justify-between items-center w-full px-8 py-4 top-0 sticky z-40 bg-surface/80 backdrop-blur-md">
      <div className="flex flex-1 flex-wrap items-center gap-3">
        <h1 className="md:hidden text-2xl font-black text-primary font-headline tracking-tight">The Kinetic Editorial</h1>
        <span
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full font-label text-sm font-semibold ${
            role === 'runner'
              ? 'bg-primary-fixed text-on-primary-fixed-variant'
              : 'bg-tertiary-fixed text-on-tertiary-fixed-variant'
          }`}
          aria-live="polite"
        >
          <span className="material-symbols-outlined text-base">{ROLE_ICON[role]}</span>
          {ROLE_LABEL[role]}
        </span>
        <div role="group" aria-label="Switch session" className="inline-flex rounded-full bg-surface-container p-0.5 text-xs font-label">
          {(['runner', 'trainer'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRole(r)}
              aria-pressed={role === r}
              className={`px-3 py-1 rounded-full capitalize transition-colors ${
                role === r ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>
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
