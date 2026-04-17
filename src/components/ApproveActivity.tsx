import { useNavigate } from 'react-router-dom';

const ApproveActivity = () => {
  const navigate = useNavigate();

  return (
    <div className="flex-1 flex items-center justify-center p-4 md:p-8">
      {/* Modal Backdrop / Container */}
      <main className="w-full max-w-4xl bg-surface-container-lowest rounded-xl shadow-[0_8px_32px_rgba(25,28,33,0.06)] overflow-hidden flex flex-col md:flex-row relative">
        {/* Close Button (Top Right) */}
        <button
          aria-label="Close"
          onClick={() => navigate('/')}
          className="absolute top-6 right-6 text-on-surface-variant hover:text-on-surface transition-colors z-10 cursor-pointer"
        >
          <span className="material-symbols-outlined text-2xl">close</span>
        </button>
        {/* Left Sidebar: Context & Map */}
        <aside className="w-full md:w-5/12 bg-surface-container-low flex flex-col relative h-64 md:h-auto">
          {/* Map Background */}
          <div className="absolute inset-0 z-0">
            <img alt="Map" className="w-full h-full object-cover opacity-60" src="https://lh3.googleusercontent.com/aida-public/AB6AXuCrPRl_cUP3mf0quizeiYk9Juo3ICPWNmZyv2RFaGGSguHpzix3r6yyiON0YZjCmhS4r2AImHn0sMsQ3BBAhbKUvQu8oRJ3fDRodivOzE-I6kESHEguaTlBwhmwBBIIkPqCi4FmBiFWmfsA88qrKgf8tshYO4QlvnT1niBen3aEtboxsqb9EQPUahXttzF9p5kAaLwwedLyt8GAWVEdo3HZww1mN-3oN8KWInpVZZNEiMY-FJz5g90kFfSIJhM2jM1yKTE49G90TMwz" />
            <div className="absolute inset-0 bg-gradient-to-t from-surface-container-low via-surface-container-low/80 to-transparent"></div>
          </div>
          {/* Content overlay on Map */}
          <div className="relative z-10 p-8 flex flex-col h-full justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-surface-container-lowest text-on-surface text-xs font-semibold rounded-full tracking-wide uppercase mb-4 shadow-[0_2px_8px_rgba(25,28,33,0.04)]">
                <span className="material-symbols-outlined text-[14px] text-tertiary">sync</span>
                Garmin Connect
              </span>
              <h2 className="font-headline text-3xl font-bold tracking-tight text-on-surface mb-2">Morning Threshold</h2>
              <p className="text-on-surface-variant text-sm font-medium flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px]">calendar_today</span>
                Tue, Oct 24 • 6:30 AM
              </p>
            </div>
            <div className="mt-auto pt-8">
              <div className="bg-surface-container-lowest/80 backdrop-blur-md p-4 rounded-lg flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-surface-variant flex items-center justify-center overflow-hidden">
                  <img alt="Runner profile picture" className="w-full h-full object-cover" src="https://lh3.googleusercontent.com/aida-public/AB6AXuBUiMbhIzXnDkopYLUI_gbeIjuc7kEPC9bXS-ZdKAOvyeQ3wL_rIvCuGCXcHFye8wfOEkV_Mc1PgruCVpN8CA2-IldYAJ3nW-XcgvoqRy0GcsNihS-e-zTT3iDaHPohSU3dSIFd9dDBAPh1QufHIN5_EX55gUokJg7xgDimciF3ydKi_S_zDIm1u_ZqzbT1Y8xOXbTl_okYcvgRMcRloYOCYMNGZyvnKQ_oQfUSaunrg8nFGmid0FiCCLLj5-0Th4yhfDAv97adHR0g" />
                </div>
                <div>
                  <p className="text-xs text-on-surface-variant font-medium">Logged by</p>
                  <p className="font-headline text-sm font-semibold text-on-surface">Alex Mercer</p>
                </div>
              </div>
            </div>
          </div>
        </aside>
        {/* Right Main Content: Comparison & Form */}
        <section className="w-full md:w-7/12 p-8 md:p-12 flex flex-col bg-surface-container-lowest">
          <header className="mb-8">
            <h1 className="font-headline text-2xl font-bold text-on-surface">Approve Activity</h1>
            <p className="text-on-surface-variant text-sm mt-1">Review your synced data against the planned workout.</p>
          </header>
          {/* Data Comparison Bento Grid */}
          <div className="grid grid-cols-1 gap-4 mb-10">
            {/* Row: Distance & Duration */}
            <div className="grid grid-cols-2 gap-4">
              {/* Distance Card */}
              <div className="bg-surface p-5 rounded-lg flex flex-col justify-between">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Distance</span>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg">route</span>
                </div>
                <div className="flex items-end gap-4">
                  <div>
                    <p className="text-[10px] text-on-surface-variant uppercase mb-1">Actual</p>
                    <p className="font-headline text-3xl font-bold text-primary">8.2 <span className="text-sm text-on-surface-variant font-normal">mi</span></p>
                  </div>
                  <div className="pb-1">
                    <p className="text-[10px] text-on-surface-variant uppercase mb-1">Planned</p>
                    <p className="font-headline text-lg font-medium text-outline">8.0 <span className="text-xs text-outline-variant font-normal">mi</span></p>
                  </div>
                </div>
              </div>
              {/* Duration Card */}
              <div className="bg-surface p-5 rounded-lg flex flex-col justify-between">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Duration</span>
                  <span className="material-symbols-outlined text-on-surface-variant text-lg">timer</span>
                </div>
                <div className="flex items-end gap-4">
                  <div>
                    <p className="text-[10px] text-on-surface-variant uppercase mb-1">Actual</p>
                    <p className="font-headline text-3xl font-bold text-primary">1:02:45</p>
                  </div>
                  <div className="pb-1">
                    <p className="text-[10px] text-on-surface-variant uppercase mb-1">Planned</p>
                    <p className="font-headline text-lg font-medium text-outline">1:00:00</p>
                  </div>
                </div>
              </div>
            </div>
            {/* Row: Pace (Full Width) */}
            <div className="bg-surface p-5 rounded-lg flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className="material-symbols-outlined text-secondary text-lg">speed</span>
                  <span className="text-xs font-semibold text-on-surface-variant uppercase tracking-wider">Avg Pace</span>
                </div>
                <div className="flex items-end gap-6">
                  <div>
                    <p className="text-[10px] text-on-surface-variant uppercase mb-1">Actual</p>
                    <p className="font-headline text-4xl font-bold text-secondary">7:39 <span className="text-sm text-on-surface-variant font-normal">/mi</span></p>
                  </div>
                  <div className="pb-1">
                    <p className="text-[10px] text-on-surface-variant uppercase mb-1">Planned</p>
                    <p className="font-headline text-xl font-medium text-outline">7:30 <span className="text-xs text-outline-variant font-normal">/mi</span></p>
                  </div>
                </div>
              </div>
              {/* Pace Sparkline (Abstract Representation) */}
              <div className="h-12 w-32 hidden sm:flex items-end justify-between opacity-70">
                <div className="w-1.5 bg-secondary/40 rounded-t-sm h-4"></div>
                <div className="w-1.5 bg-secondary/60 rounded-t-sm h-6"></div>
                <div className="w-1.5 bg-secondary/80 rounded-t-sm h-8"></div>
                <div className="w-1.5 bg-secondary rounded-t-sm h-10"></div>
                <div className="w-1.5 bg-secondary rounded-t-sm h-11"></div>
                <div className="w-1.5 bg-secondary/90 rounded-t-sm h-9"></div>
                <div className="w-1.5 bg-secondary/70 rounded-t-sm h-7"></div>
              </div>
            </div>
          </div>
          {/* RPE Form Section */}
          <div className="mb-10">
            <label className="block text-sm font-semibold text-on-surface mb-4">How did it feel? (RPE)</label>
            {/* RPE Slider / Selection (Visual representation) */}
            <div className="flex justify-between items-center gap-1 mb-2">
              {[1, 2, 3, 4].map(num => (
                <button key={num} className="w-full h-10 rounded-lg bg-surface-container-low hover:bg-surface-container transition-colors text-xs font-medium text-on-surface-variant flex items-center justify-center cursor-pointer">
                  {num}
                </button>
              ))}
              <button className="w-full h-10 rounded-lg bg-secondary-container text-on-secondary-container font-bold flex items-center justify-center shadow-[0_2px_8px_rgba(33,113,40,0.15)] scale-105 transition-transform cursor-pointer">5</button>
              {[6, 7, 8, 9, 10].map(num => (
                <button key={num} className="w-full h-10 rounded-lg bg-surface-container-low hover:bg-surface-container transition-colors text-xs font-medium text-on-surface-variant flex items-center justify-center cursor-pointer">
                  {num}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-[10px] text-on-surface-variant uppercase tracking-wider font-semibold px-2">
              <span>Very Light</span>
              <span>Moderate</span>
              <span>Max Effort</span>
            </div>
          </div>
          {/* Notes Field */}
          <div className="mb-10">
            <label className="block text-sm font-semibold text-on-surface mb-2" htmlFor="workout-notes">Notes</label>
            <textarea className="w-full bg-surface-container-low border-none rounded-lg p-4 text-sm text-on-surface placeholder:text-outline focus:ring-1 focus:ring-surface-tint focus:bg-surface-container-lowest transition-colors resize-none" id="workout-notes" placeholder="Felt strong on the hills, breathing was controlled..." rows={3}></textarea>
          </div>
          {/* CTA */}
          <div className="mt-auto pt-4 flex gap-4">
            <button className="flex-1 py-4 rounded-full bg-surface-container-highest text-on-primary-fixed-variant font-bold text-sm tracking-wide transition-colors hover:bg-surface-variant cursor-pointer" onClick={() => navigate('/')}>
              Discard Match
            </button>
            <button className="flex-[2] py-4 rounded-full bg-gradient-to-br from-primary to-primary-container text-on-primary font-bold text-sm tracking-wide shadow-[0_8px_32px_rgba(0,85,216,0.15)] hover:opacity-90 transition-opacity cursor-pointer" onClick={() => navigate('/')}>
              Confirm & Log
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};

export default ApproveActivity;
