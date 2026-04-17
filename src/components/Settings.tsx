const Settings = () => {
  return (
    <div className="flex-1 px-4 sm:px-8 lg:px-12 py-8 max-w-6xl mx-auto w-full">
      <div className="mb-12">
        <h1 className="text-4xl font-headline font-bold text-on-surface mb-3 tracking-tight">Connections & Settings</h1>
        <p className="text-base font-body text-on-surface-variant max-w-2xl leading-relaxed">
          Manage the flow of your performance data. We pull your raw metrics directly from these platforms to synthesize your elite editorial insights. Approval is required to ensure data privacy and synchronization accuracy.
        </p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Strava Card */}
        <div className="bg-surface-container-lowest rounded-xl p-8 relative overflow-hidden flex flex-col">
          {/* Decorative subtle gradient glow */}
          <div className="absolute -top-24 -right-24 w-64 h-64 bg-[#fc4c02]/5 rounded-full blur-3xl pointer-events-none"></div>
          <div className="flex justify-between items-start mb-8 relative z-10">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl bg-[#fc4c02]/10 flex items-center justify-center">
                <svg className="w-8 h-8 text-[#fc4c02]" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M15.387 17.944l-2.089-4.116h-3.065L15.387 24l5.15-10.172h-3.066m-7.008-5.599l2.836 5.598h4.172L10.463 0l-7 13.828h4.169"></path>
                </svg>
              </div>
              <div>
                <h3 className="text-xl font-headline font-semibold text-on-surface">Strava</h3>
                <div className="flex items-center gap-2 mt-1">
                  <span className="w-2 h-2 rounded-full bg-secondary"></span>
                  <span className="text-sm font-label text-on-surface-variant">Connected</span>
                </div>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs font-label text-on-surface-variant mb-1 uppercase tracking-wider">Last Sync</p>
              <p className="text-sm font-body font-medium text-on-surface">Today, 08:42 AM</p>
            </div>
          </div>
          <div className="bg-surface-container-low rounded-lg p-5 mb-8 flex-1">
            <h4 className="text-sm font-headline font-medium text-on-surface mb-2">Data Synced</h4>
            <ul className="space-y-2 text-sm font-body text-on-surface-variant">
              <li className="flex items-center gap-2"><span className="material-symbols-outlined text-secondary text-sm">check_circle</span> GPS Routes & Elevation</li>
              <li className="flex items-center gap-2"><span className="material-symbols-outlined text-secondary text-sm">check_circle</span> Heart Rate & Power Data</li>
              <li className="flex items-center gap-2"><span className="material-symbols-outlined text-secondary text-sm">check_circle</span> Cadence & Stride Length</li>
            </ul>
          </div>
          <div className="flex items-center gap-4 mt-auto">
            <button className="flex-1 py-3 px-6 bg-surface-container-highest text-on-primary-fixed-variant rounded-full font-label text-sm font-semibold hover:bg-surface-dim transition-colors cursor-pointer">
              Manage Permissions
            </button>
            <button className="flex-1 py-3 px-6 bg-gradient-to-br from-primary to-primary-container text-on-primary rounded-full font-label text-sm font-semibold hover:opacity-90 transition-opacity shadow-[0_8px_32px_-8px_rgba(25,28,33,0.15)] flex justify-center items-center gap-2 cursor-pointer">
              <span className="material-symbols-outlined text-sm">sync</span>
              Sync Now
            </button>
          </div>
        </div>
        {/* Garmin Card */}
        <div className="bg-surface-container-lowest rounded-xl p-8 relative overflow-hidden flex flex-col">
          <div className="absolute -top-24 -right-24 w-64 h-64 bg-slate-400/5 rounded-full blur-3xl pointer-events-none"></div>
          <div className="flex justify-between items-start mb-8 relative z-10">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-xl bg-surface-container-high flex items-center justify-center">
                <svg className="w-8 h-8 text-on-surface" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 0L0 6v12l12 6 12-6V6L12 0zm7.5 16.5l-7.5 3.75-7.5-3.75v-9L12 3.75l7.5 3.75v9z"></path>
                  <path d="M12 15l-4.5-2.25v-3L12 12l4.5-2.25v3z"></path>
                </svg>
              </div>
              <div>
                <h3 className="text-xl font-headline font-semibold text-on-surface">Garmin Connect</h3>
                <div className="flex items-center gap-2 mt-1">
                  <span className="w-2 h-2 rounded-full bg-outline-variant"></span>
                  <span className="text-sm font-label text-on-surface-variant">Disconnected</span>
                </div>
              </div>
            </div>
          </div>
          <div className="bg-surface-container-low rounded-lg p-5 mb-8 flex-1 border border-outline-variant/15">
            <h4 className="text-sm font-headline font-medium text-on-surface mb-2">Why Connect?</h4>
            <p className="text-sm font-body text-on-surface-variant leading-relaxed">
              Connecting Garmin allows us to pull high-fidelity daily health metrics, including HRV, sleep stages, and recovery scores, to build a complete picture of your readiness.
            </p>
          </div>
          <div className="flex items-center gap-4 mt-auto">
            <button className="w-full py-3 px-6 bg-surface-container-highest text-on-primary-fixed-variant rounded-full font-label text-sm font-semibold hover:bg-surface-dim transition-colors flex justify-center items-center gap-2 cursor-pointer">
              <span className="material-symbols-outlined text-sm">link</span>
              Connect Garmin
            </button>
          </div>
        </div>
      </div>
      {/* Secondary Settings Section */}
      <div className="mt-16">
        <h3 className="text-xl font-headline font-semibold text-on-surface mb-6">Data Preferences</h3>
        <div className="bg-surface-container-lowest rounded-xl p-6 divide-y divide-surface-container-low">
          <div className="py-4 first:pt-0 last:pb-0 flex items-center justify-between">
            <div>
              <h4 className="text-base font-headline font-medium text-on-surface">Auto-Sync on App Open</h4>
              <p className="text-sm font-body text-on-surface-variant mt-1">Automatically pull new data when you open Kinetic.</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input checked readOnly className="sr-only peer" type="checkbox" value="" />
              <div className="w-11 h-6 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
            </label>
          </div>
          <div className="py-4 first:pt-0 last:pb-0 flex items-center justify-between">
            <div>
              <h4 className="text-base font-headline font-medium text-on-surface">Include Commute Runs</h4>
              <p className="text-sm font-body text-on-surface-variant mt-1">Import runs tagged as 'Commute' from Strava.</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input className="sr-only peer" type="checkbox" value="" />
              <div className="w-11 h-6 bg-surface-variant peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Settings;
