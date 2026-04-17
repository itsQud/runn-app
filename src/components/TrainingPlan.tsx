const TrainingPlan = () => {
  return (
    <div className="pt-24 pb-12 px-8 min-h-screen max-w-7xl mx-auto w-full">
      {/* Bento Grid Hero Section */}
      <div className="grid grid-cols-12 gap-6 mb-8">
        {/* Plan Adherence (Hero Left) */}
        <div className="col-span-12 lg:col-span-8 bg-surface-container-lowest rounded-xl p-8 flex flex-col justify-between relative overflow-hidden group border border-outline-variant/10 shadow-sm">
          <div className="z-10">
            <div className="flex items-center space-x-3 mb-4">
              <span className="px-3 py-1 bg-secondary-container text-on-secondary-container text-[10px] font-bold rounded-full uppercase tracking-widest">On Track</span>
              <span className="text-on-surface-variant text-sm font-medium">Marathon Mastery 2024</span>
            </div>
            <h3 className="text-4xl font-extrabold font-headline text-on-surface leading-tight max-w-md">You've mastered 84% of your prescribed intensity this week.</h3>
            <p className="mt-4 text-on-surface-variant max-w-sm font-body">Consistency is the bridge between goals and accomplishment. Your aerobic base is strengthening.</p>
          </div>
          <div className="mt-8 flex items-end justify-between z-10">
            <div className="flex space-x-8">
              <div>
                <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest mb-1">Status</p>
                <p className="text-xl font-headline font-bold text-secondary">Optimal</p>
              </div>
              <div>
                <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest mb-1">Load Balance</p>
                <p className="text-xl font-headline font-bold">Stable</p>
              </div>
              <div>
                <p className="text-[10px] text-on-surface-variant font-bold uppercase tracking-widest mb-1">VO2 Max</p>
                <p className="text-xl font-headline font-bold text-primary">54.2 <span className="text-[10px] font-normal">+0.4</span></p>
              </div>
            </div>
            <button className="flex items-center text-primary font-bold text-sm group-hover:translate-x-1 transition-transform">
              Full Plan Analysis <span className="material-symbols-outlined ml-1">arrow_forward</span>
            </button>
          </div>
          {/* Abstract Decorative Element */}
          <div className="absolute top-0 right-0 w-1/3 h-full bg-gradient-to-l from-secondary-container/20 to-transparent pointer-events-none"></div>
          <div className="absolute -right-10 -bottom-10 opacity-5">
            <span className="material-symbols-outlined text-[240px]" style={{ fontVariationSettings: "'FILL' 1" }}>trending_up</span>
          </div>
        </div>

        {/* Goal Tracker (Hero Right) */}
        <div className="col-span-12 lg:col-span-4 bg-primary-container text-on-primary-container rounded-xl p-8 flex flex-col shadow-lg shadow-primary/10">
          <div className="flex justify-between items-start">
            <span className="material-symbols-outlined text-4xl" style={{ fontVariationSettings: "'FILL' 1" }}>flag</span>
            <div className="text-right">
              <p className="text-[10px] uppercase font-bold tracking-widest opacity-80">Target Race</p>
              <p className="font-headline font-bold">Berlin Marathon</p>
            </div>
          </div>
          <div className="mt-12">
            <div className="text-6xl font-black font-headline tracking-tighter">12</div>
            <p className="text-xl font-bold font-headline -mt-2">Sessions Remaining</p>
            <p className="mt-2 text-sm opacity-70 font-body">Until taper phase begins. Keep the focus sharp.</p>
          </div>
          <div className="mt-auto pt-8">
            <div className="w-full bg-white/20 h-1.5 rounded-full overflow-hidden">
              <div className="bg-white h-full w-[72%]"></div>
            </div>
            <div className="flex justify-between mt-2 text-[10px] font-bold uppercase">
              <span>Phase 3: Peak</span>
              <span>72% Complete</span>
            </div>
          </div>
        </div>
      </div>

      {/* Performance Analytics Section */}
      <div className="grid grid-cols-12 gap-6 mb-12">
        {/* Pace Insights */}
        <div className="col-span-12 md:col-span-4 bg-surface-container-low rounded-xl p-6 border border-outline-variant/10">
          <div className="flex justify-between items-center mb-6">
            <h4 className="font-headline font-bold text-on-surface">Avg Pace</h4>
            <span className="material-symbols-outlined text-on-surface-variant">speed</span>
          </div>
          <div className="flex items-baseline mb-4">
            <span className="text-4xl font-headline font-black text-on-surface">07:22</span>
            <span className="ml-2 text-xs text-on-surface-variant font-bold">/mile</span>
          </div>
          {/* Mini Chart Mockup */}
          <div className="h-24 flex items-end space-x-1">
            <div className="bg-primary/20 w-full rounded-t-sm h-[60%]"></div>
            <div className="bg-primary/20 w-full rounded-t-sm h-[40%]"></div>
            <div className="bg-primary/20 w-full rounded-t-sm h-[80%]"></div>
            <div className="bg-primary/20 w-full rounded-t-sm h-[70%]"></div>
            <div className="bg-primary/20 w-full rounded-t-sm h-[90%]"></div>
            <div className="bg-primary w-full rounded-t-sm h-[100%]"></div>
            <div className="bg-primary/20 w-full rounded-t-sm h-[65%]"></div>
          </div>
          <p className="mt-4 text-[10px] font-bold text-on-surface-variant uppercase tracking-wider text-center">Last 7 Sessions</p>
        </div>

        {/* Heart Rate Insights */}
        <div className="col-span-12 md:col-span-4 bg-surface-container-low rounded-xl p-6 border border-outline-variant/10">
          <div className="flex justify-between items-center mb-6">
            <h4 className="font-headline font-bold text-on-surface">Heart Rate</h4>
            <span className="material-symbols-outlined text-error" style={{ fontVariationSettings: "'FILL' 1" }}>favorite</span>
          </div>
          <div className="flex items-baseline mb-4">
            <span className="text-4xl font-headline font-black text-on-surface">142</span>
            <span className="ml-2 text-xs text-on-surface-variant font-bold">bpm</span>
          </div>
          {/* Sparkline Mockup */}
          <div className="h-24 relative overflow-hidden rounded-lg">
            <svg className="w-full h-full" preserveAspectRatio="none" viewBox="0 0 100 40">
              <path d="M0,35 Q10,10 20,25 T40,15 T60,30 T80,5 T100,20" fill="none" stroke="#ba1a1a" strokeWidth="2"></path>
              <path d="M0,35 Q10,10 20,25 T40,15 T60,30 T80,5 T100,20 L100,40 L0,40 Z" fill="rgba(186, 26, 26, 0.1)"></path>
            </svg>
          </div>
          <div className="flex justify-between mt-4">
            <div className="text-center">
              <p className="text-[10px] font-bold text-on-surface-variant">MIN</p>
              <p className="text-sm font-headline font-bold">118</p>
            </div>
            <div className="text-center">
              <p className="text-[10px] font-bold text-on-surface-variant">MAX</p>
              <p className="text-sm font-headline font-bold">174</p>
            </div>
          </div>
        </div>

        {/* Garmin Power Insights */}
        <div className="col-span-12 md:col-span-4 bg-surface-container-low rounded-xl p-6 border border-outline-variant/10">
          <div className="flex justify-between items-center mb-6">
            <h4 className="font-headline font-bold text-on-surface">Power (Garmin)</h4>
            <span className="material-symbols-outlined text-tertiary">bolt</span>
          </div>
          <div className="flex items-baseline mb-4">
            <span className="text-4xl font-headline font-black text-on-surface">315</span>
            <span className="ml-2 text-xs text-on-surface-variant font-bold">watts</span>
          </div>
          <div className="flex items-center space-x-2 mt-4 p-3 bg-tertiary-fixed-dim/20 rounded-lg">
            <span className="material-symbols-outlined text-tertiary text-sm">trending_up</span>
            <p className="text-xs font-medium text-tertiary font-body">12% above your critical power threshold.</p>
          </div>
          <div className="mt-6 flex justify-between items-center text-[10px] font-bold text-on-surface-variant uppercase">
            <span>Zone 3: Aerobic</span>
            <div className="flex space-x-1">
              <div className="w-1.5 h-1.5 rounded-full bg-slate-300"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-slate-300"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-tertiary"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-slate-300"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-slate-300"></div>
            </div>
          </div>
        </div>
      </div>

      {/* Training Calendar Section */}
      <div className="mb-8 flex justify-between items-end">
        <div>
          <h3 className="text-2xl font-black font-headline text-on-surface">October 2024</h3>
          <p className="text-on-surface-variant text-sm font-medium font-body">Training phase: Build Volume II</p>
        </div>
        <div className="flex space-x-2">
          <button className="p-2 rounded-full border border-outline-variant hover:bg-surface-container-low transition-colors"><span className="material-symbols-outlined">chevron_left</span></button>
          <button className="p-2 rounded-full border border-outline-variant hover:bg-surface-container-low transition-colors"><span className="material-symbols-outlined">chevron_right</span></button>
        </div>
      </div>

      <div className="bg-surface-container-lowest rounded-2xl overflow-hidden shadow-sm border border-outline-variant/10">
        {/* Calendar Grid Header */}
        <div className="grid grid-cols-7 border-b border-outline-variant/10">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
            <div key={day} className="py-4 text-center text-[10px] font-bold text-on-surface-variant uppercase tracking-widest border-r border-outline-variant/10 last:border-r-0">
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {/* Week 1 - Past days */}
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10 opacity-40"><span className="text-sm font-bold">27</span></div>
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10 opacity-40"><span className="text-sm font-bold">28</span></div>
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10 opacity-40"><span className="text-sm font-bold">29</span></div>
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10 opacity-40"><span className="text-sm font-bold">30</span></div>

          {/* Oct Begins */}
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10 bg-surface-container-low/30">
            <span className="text-sm font-bold">1</span>
            <div className="mt-2 p-2 bg-secondary-container/50 border-l-2 border-secondary rounded-sm">
              <p className="text-[9px] font-bold text-on-secondary-container uppercase">Recovery</p>
              <p className="text-[10px] font-medium leading-tight font-body">30m Easy Run</p>
            </div>
          </div>
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10 bg-surface-container-low/30">
            <span className="text-sm font-bold">2</span>
            <div className="mt-2 p-2 bg-primary-container/10 border-l-2 border-primary rounded-sm">
              <p className="text-[9px] font-bold text-primary uppercase">Intervals</p>
              <p className="text-[10px] font-medium leading-tight font-body">8 x 800m Hill Sprints</p>
            </div>
          </div>
          <div className="min-h-[140px] p-4 border-b border-outline-variant/10 bg-surface-container-low/30">
            <span className="text-sm font-bold text-on-surface">3</span>
            <div className="mt-2 p-2 bg-outline-variant/20 border-l-2 border-outline-variant rounded-sm">
              <p className="text-[9px] font-bold text-on-surface-variant uppercase">Rest Day</p>
            </div>
          </div>

          {/* Week 2 */}
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10">
            <span className="text-sm font-bold">4</span>
            <div className="mt-2 p-2 bg-primary-container/10 border-l-2 border-primary rounded-sm">
              <p className="text-[9px] font-bold text-primary uppercase">Base</p>
              <p className="text-[10px] font-medium leading-tight font-body">5 Miles Aerobic</p>
            </div>
          </div>
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10"><span className="text-sm font-bold">5</span></div>

          {/* Active Day (Today) */}
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10 ring-2 ring-primary ring-inset bg-primary/5">
            <div className="flex justify-between items-start">
              <span className="text-sm font-black text-primary">6</span>
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>
            </div>
            <div className="mt-2 p-2 bg-primary text-white rounded-lg shadow-md">
              <p className="text-[9px] font-bold uppercase">Today</p>
              <p className="text-[11px] font-bold leading-tight font-headline">Tempo Run: 10km</p>
              <p className="text-[9px] opacity-80 mt-1 font-body">Target: 07:10 pace</p>
            </div>
          </div>

          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10">
            <span className="text-sm font-bold">7</span>
            <div className="mt-2 p-2 bg-tertiary-container/10 border-l-2 border-tertiary rounded-sm">
              <p className="text-[9px] font-bold text-tertiary uppercase">Cross-Train</p>
              <p className="text-[10px] font-medium leading-tight font-body">45m Mobility / Yoga</p>
            </div>
          </div>
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10"><span className="text-sm font-bold">8</span></div>
          <div className="min-h-[140px] p-4 border-r border-b border-outline-variant/10 bg-primary/10">
            <span className="text-sm font-bold text-primary">9</span>
            <div className="mt-2 p-2 bg-primary text-white rounded-lg opacity-60">
              <p className="text-[9px] font-bold uppercase">Long Run</p>
              <p className="text-[11px] font-bold leading-tight font-headline">18 Miles Steady</p>
            </div>
          </div>
          <div className="min-h-[140px] p-4 border-b border-outline-variant/10 bg-secondary-container/10"><span className="text-sm font-bold">10</span></div>

          {/* Week 3 - Empty cells for visual filler */}
          <div className="min-h-[140px] p-4 border-r border-outline-variant/10"><span className="text-sm font-bold">11</span></div>
          <div className="min-h-[140px] p-4 border-r border-outline-variant/10"><span className="text-sm font-bold">12</span></div>
          <div className="min-h-[140px] p-4 border-r border-outline-variant/10"><span className="text-sm font-bold">13</span></div>
          <div className="min-h-[140px] p-4 border-r border-outline-variant/10"><span className="text-sm font-bold">14</span></div>
          <div className="min-h-[140px] p-4 border-r border-outline-variant/10"><span className="text-sm font-bold">15</span></div>
          <div className="min-h-[140px] p-4 border-r border-outline-variant/10"><span className="text-sm font-bold">16</span></div>
          <div className="min-h-[140px] p-4"><span className="text-sm font-bold">17</span></div>
        </div>
      </div>

      {/* Quick Insights Footer */}
      <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-surface-container rounded-xl p-4 flex items-center border border-outline-variant/10">
          <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center text-primary shadow-sm mr-4">
            <span className="material-symbols-outlined">health_metrics</span>
          </div>
          <div>
            <p className="text-[10px] font-bold text-on-surface-variant uppercase">Recovery Score</p>
            <p className="font-headline font-bold text-lg">92% <span className="text-secondary text-xs">Peak</span></p>
          </div>
        </div>
        <div className="bg-surface-container rounded-xl p-4 flex items-center border border-outline-variant/10">
          <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center text-tertiary shadow-sm mr-4">
            <span className="material-symbols-outlined">landscape</span>
          </div>
          <div>
            <p className="text-[10px] font-bold text-on-surface-variant uppercase">Total Elevation</p>
            <p className="font-headline font-bold text-lg">4,280 <span className="text-on-surface-variant text-xs">ft</span></p>
          </div>
        </div>
        <div className="bg-surface-container rounded-xl p-4 flex items-center border border-outline-variant/10">
          <div className="w-12 h-12 rounded-full bg-white flex items-center justify-center text-error shadow-sm mr-4">
            <span className="material-symbols-outlined">restaurant</span>
          </div>
          <div>
            <p className="text-[10px] font-bold text-on-surface-variant uppercase">Caloric Burn Est.</p>
            <p className="font-headline font-bold text-lg">12,400 <span className="text-on-surface-variant text-xs">kcal</span></p>
          </div>
        </div>
      </div>

      {/* Contextual FAB */}
      <button className="fixed bottom-8 right-8 flex items-center bg-primary text-white px-6 py-4 rounded-full font-headline font-bold shadow-2xl shadow-primary/40 hover:scale-105 active:scale-95 transition-all z-50">
        <span className="material-symbols-outlined mr-2">play_arrow</span>
        Start Today's Session
      </button>
    </div>
  );
};

export default TrainingPlan;
