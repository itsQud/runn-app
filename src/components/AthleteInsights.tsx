const AthleteInsights = () => {
  return (
    <div className="flex-1 p-8 overflow-y-auto">
      {/* Athlete Selector Context Header */}
      <div className="mb-10 flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
        <div>
          <h2 className="font-headline text-3xl font-light text-on-surface tracking-tight mb-2">Athlete Roster</h2>
          <div className="relative inline-block">
            <select className="appearance-none bg-surface-container-lowest border border-outline-variant/15 text-on-surface font-headline font-medium text-xl py-2 pl-4 pr-10 rounded-lg focus:outline-none focus:ring-1 focus:ring-surface-tint shadow-[0_8px_32px_rgba(25,28,33,0.02)] cursor-pointer">
              <option value="sarah_c">Sarah Chen</option>
              <option value="marcus_j">Marcus Johnson</option>
              <option value="elena_r">Elena Rodriguez</option>
            </select>
            <span className="material-symbols-outlined absolute right-3 top-1/2 -translate-y-1/2 text-on-surface pointer-events-none">expand_more</span>
          </div>
        </div>
        <div className="text-left md:text-right">
          <p className="font-label text-sm text-on-surface-variant mb-1">Upcoming Goal</p>
          <p className="font-headline font-medium text-lg text-primary">Berlin Marathon <span className="font-light text-sm text-on-surface-variant ml-2">14 Weeks</span></p>
        </div>
      </div>
      {/* Bento Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column: Timeline & Training (8 cols) */}
        <div className="lg:col-span-8 flex flex-col gap-8">
          {/* 5-Day Timeline */}
          <section className="bg-surface-container-lowest rounded-xl p-6 relative z-10 shadow-[0_8px_32px_rgba(25,28,33,0.02)]">
            <div className="flex justify-between items-center mb-6">
              <h3 className="font-headline text-xl font-medium">Training Microcycle</h3>
              <button className="text-primary text-sm font-bold flex items-center gap-1 hover:opacity-80 cursor-pointer">
                View Full Block <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
              {/* Day -2 (Past) */}
              <div className="bg-surface-container-low rounded-lg p-4 flex flex-col relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-8 h-8 bg-surface-container-highest rounded-bl-lg flex items-center justify-center opacity-50">
                  <span className="material-symbols-outlined text-sm text-on-surface-variant">check</span>
                </div>
                <span className="font-label text-xs text-on-surface-variant mb-1 uppercase tracking-wider">Wed</span>
                <span className="font-headline text-lg font-medium mb-3">Recovery</span>
                <div className="mt-auto">
                  <p className="font-label text-sm text-on-surface">45 min</p>
                  <p className="font-label text-xs text-on-surface-variant">Zone 1</p>
                </div>
              </div>
              {/* Day -1 (Past) */}
              <div className="bg-surface-container-low rounded-lg p-4 flex flex-col relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-8 h-8 bg-secondary-container rounded-bl-lg flex items-center justify-center">
                  <span className="material-symbols-outlined text-sm text-on-secondary-container" style={{ fontVariationSettings: "'FILL' 1" }}>check_circle</span>
                </div>
                <span className="font-label text-xs text-on-surface-variant mb-1 uppercase tracking-wider">Thu</span>
                <span className="font-headline text-lg font-medium mb-3">Threshold</span>
                <div className="mt-auto">
                  <p className="font-label text-sm text-on-surface">3x10 min</p>
                  <p className="font-label text-xs text-on-surface-variant">@ 4:15/km</p>
                </div>
              </div>
              {/* Today (Active) */}
              <div className="bg-surface-container-lowest rounded-lg p-4 flex flex-col relative overflow-hidden ring-1 ring-primary-fixed-dim shadow-[0_8px_32px_rgba(25,28,33,0.06)] transform -translate-y-1">
                <div className="absolute top-0 right-0 w-8 h-8 bg-primary rounded-bl-lg flex items-center justify-center">
                  <span className="material-symbols-outlined text-sm text-on-primary">bolt</span>
                </div>
                <span className="font-label text-xs text-primary mb-1 uppercase tracking-wider font-bold">Today</span>
                <span className="font-headline text-lg font-bold text-primary mb-3">Long Run</span>
                <div className="mt-auto">
                  <p className="font-label text-sm text-on-surface font-medium">24 km</p>
                  <p className="font-label text-xs text-on-surface-variant">Progressive</p>
                </div>
              </div>
              {/* Day +1 (Future) */}
              <div className="bg-surface rounded-lg p-4 flex flex-col border border-outline-variant/15">
                <span className="font-label text-xs text-tertiary mb-1 uppercase tracking-wider">Sat</span>
                <span className="font-headline text-lg font-medium mb-3 opacity-60">Rest</span>
                <div className="mt-auto opacity-60">
                  <p className="font-label text-sm text-on-surface">Yoga / Mob</p>
                </div>
              </div>
              {/* Day +2 (Future) */}
              <div className="bg-surface rounded-lg p-4 flex flex-col border border-outline-variant/15">
                <span className="font-label text-xs text-tertiary mb-1 uppercase tracking-wider">Sun</span>
                <span className="font-headline text-lg font-medium mb-3 opacity-60">Easy Base</span>
                <div className="mt-auto opacity-60">
                  <p className="font-label text-sm text-on-surface">60 min</p>
                  <p className="font-label text-xs text-on-surface-variant">Trail</p>
                </div>
              </div>
            </div>
          </section>
          {/* Today's Focus & Coach Notes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Today's Details */}
            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_8px_32px_rgba(25,28,33,0.02)]">
              <h3 className="font-headline text-xl font-medium mb-4">Today's Prescription</h3>
              <div className="flex items-baseline gap-2 mb-6">
                <span className="font-headline text-4xl font-light tracking-tighter">24</span>
                <span className="font-label text-on-surface-variant">km</span>
              </div>
              <div className="space-y-4">
                <div className="flex justify-between items-center border-b border-surface-variant/50 pb-2">
                  <span className="font-label text-sm text-on-surface-variant">Warmup</span>
                  <span className="font-label text-sm font-medium">3km @ 5:30/km</span>
                </div>
                <div className="flex justify-between items-center border-b border-surface-variant/50 pb-2">
                  <span className="font-label text-sm text-on-surface-variant">Main Set</span>
                  <span className="font-label text-sm font-medium">18km Progressive (5:00 -{">"} 4:30)</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="font-label text-sm text-on-surface-variant">Cooldown</span>
                  <span className="font-label text-sm font-medium">3km Easy</span>
                </div>
              </div>
            </section>
            {/* Coach Notes */}
            <section className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_8px_32px_rgba(25,28,33,0.02)] flex flex-col">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-headline text-xl font-medium">Coach Notes</h3>
                <span className="material-symbols-outlined text-surface-tint">edit_note</span>
              </div>
              <p className="font-label text-sm text-on-surface-variant mb-4 italic">Visible to Sarah before she starts.</p>
              <textarea className="w-full flex-1 bg-surface-container-low border-none rounded-lg p-3 font-body text-sm text-on-surface focus:ring-1 focus:ring-surface-tint focus:bg-surface-container-lowest resize-none" placeholder="Add specific guidance for today's progressive run..."></textarea>
              <div className="mt-4 flex justify-end">
                <button className="px-4 py-2 bg-surface-container-highest text-on-primary-fixed-variant rounded-full font-label text-sm font-bold hover:bg-surface-variant transition-colors cursor-pointer">Save Notes</button>
              </div>
            </section>
          </div>
        </div>
        {/* Right Column: Synced Data & Insights (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-8">
          {/* Recently Approved Results (API Sync) */}
          <section className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_8px_32px_rgba(25,28,33,0.02)] h-full">
            <div className="flex justify-between items-center mb-6">
              <h3 className="font-headline text-xl font-medium flex items-center gap-2">
                Synced Results
                <span className="flex h-2 w-2 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-secondary opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-secondary"></span>
                </span>
              </h3>
              <span className="text-xs font-label text-on-surface-variant flex items-center gap-1">
                <span className="material-symbols-outlined text-[14px]">watch</span> Garmin
              </span>
            </div>
            <div className="space-y-6">
              {/* Result 1 */}
              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-end">
                  <span className="font-label text-xs text-on-surface-variant font-medium">Yesterday (Thu) - Threshold</span>
                  <span className="px-2 py-1 bg-secondary-container text-on-secondary-container rounded text-[10px] font-bold uppercase tracking-wide">Approved</span>
                </div>
                <div className="bg-surface rounded-lg p-4 border border-outline-variant/15 flex gap-4 items-center">
                  <div className="w-12 h-12 bg-surface-container-low rounded-full flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined">speed</span>
                  </div>
                  <div className="flex-1">
                    <div className="flex justify-between items-baseline mb-1">
                      <span className="font-headline text-lg font-medium">4:12 <span className="text-xs text-on-surface-variant font-normal">/km</span></span>
                      <span className="font-label text-sm font-medium text-secondary flex items-center gap-1">
                        <span className="material-symbols-outlined text-[14px]">arrow_downward</span> 3s
                      </span>
                    </div>
                    <div className="w-full bg-surface-container-high rounded-full h-1.5">
                      <div className="bg-secondary h-1.5 rounded-full" style={{ width: "105%" }}></div>
                    </div>
                    <p className="font-label text-xs text-on-surface-variant mt-2 text-right">Hit pace targets.</p>
                  </div>
                </div>
              </div>
              {/* Result 2 */}
              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-end">
                  <span className="font-label text-xs text-on-surface-variant font-medium">Wednesday - Recovery</span>
                  <span className="px-2 py-1 bg-surface-container-high text-on-surface-variant rounded text-[10px] font-bold uppercase tracking-wide">Reviewed</span>
                </div>
                <div className="bg-surface rounded-lg p-4 border border-outline-variant/15 flex gap-4 items-center">
                  <div className="w-12 h-12 bg-surface-container-low rounded-full flex items-center justify-center text-on-surface-variant">
                    <span className="material-symbols-outlined">favorite</span>
                  </div>
                  <div className="flex-1">
                    <div className="flex justify-between items-baseline mb-1">
                      <span className="font-headline text-lg font-medium">124 <span className="text-xs text-on-surface-variant font-normal">bpm</span></span>
                    </div>
                    <p className="font-label text-xs text-on-surface-variant mt-1">HR stayed firmly in Zone 1. Good discipline.</p>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};

export default AthleteInsights;
