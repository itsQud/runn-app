import { Link } from 'react-router-dom';

const Dashboard = () => {
  return (
    <div className="flex-1 p-8 md:p-12 space-y-16 max-w-7xl mx-auto w-full">
      {/* Hero / Date Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-on-surface-variant font-label text-sm uppercase tracking-widest mb-2">Training Block: Base Phase</p>
          <h2 className="font-headline text-5xl font-light text-on-surface tracking-tight">
            Thursday, <span className="font-semibold text-primary">Oct 24</span>
          </h2>
        </div>
      </section>

      {/* Training Week Timeline */}
      <section className="space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="font-headline text-xl text-on-surface font-medium">Training Week</h3>
          <button className="text-primary font-label text-sm hover:underline flex items-center gap-1 cursor-pointer">
            Full Plan <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </button>
        </div>
        <div className="flex gap-6 overflow-x-auto pb-8 pt-4 -mx-4 px-4 md:mx-0 md:px-0 snap-x">
          {/* Day -2 (Completed) */}
          <div className="flex-shrink-0 w-64 snap-center">
            <div className="bg-surface-container-low rounded-xl p-6 h-full flex flex-col opacity-70">
              <div className="flex justify-between items-start mb-4">
                <p className="font-label text-sm text-on-surface-variant">Tue 22</p>
                <span className="material-symbols-outlined text-secondary">check_circle</span>
              </div>
              <h4 className="font-headline text-lg mb-1">Easy Aerobic</h4>
              <p className="font-label text-on-surface-variant text-sm mb-6">45 min</p>
              <div className="mt-auto">
                <p className="text-xs text-on-surface-variant font-label">Actual: 47m 12s</p>
              </div>
            </div>
          </div>
          {/* Day -1 (Completed) */}
          <div className="flex-shrink-0 w-64 snap-center">
            <div className="bg-surface-container-low rounded-xl p-6 h-full flex flex-col opacity-70">
              <div className="flex justify-between items-start mb-4">
                <p className="font-label text-sm text-on-surface-variant">Wed 23</p>
                <span className="material-symbols-outlined text-secondary">check_circle</span>
              </div>
              <h4 className="font-headline text-lg mb-1">Threshold Intervals</h4>
              <p className="font-label text-on-surface-variant text-sm mb-6">6 x 1k @ T-Pace</p>
              <div className="mt-auto">
                <p className="text-xs text-on-surface-variant font-label">Actual: 10.2 mi total</p>
              </div>
            </div>
          </div>
          {/* TODAY (Active / Focus) */}
          <div className="flex-shrink-0 w-72 snap-center relative">
            <div className="absolute inset-0 bg-primary/5 rounded-xl blur-xl transform translate-y-2"></div>
            <div className="bg-surface-container-lowest rounded-xl p-6 h-full flex flex-col relative z-10 border border-outline-variant/15">
              <div className="flex justify-between items-start mb-4">
                <p className="font-label text-sm text-primary font-semibold">Today</p>
                <span className="px-2 py-1 bg-secondary-container text-on-secondary-container rounded-md text-xs font-label">Rest Day</span>
              </div>
              <h4 className="font-headline text-2xl text-on-surface mb-2">Active Recovery</h4>
              <p className="font-label text-on-surface-variant text-sm mb-8 leading-relaxed">
                Focus on mobility and light stretching. Keep heart rate below Zone 1 if cross-training.
              </p>
              <div className="mt-auto">
                <button className="w-full py-2 bg-surface-container-high hover:bg-surface-variant text-on-surface rounded-full font-label text-sm transition-colors cursor-pointer">
                  Log Cross-Training
                </button>
              </div>
            </div>
          </div>
          {/* Day +1 (Planned) */}
          <div className="flex-shrink-0 w-64 snap-center">
            <div className="bg-surface-container-low rounded-xl p-6 h-full flex flex-col">
              <div className="flex justify-between items-start mb-4">
                <p className="font-label text-sm text-tertiary">Fri 25</p>
                <span className="material-symbols-outlined text-tertiary-container text-sm">schedule</span>
              </div>
              <h4 className="font-headline text-lg mb-1">Long Run Preview</h4>
              <p className="font-label text-on-surface-variant text-sm mb-6">14 Miles</p>
              <div className="mt-auto">
                <p className="text-xs text-tertiary font-label">Target Pace: 8:15/mi</p>
              </div>
            </div>
          </div>
          {/* Day +2 (Planned) */}
          <div className="flex-shrink-0 w-64 snap-center">
            <div className="bg-surface-container-low rounded-xl p-6 h-full flex flex-col">
              <div className="flex justify-between items-start mb-4">
                <p className="font-label text-sm text-tertiary">Sat 26</p>
              </div>
              <h4 className="font-headline text-lg mb-1">Shakeout</h4>
              <p className="font-label text-on-surface-variant text-sm mb-6">20 min Easy</p>
            </div>
          </div>
        </div>
      </section>

      {/* Lower Grid: Action Center & Connections */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Action Center */}
        <div className="lg:col-span-2 space-y-6">
          <h3 className="font-headline text-xl text-on-surface font-medium">Needs Approval</h3>
          <div className="space-y-4">
            {/* Activity Item 1 */}
            <div className="bg-surface-container-lowest rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-surface-container flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined">directions_run</span>
                </div>
                <div>
                  <p className="text-xs text-on-surface-variant font-label mb-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[10px]">watch</span> Garmin Fenix 7
                  </p>
                  <h4 className="font-headline text-lg text-on-surface">Morning Threshold</h4>
                  <div className="flex items-center gap-3 text-sm font-label text-on-surface-variant mt-1">
                    <span>10.2 mi</span>
                    <span className="w-1 h-1 rounded-full bg-outline-variant"></span>
                    <span>7:14 /mi</span>
                    <span className="w-1 h-1 rounded-full bg-outline-variant"></span>
                    <span>1:13:45</span>
                  </div>
                </div>
              </div>
              <div className="flex gap-2 w-full sm:w-auto mt-4 sm:mt-0">
                <button className="flex-1 sm:flex-none px-4 py-2 bg-surface-container-high hover:bg-surface-variant text-on-surface rounded-full font-label text-sm transition-colors cursor-pointer">
                  Edit
                </button>
                <Link to="/approve" className="flex-1 sm:flex-none px-4 py-2 bg-primary text-on-primary rounded-full font-label text-sm hover:bg-primary-container transition-colors shadow-sm flex items-center justify-center">
                  Approve
                </Link>
              </div>
            </div>
            {/* Activity Item 2 */}
            <div className="bg-surface-container-lowest rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-surface-container flex items-center justify-center text-primary">
                  <span className="material-symbols-outlined">directions_walk</span>
                </div>
                <div>
                  <p className="text-xs text-on-surface-variant font-label mb-1 flex items-center gap-1">
                    <span className="material-symbols-outlined text-[10px]">smartphone</span> Strava
                  </p>
                  <h4 className="font-headline text-lg text-on-surface">Evening Walk</h4>
                  <div className="flex items-center gap-3 text-sm font-label text-on-surface-variant mt-1">
                    <span>2.1 mi</span>
                    <span className="w-1 h-1 rounded-full bg-outline-variant"></span>
                    <span>18:30 /mi</span>
                  </div>
                </div>
              </div>
              <div className="flex gap-2 w-full sm:w-auto mt-4 sm:mt-0">
                <button className="flex-1 sm:flex-none px-4 py-2 bg-surface-container-high hover:bg-surface-variant text-on-surface rounded-full font-label text-sm transition-colors cursor-pointer">
                  Edit
                </button>
                <Link to="/approve" className="flex-1 sm:flex-none px-4 py-2 bg-primary text-on-primary rounded-full font-label text-sm hover:bg-primary-container transition-colors shadow-sm flex items-center justify-center">
                  Approve
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Connections Widget */}
        <div className="space-y-6">
          <h3 className="font-headline text-xl text-on-surface font-medium">Connections</h3>
          <div className="bg-surface-container-low rounded-xl p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-surface flex items-center justify-center">
                  <span className="material-symbols-outlined text-on-surface">watch</span>
                </div>
                <div>
                  <p className="font-label font-semibold text-on-surface">Garmin Connect</p>
                  <p className="text-xs font-label text-on-surface-variant">Last sync: 2h ago</p>
                </div>
              </div>
              <span className="w-2 h-2 rounded-full bg-secondary"></span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-surface flex items-center justify-center">
                  <span className="material-symbols-outlined text-on-surface">route</span>
                </div>
                <div>
                  <p className="font-label font-semibold text-on-surface">Strava</p>
                  <p className="text-xs font-label text-on-surface-variant">Last sync: 2h ago</p>
                </div>
              </div>
              <span className="w-2 h-2 rounded-full bg-secondary"></span>
            </div>
            <div className="pt-4 mt-4 border-t border-outline-variant/15 text-center">
              <Link to="/settings" className="text-primary text-sm font-label hover:text-primary-container transition-colors">Manage Data Sources</Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Dashboard;
