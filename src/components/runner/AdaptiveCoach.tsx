import { MaxHrFields, type MaxHrSource } from './MaxHrFields';
import { useState, type FormEvent } from 'react';
import { useApi } from '../../lib/useApi';
import { api, errorText } from '../../lib/api';
import { PLAN_COUNTS, toggleChoice, WEEKDAYS_MON0 } from '../../lib/schedulePreferences';
import { useMe } from '../../auth/AuthContext';
import { Card } from '../ui';
import { CoachDecisionJournal, type CoachJournal } from './CoachDecisionJournal';
import { RecoveryDecisionPanel, type RecoveryEvidence } from './RecoveryDecisionPanel';
import { RunContextFields, readRunContext } from './RunContextPanel';
import { MacrocycleOutline, PreparationEvidence } from './MacrocycleOutline';
import type { racePreparationEvidence } from '../../../server/adaptiveCoach/racePreparation';
import type { Macrocycle } from '../../../server/adaptiveCoach/macrocycle';
import type { returnContext } from '../../../server/adaptiveCoach/returnContext';
import { addDays, formatDate, formatDistance } from '../../lib/format';
import './ritmas-today.css';
import { btn } from '../styles';

type Profile={maxHr?:number|null;maxHrSource?:MaxHrSource;deviceMaxHr?:number;useGpsRecordings?:boolean;importedHistoryConsent?:boolean;focus?:'balanced'|'speed'|'endurance';age?:number;experienceMonths?:number;pastInjury:boolean;method:'pyramidal'|'polarized'|'threshold';minutesByDay:number[];runWeekdays?:number[];sessionsPerWeekOptions?:number[];longRunDays?:number[];easyPace?:[number,number];easyHr?:[number,number]};
export type CoachData={
  macrocycle?:Macrocycle|null;
  racePreparation?:ReturnType<typeof racePreparationEvidence>|null;
  decisionHistory?:CoachJournal;
  loggedHistory?:{days:number;from:string;through:string;runs:number;seconds:number|null;distanceM:number|null}[];
  profile:Profile|null;scheduleDefaults?:Pick<Profile,'runWeekdays'|'sessionsPerWeekOptions'|'longRunDays'|'maxHr'|'maxHrSource'|'deviceMaxHr'|'focus'> & {minutesByDay?:number[]};recorded?:number;completedRaces?:{date:string;distanceM:number}[];goal?:{date:string;distanceM:number}|null;
  plan?:{date:string;version:string;status:string;phase:string;recoveryEvidence?:RecoveryEvidence;returnEvidence?:ReturnType<typeof returnContext>;reasons:string[];basis?:{questionnaire:boolean;recordedRuns:number};stats?:{runs:number;weeksWithRuns:number;priorWeeklyMinutes:number|null};sessions:{date:string;kind:string;minutes:number;qualityMinutes:number;rpe?:[number,number];declaredDistanceM?:number;targetDistanceM?:number;hrCeiling?:number;habitual?:{kind:'easy'|'recovery'|'long';minutes:number;samples:number;weeks:number;approxDistanceM?:number};pace?:[number,number];hr?:[number,number];steps?:{kind:string;minutes:number;distanceM?:number}[]}[]};
  comparison?:{status:string;intent?:{status:'harder-than-planned'|'insufficient-evidence'|'no-clear-overrun';reasons:string[]};planned?:{id:string;date:string;distanceM?:number;seconds?:number;pace?:number};actual?:{id:string;date:string;distanceM?:number;seconds?:number;avgHr?:number;rpe?:number;};delta?:{distanceM?:number;durationS?:number;paceSPerKm?:number;avgHr?:number;intervalCount?:number;intervalDurationS?:number[]}}[];
};
const lt={
  priority:'Treniruočių prioritetas',balanced:'Subalansuotas',speed:'Greitėti',endurance:'Didinti ištvermę',
  trialTitle:'Įrašyti jau atliktą kontrolinį bėgimą',
  trialHint:'Tik jau atlikta vientisa maksimali 2–15 min. pastanga su patikimai išmatuotu atstumu. Tai nėra pasiūlymas atlikti testą. Ta pati sąlygų žyma tik iš tikrųjų palyginamiems bandymams.',
  trialConfirm:'Tai mano paties jau atlikta vientisa maksimali pastanga, ne tiekėjo API ar planas.',
  trialSeconds:'Trukmė (sekundėmis)', trialMetres:'Atstumas (metrais)', trialDate:'Finišo laikas', trialMethod:'Atstumo matavimas', trialKey:'Sąlygų žyma (pvz. Takas A)',
  trialTrack:'Pažymėtas stadiono takas', trialCourse:'Išmatuota trasa', trialTreadmill:'Kalibruotas takelis', trialSaved:'Kontrolinis bėgimas išsaugotas.',trialDupe:'Tokio finišo laiko įrašas jau yra.',
  steadyTitle:'Tik tolygaus bėgimo kilometrai (neprivaloma)',
  steadyHelp:'Kiekvienoje eilutėje įrašyk kilometro sekundes ir vidutinį pulsą, pvz. 360;145. Visus pilnus kilometrus paeiliui, nuo pirmojo. Pirmas kilometras nevertinamas kaip apšilimas.',
  steadyConfirm:'Tai mano paties tolygaus lengvo arba ilgo bėgimo be intervalų matavimai: lygi trasa, be sustojimų.',
  steadyGroup:'Palyginamų bėgimų grupė (neprivaloma)',
  steadyGroupHint:'Tą pačią grupę rinkis tik tos pačios trasos, panašaus oro, savijautos ir tuo pačiu būdu matuotiems bėgimams. Jei abejoji, palik „Nelyginti“.',
  steadyGroupNone:'Nelyginti', steadyGroupOption:'Grupė',
  steadyError:'Įvesk visų pilnų kilometrų duomenis formatu sekundės;pulsas ir patvirtink sąlygas.',
  breakDays:'Grįžti po pertraukos? Dienų be bėgimo (nebūtina)',
  settings:'Trenerio nustatymai', update:'Atnaujinti', calibration:'Pradinis kalibravimas', select:'Pasirink',
  checkToStart:'Įvesk šiandienos savijautą, kad treneris galėtų pasiūlyti lengvą pradžią.',
  automaticTitle:'Kokius bėgimus naudoja treneris?', automaticUnavailable:'Naudojami tavo atlikti bėgimai, kuriuos pats įrašei arba kurie jau išsaugoti RUNN iš Garmin ar Strava. Bandomieji ir nepatvirtintos kilmės įrašai praleidžiami.', usedHistory:'Naudojami: {n} bėgimai per paskutines {days} d.', providerOnly:'Naudojami: {n} iš RUNN išsaugotų integracijų bėgimų (po dublikatų sujungimo).', otherOnly:'Praleisti {n} bandomieji ar nepatvirtintos kilmės įrašai.', minimumHistory:'Apimčiai nustatyti reikia atliktų bėgimų datų ir trukmės. Atstumas, pulsas ir pastangos padeda, jei yra.',
  availableDays:'Kuriomis savaitės dienomis gali bėgti?', availableHint:'Pažymėk tinkančias dienas ir įrašyk, kiek minučių turi kiekvieną iš jų (bent 10).',
  minutes:'Minutės', pickAtLeastOneDay:'Pažymėk bent vieną savaitės dieną, kurią gali bėgti.',
  refreshPlan:'Perskaičiuoti pasiūlymą', pendingPlan:'Perskaičiuojamas pasiūlymas…', updatedPlan:'Pasiūlymas atnaujintas.',
  runSaved:'Treniruotė išsaugota.', runDuplicate:'Tokia treniruotė jau įrašyta.',
  intendedLoad:'Kaip iš tikrųjų jauteisi bėgdamas? (neprivaloma)', unknownLoad:'Nežinau', easyLoad:'Lengvas', hardLoad:'Intensyvus',
  rpe:'Pastangos po bėgimo (1–10, neprivaloma)', rpeHint:'1 – labai lengva, 10 – didžiausios pastangos.',
  weeklyOptions:'Kiek kartų per savaitę gali bėgti?', longOptions:'Kuriomis dienomis tinka ilgasis bėgimas?', pickHint:'Gali pažymėti kelis variantus. Jei nieko nepažymėsi, šiame klausime pirmenybės nebus.',
  coachLabel:'RUNN planas', intro:'Kitas žingsnis, tavo ritmu.', why:'Kodėl toks pasiūlymas?', sessionDetails:'Treniruotės detalės', chooseWorkout:'Pasirink treniruotę, kad pamatytum jos aprašą.', sessionPurpose:'Paskirtis', sessionDuration:'Trukmė', sessionEffort:'Pastangos', sessionPace:'Tempo gairės', sessionHr:'Pulso gairės', sessionDistance:'Atstumo orientyras', sessionStructure:'Treniruotės dalys', sessionNoPace:'Tempo gairės nenurodytos, nes nėra pakankamai palyginamų įrašų. Bėk pagal pastangas; lengvame bėgime turi galėti kalbėti pilnais sakiniais.', sessionEasyPurpose:'Aerobinė ištvermė. Bėk tolygiai ir lengvai – pastanga 2–3/10, kad galėtum kalbėti pilnais sakiniais.', sessionRecoveryPurpose:'Atsistatymas. Bėk dar lengviau ir trumpiau nei įprastai; jei nuovargis ar skausmas didėja, lėtink arba praleisk.', sessionLongPurpose:'Ištvermė. Bėk ilgiau, bet išlaikyk pokalbio tempą; finišuok jausdamas, kad galėtum tęsti.', sessionTempoPurpose:'Kontroliuojamas greitesnis darbas. Sunkus, bet valdomas; ne sprintas. Laikykis žemiau pateiktos dalių sekos.', sessionIntervalsPurpose:'Greitesnes atkarpas bėk vienodu ritmu, tarp jų lengvai atsistatyk. Pirmų atkarpų nebėk greičiau už paskutines.', sessionRunWalkPurpose:'Pradėk arba atnaujink bėgimą saugiai, kaitaliodamas lengvą bėgimą ir ėjimą pagal nurodytas atkarpas.', sessionRaceReviewPurpose:'Tai varžybų dienos žymėjimas, o ne įprasta treniruotė. Vadovaukis atskiru varžybų planu.', sessionInitialWeekTitle:'Kalibravimo savaitė', sessionInitialWeekNote:'Visi bėgimai šią savaitę sąmoningai lengvi: neturime pakankamai naujų bėgimų tavo krūviui tiksliai įvertinti. Laikomės anketoje nurodyto dažnio ir trukmės; bėk pokalbio tempu, 2–3/10. Užregistruok atliktus bėgimus, kad kitas pasiūlymas remtųsi faktiniu krūviu.', nextRun:'Kitas bėgimas', noRun:'Bėgimas dar nesiūlomas', extra:'Papildomi treniruočių nustatymai',
  title:'RUNN treneris', show:'Atverti', options:'Profilis ir sutikimas', age:'Amžius', xp:'Bėgimo patirtis (mėn.)', method:'Metodika',
  pyramid:'Piramidinė', polarized:'Poliarizuota', threshold:'Slenkstinė (ribota)', injured:'Anksčiau patyriau bėgimo traumą',
  consent:'Sutinku, kad RUNN mano asmeniniams treniruočių pasiūlymams naudotų anketos atsakymus, šiame profilyje įrašytus duomenis ir jau RUNN išsaugotus bėgimus, įskaitant leidžiamus importuotus įrašus. RUNN trenerio duomenis galiu ištrinti.', save:'Išsaugoti',
  private:'Pasiūlymas keičiasi pagal tavo duomenis. Į kalendorių įtraukiamas tik paspaudus mygtuką.',
  completedRace:'Pridėti įvykusias varžybas', completedNote:'Įrašyk tik varžybas, kurias iš tikrųjų bėgai. Tai nekeičia būsimo tikslo.', planned:'Įrašyti savo suplanuotą treniruotę', plannedKind:'Treniruotės tipas', steps:'Darbo intervalai (sek., per kablelį)', plannedPace:'Planuotas tempas (sek./km)', check:'Šiandienos savijauta', fatigue:'Nuovargis (1–5)', pain:'Skausmas ar simptomai', none:'Nėra', mild:'Jaučiamas nedidelis skausmas',
  worsening:'Stiprėjantis skausmas', gait:'Skausmas keičia žingsnį', urgent:'Krūtinės skausmas, alpimas ar neįprastai stiprus dusulys',
  add:'Įrašyti savo atliktą treniruotę', date:'Data', time:'Trukmė (min.)', dist:'Atstumas (km)', hr:'Vidutinis pulsas',
  owned:'Tai mano paties įrašas, ne iš Garmin ar Strava API.', delete:'Išjungti ir ištrinti mano įrašus',
  confirm:'Ištrinti RUNN trenerio profilį ir įrašus? RUNN kalendorius išliks.',
  sleep:'Miegas (val.)', rhr:'Ramybės pulsas', recovery:'Atsistatymo rodikliai', hrv:'HRV (ms)', source:'Matavimo šaltinis ir kontekstas (visada tas pats)',
  sourceHint:'Pvz., laikrodis A / nakties RMSSD', past:'Planas ir faktas: paskutinės 30 dienų', goal:'Tikslas iš RUNN kalendoriaus',
  empty:'Treniruotėms palyginti dar trūksta įrašų.', plan:'Artimiausios 7 dienos', wellness:'Fizinė savijauta svarbiau už laikrodžio įvertį.',
  concern:'Treniruotės dabar nesiūlomos. Jei skausmas stiprėja arba keičia žingsnį, nesitreniruok ir pasitark su sveikatos specialistu.',
  urgentHint:'Nesitreniruok. Jei dabar jaučiamas krūtinės skausmas, alpimas ar neįprastai stiprus dusulys, kreipkis skubios pagalbos.',
  noAge:'Automatiniai pasiūlymai skirti tik suaugusiesiems.', dayLabels:['Pr','An','Tr','Kt','Pn','Št','Sk'],
  paceRange:'Įprastas lengvas tempas (sek./km, neprivaloma)', hrRange:'Įprasta lengvo bėgimo pulso zona (neprivaloma)',
};
const en:typeof lt={
  priority:'Training priority',balanced:'Balanced',speed:'Improve speed',endurance:'Build endurance',
  trialTitle:'Log a completed time trial',
  trialHint:'Only a completed, continuous maximal 2–15 min effort on a measured distance. This does not recommend doing a test. Use one conditions label only for genuinely comparable trials.',
  trialConfirm:'This is my original completed continuous maximal effort, not a provider API record or plan.',
  trialSeconds:'Elapsed seconds',trialMetres:'Measured metres',trialDate:'Finish date and time',trialMethod:'Distance measurement',trialKey:'Conditions label (e.g. Track A)',
  trialTrack:'Marked track',trialCourse:'Measured course',trialTreadmill:'Calibrated treadmill',trialSaved:'Time trial saved.',trialDupe:'A trial with this finish time already exists.',
  steadyTitle:'Steady-run kilometre splits (optional)',
  steadyHelp:'One full kilometre per line, seconds and mean heart rate, e.g. 360;145. Include every full kilometre from the start. The first is excluded as warm-up.',
  steadyConfirm:'These are my original measurements from a steady, flat, continuous run in comparable conditions.',
  steadyGroup:'Comparable-run group (optional)',
  steadyGroupHint:'Use the same group only for the same route, similar weather and recovery, and the same measurement method. If unsure, leave as “Do not compare”.',
  steadyGroupNone:'Do not compare', steadyGroupOption:'Group',
  steadyError:'Enter every full kilometre as seconds;heart rate and confirm the conditions.',
  breakDays:'Returning from a break? Days without running (optional)',
  settings:'Coach settings', update:'Refresh', calibration:'Initial calibration', select:'Select',
  checkToStart:'Log how you feel today so the coach can suggest a gentle start.',
  automaticTitle:'Which runs does the coach use?', automaticUnavailable:'The coach uses your completed runs that you enter or that are already saved in RUNN from Garmin or Strava. Demo and unverified records are excluded.', usedHistory:'Used: {n} runs in the last {days} days.', providerOnly:'Used: {n} runs saved from connected services, after duplicate matching.', otherOnly:'Skipped: {n} demo or unverified records.', minimumHistory:'Dates and durations of completed runs are needed to set volume. Distance, heart rate and perceived effort help if available.',
  availableDays:'Which weekdays can you run?', availableHint:'Check your available days and enter how many minutes you have on each (at least 10).',
  minutes:'Minutes', pickAtLeastOneDay:'Select at least one weekday you can run.',
  refreshPlan:'Recalculate suggestion', pendingPlan:'Updating the suggestion…', updatedPlan:'Suggestion updated.',
  runSaved:'Run saved.', runDuplicate:'This run is already logged.',
  intendedLoad:'How hard did the run actually feel? (optional)', unknownLoad:'Not sure', easyLoad:'Easy', hardLoad:'Hard',
  rpe:'Effort after the run (1–10, optional)', rpeHint:'1 = very easy, 10 = maximal effort.',
  weeklyOptions:'How many runs per week work for you?', longOptions:'Which days work for a long run?', pickHint:'Select multiple options if they work for you. Leave blank for no preference.',
  coachLabel:'RUNN plan', intro:'Your next step, at your pace.', why:'Why this suggestion?', sessionDetails:'Workout details', chooseWorkout:'Select a run to see its details.', sessionPurpose:'Purpose', sessionDuration:'Duration', sessionEffort:'Effort', sessionPace:'Pace guidance', sessionHr:'Heart-rate guidance', sessionDistance:'Distance estimate', sessionStructure:'Session structure', sessionNoPace:'No target pace is shown because there are not enough comparable records. Run by effort; on an easy run you should be able to speak in full sentences.', sessionEasyPurpose:'Aerobic endurance. Keep the run relaxed and even at RPE 2–3/10, easy enough to speak in full sentences.', sessionRecoveryPurpose:'Recovery. Keep it gentler and shorter than a normal easy run; slow down or skip if fatigue or pain increases.', sessionLongPurpose:'Endurance. Run longer while staying conversational; finish feeling you could continue.', sessionTempoPurpose:'Controlled faster work. Hard but manageable, never a sprint. Follow the session structure below.', sessionIntervalsPurpose:'Run faster repetitions evenly with easy recovery between them. Do not start faster than you can finish.', sessionRunWalkPurpose:'Build or resume running safely by alternating easy jogging and walking as listed below.', sessionRaceReviewPurpose:'This marks race day rather than a regular workout. Follow your separate race plan.', sessionInitialWeekTitle:'Calibration week', sessionInitialWeekNote:'Every run this week is intentionally easy: there is not enough recent run history to assess your current load reliably. We are using the frequency and duration from your answers; keep a conversational effort (2–3/10). Log completed runs so the next suggestion can respond to your training.', nextRun:'Next run', noRun:'No run suggested yet', extra:'Additional training preferences',
  title:'RUNN coach',show:'Open',options:'Profile and consent',age:'Age',xp:'Running experience (months)',method:'Method',
  pyramid:'Pyramidal',polarized:'Polarized',threshold:'Threshold (limited)',injured:'I have had a running injury',
  consent:'I agree RUNN may use my questionnaire answers, entries in this profile, and runs already saved in RUNN, including permitted imported runs, for private training suggestions. I can delete my RUNN coach data.',save:'Save',
  private:'Pasiūlymas sudaromas pagal tavo duomenis. Į kalendorių įtraukiamas tik tau pasirinkus.',
  completedRace:'Log a completed race', completedNote:'Only log races you actually ran. This does not change your next goal.', planned:'Log your original planned workout', plannedKind:'Session type', steps:'Work intervals (seconds, comma separated)', plannedPace:'Planned pace (seconds/km)', check:'How you feel today',fatigue:'Fatigue (1–5)',pain:'Pain or symptoms',none:'None',mild:'Mild pain',worsening:'Worsening pain',gait:'Pain changes my gait',
  urgent:'Chest pain, fainting or unusual severe breathlessness',add:'Log your completed run',date:'Date',time:'Duration (minutes)',dist:'Distance (km)',hr:'Average heart rate',
  owned:'This is my original entry, not data from a Garmin or Strava API.',delete:'Disable and delete my entries',
  confirm:'Delete your RUNN coach profile and entries? Your RUNN calendar will not be changed.',
  sleep:'Sleep (hours)',rhr:'Resting heart rate',recovery:'Recovery signals',hrv:'HRV (ms)',source:'Measurement source and context (keep consistent)',
  sourceHint:'Example: Watch A / overnight RMSSD',past:'Plan vs. actual: past 30 days',goal:'Goal from RUNN calendar',
  empty:'Not enough entries to compare workouts.', plan:'Next 7 days',wellness:'How you feel matters more than a watch score.',
  concern:'Running suggestions are paused. Do not train if injury pain worsens or changes how you run; seek professional advice.',
  urgentHint:'Do not train. If you have chest pain, fainting, or unusual severe breathlessness now, seek emergency care.',
  noAge:'Automated suggestions are for adults only.',dayLabels:['Mo','Tu','We','Th','Fr','Sa','Su'],
  paceRange:'Usual easy pace (seconds/km, optional)',hrRange:'Usual easy heart-rate range (optional)',
};
const statusLabels:Record<string,[string,string]>={
  matched:['Susieta pagal datą','Matched by date'],changed:['Nukrypo nuo plano','Differs from plan'],possible_move:['Galimai perkelta','Possibly moved'],
  not_found:['Atlikto įrašo nėra','No matching log'],ambiguous:['Neaišku, kuri treniruotė','Ambiguous match'],unplanned:['Neplanuota','Unplanned'],
  rest:['Poilsis','Rest'],run_walk:['Lengvas bėgimas su ėjimu','Easy run–walk'],easy:['Lengvas bėgimas','Easy run'],race:['Varžybos','Race'],long:['Ilgasis lengvas bėgimas','Easy long run'],
  tempo:['Kontroliuojamas tempas','Controlled tempo'],intervals:['Trumpi intervalai','Short intervals'],race_review:['Varžybų diena. Įvertink pasirengimą.','Race day. Review readiness.'],
  hold:['Pasiūlymai pristabdyti','Suggestions paused'],reduced:['Mažesnis krūvis','Reduced load'],conservative:['Atsargesnis krūvis','Conservative load'],normal:['Įprastas krūvis','Normal load'],
  foundation:['Bazė','Foundation'],build:['Pasiruošimas','Build'],taper:['Krūvio mažinimas','Taper'], 'post-race':['Atsistatymas po varžybų','Post-race recovery'],
  'history-calibration':['Trumpa lengva pradžia, kol dar nėra patikimos krūvio istorijos.','A gentle start until there is a reliable training baseline.'],
  'history-calibration-checkin':['Prieš lengvą pradžią reikia šiandienos savijautos.','Today’s check-in is needed before a gentle start.'],
  'missing-checkin':['Pateik šiandienos savijautą.','Add today’s check-in.'],'limited-history':['Per mažai patvirtintos treniruočių istorijos.','Not enough verified training history.'],
  'limited-wellness':['Nėra pakankamai palyginamų atsistatymo matavimų.','Not enough comparable recovery readings.'],
  'small-progression':['Nuoseklus pastarųjų savaičių krūvis leidžia nedidelį didinimą.','Stable completed weeks allow a small progression.'],
  'post-race-protection':['Po įvykusių varžybų treniruotės laikinai nesiūlomos.','Running suggestions are temporarily paused after a recorded race.'],
  'reported-break-return':['Grįžimas po nurodytos pertraukos','Returning from a reported break'],
  'break-no-load-baseline':['Grįžimui trūksta naujausio bėgimo krūvio duomenų.','Not enough recent training load to advise a return.'],
  'break-checkin':['Prieš siūlant krūvį po pertraukos, įrašyk savijautą.','Add a check-in before getting a return-to-running suggestion.'],
  'post-race-checkin':['Prieš grįžtant prie krūvio trūksta dabartinės savijautos.','Add a current check-in before resuming training.'],
  'post-race-rest':['Po varžybų siūlomas mažesnis krūvis.','Lower load after the recorded race.'],
  'first-week-calibration':['Pirmąją savaitę išlaikomas neseniai atliktas krūvis.','In the first week, stay within recently observed load.'],
  'session-effort':['Po sunkesnės treniruotės intensyvesnis bėgimas atidedamas.','A harder recent session delays the next intense run.'],
  'effort-and-recovery':['Didelės pastangos ir atsistatymo signalai rodo, kad verta lengvinti.','Recent effort and recovery signals support easing off.'],
  'distance-and-effort':['Ilgesnis nei įprasta ir sunkus bėgimas mažina artimiausią krūvį.','A longer-than-usual, difficult run reduces upcoming load.'],
  'missing-comparable-effort':['Kol kas trūksta palyginamų pastangų įverčių.','There are not enough comparable effort ratings yet.'],
  'harder-than-planned':['Lengva treniruotė pagal tavo nurodytas pastangas buvo sunkesnė nei planuota.','Reported effort made this easy session harder than planned.'],
  'insufficient-evidence':['Pastangų palyginti negalima.','Not enough evidence to compare the effort.'],
  'no-clear-overrun':['Pagal įrašytas pastangas nėra aiškaus viršijimo.','No clear effort overrun in the reported evidence.'],
  'plan-not-known-before-run':['Planas nebuvo užfiksuotas iki bėgimo dienos.','The plan was not recorded before the activity date.'],
  'missing-effort-evidence':['Trūksta aiškaus pastangų įrašo.','No clear actual effort was recorded.'],
  'event-specific':['Artėjant startui treniruotės pritaikomos varžybų distancijai.','Sessions become specific to the race distance as race day approaches.'],
  'habitual-easy':['Trukmė remiasi įprastais lengvais bėgimais, nepadidinus savaitės krūvio.','Duration reflects habitual easy runs without increasing the week’s load.'],
  'recent-load':['Pastarųjų dienų krūvis riboja naujas treniruotes.','Recent training constrains upcoming load.'],
  'single-recovery-signal':['Vienas rodiklis nėra diagnozė; krūvio nedidiname.','One signal is not a diagnosis; load is not increased.'],
  'recovery-signals':['Keli signalai rodo, kad verta lengvinti.','Multiple signals support easing off.'],
  'injury-history':['Atsargiau dėl ankstesnės traumos.','More caution after a past injury.'],
  'threshold-guardrail':['Slenkstinė metodika ribojama saugos sumetimais.','Threshold work is constrained by safety limits.'],
  walk:['Ėjimas','Walk'],jog:['Lengvas bėgimas','Easy jog'],
  'initial-low-capacity':['Kol kas rinkis lengvą ėjimą, jei gali patogiai judėti.','For now, walk gently if you can move comfortably.'],
  warmup:['Apšilimas','Warm-up'],work:['Darbas','Work'],recovery:['Lengvai','Easy recovery'],cooldown:['Atvėsimas','Cool-down'],
};
const localDay=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10);
const inputClass='min-w-0 w-full rounded-lg border border-outline-variant bg-surface px-2 py-1';
function field(f:FormData,n:string){const s=f.get(n);return typeof s==='string'&&s.trim()?Number(s):undefined;}
function range(f:FormData,name:string){const lo=field(f,name+'lo'),hi=field(f,name+'hi');return lo!=null&&hi!=null?[lo,hi]:undefined;}
function split(f:FormData){const s=f.get('steps');return typeof s==='string'&&s.trim()?s.split(',').map(p=>Number(p.trim())):undefined;}
function diff(v:number|undefined,f:number,unit:string){return typeof v==='number'?(`${v>0?'+':''}${Number((v/f).toFixed(2))} ${unit}`):'—';}
export function AdaptiveCoachCard({initiallyOpen=false}:{initiallyOpen?:boolean}={}){
  const me=useMe();
  const isLt=me.language==='lt';
  const l=isLt?lt:en;
  const item=(k:string)=>statusLabels[k]?.[isLt?0:1]??null;
  const [open,setOpen]=useState(initiallyOpen);
  return <Card className="ritmas-adaptive">
    <header className="ritmas-adaptive-heading">
      <div><h1>{l.coachLabel}</h1></div>
      {!initiallyOpen&&<button className={btn.secondary} type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?(isLt?'Suskleisti':'Collapse'):l.show}</button>}
    </header>
    {open&&<AdaptiveCoachBody l={l} item={item}/>}
  </Card>;
}
function RunWeekdayFields({l,profile,schedule}:{l:typeof lt;profile:Profile|null|undefined;schedule:CoachData['scheduleDefaults']}){
  const firstDays=profile?.runWeekdays??(profile?WEEKDAYS_MON0.filter(n=>(profile.minutesByDay[n]??0)>=10):schedule?.runWeekdays??[]);
  const [days,setDays]=useState<number[]>(firstDays);
  const [longDays,setLongDays]=useState<number[]>(()=>[...(profile?.longRunDays??schedule?.longRunDays??[])].filter(n=>firstDays.includes(n)));
  const toggleDay=(n:number)=>{
    const next=toggleChoice(days,n);
    setDays(next);
    setLongDays(prev=>prev.filter(d=>next.includes(d)));
  };
  return <>
    <fieldset>
      <legend>{l.availableDays}</legend>
      <p className="mb-2 text-on-surface-variant">{l.availableHint}</p>
      <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3">
        {WEEKDAYS_MON0.map(n=><div key={n} className="flex items-center justify-between gap-2 rounded-lg border border-outline-variant px-3 py-2">
          <label className="flex items-center gap-2"><input name="runDay" type="checkbox" value={n} checked={days.includes(n)} onChange={()=>toggleDay(n)} />{l.dayLabels[n]}</label>
          <input type="number" aria-label={l.dayLabels[n]+' · '+l.minutes} placeholder={l.minutes} required={days.includes(n)} disabled={!days.includes(n)}
            min={10} max={180} step={1} name={'d'+n} defaultValue={((profile?.minutesByDay??schedule?.minutesByDay)?.[n]??0)>=10?(profile?.minutesByDay??schedule?.minutesByDay)?.[n]:undefined} className={inputClass+' max-w-24 disabled:opacity-40'}/>
        </div>)}
      </div>
    </fieldset>
    <p className="text-on-surface-variant">{l.pickHint}</p>
    <fieldset><legend>{l.longOptions}</legend><div className="flex flex-wrap gap-2">
      {WEEKDAYS_MON0.map(n=><label key={n} className={'flex items-center gap-1 rounded-lg border border-outline-variant px-3 py-2 '+(!days.includes(n)?'opacity-40':'')}>
        <input name="longDay" type="checkbox" value={n} disabled={!days.includes(n)} checked={longDays.includes(n)} onChange={()=>setLongDays(prev=>toggleChoice(prev,n))}/>{l.dayLabels[n]}
      </label>)}
    </div></fieldset>
  </>;
}
function AdaptiveCoachBody({l,item}:{l:typeof lt;item:(k:string)=>string|null}){
  const read=useApi<CoachData>('/api/adaptive-coach');
  const units=useMe().units;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string>();
  const [planRefresh,setPlanRefresh]=useState<'manual'|'run'|'duplicate'|'trial'|'trial-duplicate'|null>(null);
  const [selectedSessionDate,setSelectedSessionDate]=useState<string>();
  const [applyResult,setApplyResult]=useState<{created:number;replaced:number;skipped:number}|null>(null);
  // Without a saved profile the settings stay folded behind one short call to action.
  const [settingsOpen,setSettingsOpen]=useState(false);
  const perform=async(path:string,method:string,json?:unknown)=>{
    setBusy(true);setError(undefined);setPlanRefresh(null);setApplyResult(null);
    try {
      const result=await api<{inserted?:number}>('/api/adaptive-coach'+path,{method,json});
      if(path==='/time-trial')setPlanRefresh(result?.inserted===0?'trial-duplicate':'trial');
      if(path==='/runs')setPlanRefresh(result?.inserted===0?'duplicate':'run');
      read.reload();
    }
    catch(e){setError(errorText(e))}
    finally{setBusy(false)}
  };
  const applyWeek=async(replace=false)=>{
    if(replace&&!window.confirm(l===lt?'Pakeisti išsaugotas treniruotes kalendoriuje artimiausioms 7 dienoms?':'Replace saved calendar workouts for the next 7 days?'))return;
    setBusy(true);setError(undefined);
    try {const result=await api<{created:number;replaced:number;skipped:number}>('/api/adaptive-coach/apply',{method:'POST',json:{replace}});setApplyResult(result);read.reload();window.dispatchEvent(new Event('runn-plan-applied'));}
    catch(e){setError(errorText(e))}finally{setBusy(false)}
  };
  const submit=(fn:(f:FormData)=>void)=>(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();fn(new FormData(e.currentTarget));};
  const p=read.data?.profile;
  const schedule = p ?? read.data?.scheduleDefaults;
  const selectedNumbers=(form:FormData,name:string,allowed:readonly number[])=>{
    const checked=form.getAll(name);
    return allowed.filter(n=>checked.includes(String(n)));
  };
  const workout=read.data?.plan;
  const suggestions=workout?.status==='hold'?[]:workout?.sessions.filter(s=>s.minutes>0 || s.kind==='race_review')??[];
  const next=suggestions[0];
  const duration=(minutes:number)=>{
    const h=Math.floor(minutes/60),m=minutes%60;
    return [h?h+(l===lt?' val.':' h'):'',m?m+(l===lt?' min.':' min'):''].filter(Boolean).join(' ');
  };
  const paceLabel=(value:number)=>Math.floor(value/60)+':'+String(value%60).padStart(2,'0');
  const sessionPurpose=(kind:string)=>{
    const purposes:Record<string,string>={easy:l.sessionEasyPurpose,recovery:l.sessionRecoveryPurpose,long:l.sessionLongPurpose,tempo:l.sessionTempoPurpose,intervals:l.sessionIntervalsPurpose,run_walk:l.sessionRunWalkPurpose,race_review:l.sessionRaceReviewPurpose};
    return purposes[kind]??l.sessionEasyPurpose;
  };
  const week=workout?.status==='hold'?[]:Array.from({length:7},(_,i)=>{
    const date=addDays(workout?.date??new Date().toISOString().slice(0,10),i);
    return workout?.sessions.find(s=>s.date===date)??{date,kind:'unknown',minutes:0,qualityMinutes:0};
  });
  const selectedSession=week.find(s=>s.date===selectedSessionDate&&s.minutes>0)??week.find(s=>s.minutes>0);
  type WeekSession = (typeof week)[number];
  const distanceOf=(s:WeekSession)=>s.targetDistanceM??s.habitual?.approxDistanceM??s.declaredDistanceM;
  const exerciseCount=week.filter(s=>s.minutes>0).length;
  const exerciseDistances=week.filter(s=>s.minutes>0).map(distanceOf);
  const allDistance=exerciseDistances.length>0&&exerciseDistances.every(v=>v!=null)
    ? exerciseDistances.reduce<number>((total,v)=>total+(v??0),0) : undefined;
  const workoutAmount=(s:WeekSession)=>distanceOf(s)!=null?'≈ '+formatDistance(distanceOf(s),units):duration(s.minutes);
  const hrGuidance=(s:WeekSession)=>s.hrCeiling!=null?(l===lt?'iki ':'up to ')+s.hrCeiling+' bpm':s.hr?s.hr.join('–')+' bpm':undefined;
  const reasons=workout?.reasons??[];
  const safetyHold=reasons.includes('urgent-symptoms')||reasons.includes('pain-hold')||reasons.includes('adult-scope');
  const needsCheckin=!next&&!safetyHold&&(reasons.includes('history-calibration-checkin')||reasons.includes('post-race-checkin')||reasons.includes('break-checkin'));
  const needsBackground=!next&&!needsCheckin&&!safetyHold&&(reasons.includes('initial-background-stale')||reasons.includes('initial-background-incomplete')||reasons.includes('limited-history')&&!reasons.includes('initial-low-capacity')&&!reasons.includes('break-no-load-baseline'));
  const visibleReason=['initial-low-capacity','pain-reduce','fatigue-reduce','post-race-protection','break-no-load-baseline','recovery-signals','distance-and-effort','effort-and-recovery','session-effort','recent-load','limited-history'].find(k=>reasons.includes(k));
  if(!read.data) return <p className="mt-3" role={read.error?'alert':'status'}>{read.error??'…'}</p>;
  const checkinForm=<form className="mt-2 grid gap-2 sm:grid-cols-2" onSubmit={submit(f=>{
    void perform('/check-in','POST',{fatigue:field(f,'fatigue'),pain:f.get('pain'),breakDays:field(f,'breakDays')});
  })}>
    <label>{l.fatigue}<input name="fatigue" required type="number" min={1} max={5} className={inputClass}/></label>
    <label>{l.pain}<select name="pain" required defaultValue="" className={inputClass}><option value="" disabled>{l.select}</option>{(['none','mild','worsening','gait','urgent'] as const).map(k=><option key={k} value={k}>{l[k]}</option>)}</select></label>
    <label>{l.breakDays}<input name="breakDays" type="number" min={7} max={365} className={inputClass}/></label>
    <button className={btn.secondary} disabled={busy}>{l.save}</button>
  </form>;
  return <div className="ritmas-adaptive-body">
    <MacrocycleOutline outline={read.data.macrocycle} lang={l===lt?'lt':'en'} daysToRace={read.data.racePreparation?.daysToRace}/>
    {p&&workout&&<section className="ritmas-plan" aria-busy={read.loading||busy}>
      <div className="ritmas-plan-lead">
        <div><p className="ritmas-kicker">{l.plan}</p>
          <h2>{exerciseCount===1?(l===lt?'Artimiausia treniruotė':'Next workout'):(l===lt?'Savaitės planas':'Weekly plan')}</h2>
          {exerciseCount>1&&<p className="ritmas-overview-hint">{exerciseCount} {l===lt?'tren.':'workouts'}{allDistance!=null?' · ≈ '+formatDistance(allDistance,units):''}</p>}
        </div>
        <button type="button" className={btn.secondary} disabled={read.loading||busy}
          onClick={()=>{setError(undefined);setPlanRefresh('manual');read.reload();}} aria-label={l.refreshPlan}>{l.update}</button>
      </div>
      {exerciseCount===1&&reasons.includes('rolling-session-capacity')&&<p className="ritmas-overview-hint">
        {l===lt?'Pagal pastarųjų bėgimų krūvį šią savaitę telpa viena treniruotė.':'Your recent load leaves room for one session this week.'}
      </p>}
      {exerciseCount===1&&!reasons.includes('rolling-session-capacity')&&reasons.includes('limited-session-capacity')&&<p className="ritmas-overview-hint">
        {l===lt?'Daugiau tinkamų treniruočių dienų šiame laikotarpyje nėra.':'No other suitable training days fit this period.'}
      </p>}
      {next&&workout.status==='reduced'&&visibleReason&&<p className="ritmas-overview-hint">{item(visibleReason)}</p>}
      <p role="status" className="sr-only">{planRefresh&&(planRefresh==='run'?l.runSaved+' ':planRefresh==='duplicate'?l.runDuplicate+' ':planRefresh==='trial'?l.trialSaved+' ':planRefresh==='trial-duplicate'?l.trialDupe+' ':'')}
        {read.loading?l.pendingPlan:!read.error&&planRefresh?l.updatedPlan:''}</p>
      {read.error&&<p role="alert" className="text-error">{read.error}</p>}
      {workout.reasons.includes('urgent-symptoms')?<p className="ritmas-alert" role="alert">{l.urgentHint}</p>:workout.reasons.includes('pain-hold')?<p className="ritmas-alert">{l.concern}</p>:workout.reasons.includes('adult-scope')&&<p>{l.noAge}</p>}
      {needsBackground&&<div className="space-y-2">
        <p>{l===lt?'Patikslink, kaip dažnai ir kiek laiko dabar bėgi.':'Add your current running frequency and typical run duration.'}</p>
        <a className={btn.secondary} href="#/welcome">{l===lt?'Atnaujinti klausimyną':'Update questionnaire'}</a>
      </div>}
      {!next&&!needsCheckin&&!needsBackground&&!safetyHold&&<p>{visibleReason?item(visibleReason):(l===lt?'Šiam laikotarpiui nėra suplanuotų bėgimų.':'There are no suggested runs in this period.')}</p>}
      {needsCheckin&&<div className="mt-3"><p>{reasons.includes('post-race-checkin')?item('post-race-checkin'):reasons.includes('break-checkin')?item('break-checkin'):l.checkToStart}</p>{checkinForm}</div>}
      {week.length>0&&<ol className="ritmas-plan-list">{week.map(s=>{
        const isSelected=selectedSession?.date===s.date;
        return <li key={s.date} data-rest={s.minutes===0||undefined}>
          {s.minutes>0?(
            <button type="button" className="ritmas-plan-session-select" aria-pressed={isSelected}
              aria-controls="ritmas-selected-session" onClick={()=>setSelectedSessionDate(s.date)}>
              <span className="ritmas-plan-row"><span className="ritmas-plan-date">{formatDate(s.date,{weekday:'short',month:'short',day:'numeric'})}</span>
                <strong>{item(s.kind)}</strong><span className="ritmas-plan-time">{workoutAmount(s)}</span></span>
              {hrGuidance(s)&&<span className="ritmas-overview-hint">{hrGuidance(s)}</span>}
            </button>
          ):<div className="ritmas-plan-row"><span className="ritmas-plan-date">{formatDate(s.date,{weekday:'short',month:'short',day:'numeric'})}</span>
            <strong>{s.kind==='unknown'?(l===lt?'Treniruotė nepaskirta':'No workout assigned'):item(s.kind)}</strong></div>}
        </li>;
      })}</ol>}
      {selectedSession&&<section id="ritmas-selected-session" className="ritmas-session-details-card" aria-live="polite">
        <div className="ritmas-session-detail-heading">
          <div><p className="ritmas-kicker">{l.sessionPurpose}</p><h3>{item(selectedSession.kind)}</h3></div>
          <span className="ritmas-plan-time">{workoutAmount(selectedSession)}</span>
        </div>
        <p>{sessionPurpose(selectedSession.kind)}</p>
        <div className="ritmas-session-metrics">
          {selectedSession.rpe&&<div><span>{l.sessionEffort}</span><strong>{selectedSession.rpe.join('–')}/10</strong></div>}
          {selectedSession.pace&&<div><span>{l.sessionPace}</span><strong>{selectedSession.pace.map(paceLabel).join('–')} min/km</strong></div>}
          {hrGuidance(selectedSession)&&<div><span>{l.sessionHr}</span><strong>{hrGuidance(selectedSession)}</strong></div>}
        </div>
        {selectedSession.steps&&selectedSession.steps.length>0&&<div>
          <p className="ritmas-kicker">{l.sessionStructure}</p>
          <ol className="ritmas-session-steps">{selectedSession.steps.map((step,i)=><li key={i}>
            <span>{step.kind==='work'&&selectedSession.qualityMinutes===0?(l===lt?'Pokalbio tempu':'Conversational pace'):item(step.kind)}</span><strong>{step.distanceM?formatDistance(step.distanceM,units):duration(step.minutes)}</strong>
          </li>)}</ol>
        </div>}
      </section>}
    </section>}
    {p&&workout&&week.some(s=>s.minutes>0&&s.kind!=='race_review')&&<div className="flex flex-wrap items-center gap-2">
      <button type="button" className={btn.primary} disabled={busy||read.loading} onClick={()=>void applyWeek(false)}>{l===lt?'Įtraukti savaitę į kalendorių':'Add week to calendar'}</button>
      <button type="button" className={btn.secondary} disabled={busy||read.loading} onClick={()=>void applyWeek(true)}>{l===lt?'Pakeisti artimiausią savaitę':'Replace next week'}</button>
      {applyResult&&<p role="status" className="w-full text-sm text-on-surface-variant">{l===lt?`Įrašyta ${applyResult.created}, pakeista ${applyResult.replaced}, praleista ${applyResult.skipped}.`:`Saved ${applyResult.created}, replaced ${applyResult.replaced}, skipped ${applyResult.skipped}.`}</p>}
    </div>}
    {error&&<p role="alert" className="text-error">{error}</p>}
    {!p&&!settingsOpen&&<section className="ritmas-plan">
      <h2>{l===lt?'Paruošk pirmą savaitę':'Set up your first week'}</h2>
      <p className="ritmas-overview-hint">{l===lt?'Pasirink bėgimo dienas ir laiką, ir RUNN treneris sudarys savaitę.':'Choose your running days and time, and the RUNN coach plans your week.'}</p>
      <button type="button" className={btn.primary} onClick={()=>setSettingsOpen(true)}>{l===lt?'Pradėti':'Start'}</button>
    </section>}
    <details className="ritmas-editor" open={settingsOpen||undefined} onToggle={e=>setSettingsOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="font-semibold">{l.settings}</summary>
      <div className="mt-3 space-y-3">
    {p&&!needsCheckin&&<details className="ritmas-editor"><summary className="font-semibold">{l.check}</summary>{checkinForm}</details>}

    <details className="ritmas-editor" open={!p}>
      <summary className="font-semibold">{l.options}</summary>
      <form key={p?'saved':'setup'} className="mt-2 space-y-3" onSubmit={submit(f=>{
        // Once set up, a runner edits personal facts only; the plan settings go back unchanged.
        const runWeekdays=p?p.runWeekdays:selectedNumbers(f,'runDay',WEEKDAYS_MON0);
        if(!p&&!runWeekdays?.length){setError(l.pickAtLeastOneDay);return;}
        const fatigue=field(f,'initialFatigue'),pain=f.get('initialPain');
        if(!p&&Boolean(fatigue)!=Boolean(pain)){setError(l===lt?'Pažymėk ir nuovargį, ir ar šiuo metu skauda.':'Enter both fatigue and whether you have pain.');return;}
        void perform('/profile','PUT',{consent:f.has('consent'),importedHistoryConsent:f.has('consent'),timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,initialCheckIn:!p&&fatigue!=null&&pain?{fatigue,pain}:undefined,useGpsRecordings:f.has('gps-recordings'),age:field(f,'age'),experienceMonths:field(f,'xp'),pastInjury:f.has('injury'),method:p?.method??'pyramidal',focus:p?p.focus:f.get('focus'),runWeekdays,minutesByDay:p?p.minutesByDay:Array.from({length:7},(_,i)=>runWeekdays?.includes(i)?field(f,'d'+i):0),sessionsPerWeekOptions:p?p.sessionsPerWeekOptions:selectedNumbers(f,'weekly',PLAN_COUNTS),longRunDays:p?p.longRunDays:selectedNumbers(f,'longDay',WEEKDAYS_MON0).filter(n=>runWeekdays?.includes(n)),easyPace:p?p.easyPace:range(f,'pace'),easyHr:p?p.easyHr:range(f,'hr'),maxHr:f.get('maxHrChoice')==='unknown'?null:field(f,'maxHr'),maxHrSource:f.has('maxHrSource')?f.get('maxHrSource'):undefined});
      })}>
        <div className="grid gap-2 sm:grid-cols-3">
          <label>{l.age}<input required type="number" min={18} max={100} name="age" defaultValue={p?.age} className={inputClass}/></label>
          <label>{l.xp}<input required type="number" min={0} max={1000} name="xp" defaultValue={p?.experienceMonths} className={inputClass}/></label>
        </div>
        {!p&&<label className="block">{l.priority}<select name="focus" defaultValue={schedule?.focus??'balanced'} className={inputClass}><option value="balanced">{l.balanced}</option><option value="speed">{l.speed}</option><option value="endurance">{l.endurance}</option></select></label>}
        {!p&&<fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="font-semibold">{l.check}</legend>
          <label>{l.fatigue}<input name="initialFatigue" type="number" min={1} max={5} className={inputClass}/></label>
          <label>{l.pain}<select name="initialPain" defaultValue="" className={inputClass}><option value="">{l.select}</option>{(['none','mild','worsening','gait','urgent'] as const).map(k=><option key={k} value={k}>{l[k]}</option>)}</select></label>
        </fieldset>}
        <MaxHrFields lt={l===lt} initial={p?.maxHr===undefined?schedule?.maxHr:p.maxHr} initialSource={p?.maxHr===undefined?schedule?.maxHrSource:p.maxHrSource} deviceMaxHr={schedule?.deviceMaxHr??p?.deviceMaxHr} inputClass={inputClass}/>
        {p?<p className="text-on-surface-variant">{l===lt?'Plano nustatymus (dienas, laiką, bėgimų skaičių ir kryptį) keičia plano treneris.':'The plan’s trainer changes the plan settings (days, time, number of runs and focus).'}</p>:<>
        <RunWeekdayFields l={l} profile={p} schedule={read.data.scheduleDefaults} />
        <fieldset><legend>{l.weeklyOptions}</legend><div className="flex flex-wrap gap-2">
          {PLAN_COUNTS.map(n=><label key={n} className="flex items-center gap-1 rounded-lg border border-outline-variant px-3 py-2"><input name="weekly" type="checkbox" value={n} defaultChecked={schedule?.sessionsPerWeekOptions?.includes(n)}/>{n}</label>)}
        </div></fieldset>
        <details className="ritmas-subdetails"><summary>{l.extra}</summary>
        <div className="grid gap-2 sm:grid-cols-2">{([['pace',l.paceRange,150,900],['hr',l.hrRange,55,220]] as const).map(([k,title,min,max])=>
          <fieldset key={k}><legend>{title}</legend><div className="grid grid-cols-2 gap-2"><input aria-label={title+' min'} type="number" min={min} max={max} name={k+'lo'} className={inputClass}/><input aria-label={title+' max'} type="number" min={min} max={max} name={k+'hi'} className={inputClass}/></div></fieldset>)}</div></details>
        </>}
        <label className="flex items-start gap-2"><input name="injury" type="checkbox" defaultChecked={p?.pastInjury}/>{l.injured}</label>
        <label className="flex items-start gap-2"><input name="gps-recordings" type="checkbox" defaultChecked={p?.useGpsRecordings??false}/>
          {l===lt?'Naudoti mano išsaugotų RUNN GPS bėgimų trukmę ir atstumą privačiam planui':'Use the time and distance of my saved RUNN GPS runs for my private plan'}</label>
        <label className="flex items-start gap-2"><input required name="consent" type="checkbox"/>{l.consent}</label>
        <button className={btn.primary} disabled={busy}>{l.save}</button>
      </form>
    </details>
    {p&&<details className="ritmas-subdetails">
      <summary>{l===lt?'Duomenys ir istorija':'Data and history'}</summary>
      <div className="mt-2 space-y-3">
    {p&&Boolean(read.data.loggedHistory?.length)&&<details className="ritmas-editor">
      <summary className="font-semibold">{l===lt?'Įrašyti bėgimai':'Logged runs'}</summary>
      <dl className="grid gap-3 sm:grid-cols-2">{read.data.loggedHistory?.map(w=><div key={w.days}>
        <dt>{formatDate(w.from,{month:'short',day:'numeric'})} – {formatDate(w.through,{month:'short',day:'numeric'})}</dt>
        <dd>{w.runs} {l===lt?'bėg.':'runs'}{w.seconds!==null?' · '+duration(Math.round(w.seconds/60)):''}{w.distanceM!==null?' · '+formatDistance(w.distanceM,units):''}</dd>
      </div>)}</dl>
    </details>}
    {p&&workout?.recoveryEvidence&&<RecoveryDecisionPanel evidence={workout.recoveryEvidence} returnEvidence={workout.returnEvidence} reasons={workout.reasons} status={workout.status} lt={l===lt} reasonLabel={item}/>}
    {p&&read.data.decisionHistory&&<CoachDecisionJournal history={read.data.decisionHistory} lt={l===lt} busy={busy} item={item}
      act={on=>void perform('/decision-history',on?'PUT':'DELETE',on?{consent:true}:undefined)}/>}
    {p&&read.data.racePreparation&&<PreparationEvidence e={read.data.racePreparation} lang={l===lt?'lt':'en'}/>}

      <details className="ritmas-editor"><summary className="font-semibold">{l.add} · {read.data.recorded??0}</summary><form className="mt-2 grid gap-2 sm:grid-cols-4" onSubmit={submit(f=>{const km=field(f,'km'),intended=f.get('intended');
        const text=String(f.get('steadySplits')??'').trim();
        const lines=text?text.split(/\r?\n/):[];
        const measurements=lines.map((line,i)=>{
          const m=/^\s*(\d{3,4})\s*;\s*(\d{2,3})\s*$/.exec(line);
          return m?{km:i+1,elapsedS:Number(m[1]),avgHr:Number(m[2])}:null;
        });
        if(lines.length&&(!f.has('steadyConfirm')||measurements.some(x=>x===null)||lines.length!==Math.floor(km??0))){setError(l.steadyError);return;}
        const {context,missingDevice}=readRunContext(f);
        if(missingDevice){setError(l===lt?'Įrašyk dinamikos matavimo įrenginį.':'Enter the device used to measure running dynamics.');return;}
        const steadyMeasurement=lines.length?{originalMeasurement:true,steady:true,flat:true,continuous:true,comparableConditions:true,comparisonGroup:field(f,'steadyGroup'),splits:measurements}:undefined;
        void perform('/runs','POST',{ownData:f.has('owned'),runs:[{date:f.get('date'),kind:f.get('kind')||undefined,seconds:Math.round((field(f,'time')??0)*60),distanceM:km==null?undefined:km*1000,avgHr:field(f,'hr'),activityMaxHr:field(f,'activityMaxHr'),rpe:field(f,'rpe'),perceivedActual:intended==='easy'||intended==='hard'?intended:undefined,hard:intended==='easy'?false:intended==='hard'?true:undefined,intervals:split(f),steadyMeasurement,context}]});})}>
        <label>{l.date}<input name="date" type="date" required max={localDay()} defaultValue={localDay()} className={inputClass}/></label>
        <label>{l.plannedKind}<select name="kind" className={inputClass}><option value="">{l.unknownLoad}</option>{(['recovery','easy','long','tempo','intervals'] as const).map(k=><option key={k} value={k}>{item(k)}</option>)}</select></label>
        <label>{l.time}<input name="time" type="number" required min={1} max={1080} step={0.1} className={inputClass}/></label>
        <label>{l.dist}<input name="km" type="number" min={0.01} max={200} step={0.01} className={inputClass}/></label>
        <label>{l.hr}<input name="hr" type="number" min={40} max={240} className={inputClass}/></label>
        <label>{l===lt?"Veiklos pulso pikas (bpm)":"Activity peak heart rate (bpm)"}<input name="activityMaxHr" type="number" min={40} max={240} className={inputClass}/></label>
        <label className="sm:col-span-2">{l.intendedLoad}<select name="intended" defaultValue="unknown" className={inputClass}>
          <option value="unknown">{l.unknownLoad}</option><option value="easy">{l.easyLoad}</option><option value="hard">{l.hardLoad}</option>
        </select></label>
        <label className="sm:col-span-2">{l.rpe}<input name="rpe" type="number" min={1} max={10} step={1} className={inputClass}/><span className="block text-xs text-on-surface-variant">{l.rpeHint}</span></label>
        <label className="sm:col-span-2">{l.steps}<input name="steps" maxLength={150} className={inputClass}/></label>
        <details className="ritmas-subdetails sm:col-span-4">
          <summary>{l.steadyTitle}</summary>
          <label className="block text-xs">{l.steadyHelp}<textarea name="steadySplits" rows={4} maxLength={1000} className={inputClass}/></label>
          <label className="mt-2 block text-xs"><input type="checkbox" name="steadyConfirm"/> {l.steadyConfirm}</label>
          <label className="mt-2 block text-xs">{l.steadyGroup}<select name="steadyGroup" className={inputClass}>
            <option value="">{l.steadyGroupNone}</option>{Array.from({length:8},(_,i)=><option key={i+1} value={i+1}>{l.steadyGroupOption} {i+1}</option>)}
          </select><span className="text-on-surface-variant">{l.steadyGroupHint}</span></label>
        </details>
        <RunContextFields lt={l===lt} inputClass={inputClass}/>
        <label className="sm:col-span-3"><input name="owned" type="checkbox" required/> {l.owned}</label>
        <button className={btn.secondary} disabled={busy}>{l.save}</button>
      </form></details>
      <details className="ritmas-editor"><summary className="font-semibold">{l.trialTitle}</summary>
        <p className="mt-1 text-sm">{l.trialHint}</p>
        <form className="mt-2 grid gap-2 sm:grid-cols-2" onSubmit={submit(f=>{
          const end=new Date(String(f.get('trialEnd')??''));
          if(!Number.isFinite(end.getTime()))return;
          void perform('/time-trial','POST',{ownData:f.has('trialConfirm'),continuous:f.has('trialConfirm'),maximal:f.has('trialConfirm'),
            endedAt:end.toISOString(),elapsedS:field(f,'trialSeconds'),distanceM:field(f,'trialDistance'),measurement:f.get('trialMeasurement'),conditionsKey:f.get('trialKey')});
        })}>
          <label>{l.trialDate}<input name="trialEnd" type="datetime-local" required className={inputClass}/></label>
          <label>{l.trialSeconds}<input name="trialSeconds" type="number" min={120} max={900} required className={inputClass}/></label>
          <label>{l.trialMetres}<input name="trialDistance" type="number" min={200} max={8000} step={0.1} required className={inputClass}/></label>
          <label>{l.trialMethod}<select name="trialMeasurement" required className={inputClass} defaultValue=""><option value="" disabled>{l.select}</option><option value="marked-track">{l.trialTrack}</option><option value="measured-course">{l.trialCourse}</option><option value="calibrated-treadmill">{l.trialTreadmill}</option></select></label>
          <label className="sm:col-span-2">{l.trialKey}<input name="trialKey" required maxLength={32} className={inputClass}/></label>
          <label className="sm:col-span-2"><input name="trialConfirm" type="checkbox" required/> {l.trialConfirm}</label>
          <button className={btn.secondary} disabled={busy}>{l.save}</button>
        </form>
      </details>
      <details className="ritmas-editor"><summary className="font-semibold">{l.completedRace}</summary>
        <p className="mt-1">{l.completedNote}</p>
        <form className="mt-2 grid gap-2 sm:grid-cols-2" onSubmit={submit(f=>{void perform('/completed-race','POST',{ownData:f.has('owned'),date:f.get('date'),distanceM:Math.round((field(f,'raceKm')??0)*1000)});})}>
          <label>{l.date}<input name="date" type="date" required max={localDay()} defaultValue={localDay()} className={inputClass}/></label>
          <label>{l.dist}<input name="raceKm" type="number" required min={0.8} max={200} step={0.001} className={inputClass}/></label>
          <label className="sm:col-span-2"><input name="owned" type="checkbox" required/> {l.owned}</label>
          <button className={btn.secondary} disabled={busy}>{l.save}</button>
        </form>
        {read.data.completedRaces?.length? <ul className="mt-2">{read.data.completedRaces.map(r=><li key={r.date+':'+r.distanceM}>{r.date} · {r.distanceM/1000} km</li>)}</ul>:null}
      </details>
      <details className="ritmas-editor"><summary className="font-semibold">{l.planned}</summary><form className="mt-2 grid gap-2 sm:grid-cols-3" onSubmit={submit(f=>{const km=field(f,'km'),mins=field(f,'time');void perform('/planned','POST',{ownData:f.has('owned'),plans:[{date:f.get('date'),kind:f.get('kind'),seconds:mins==null?undefined:Math.round(mins*60),distanceM:km==null?undefined:km*1000,avgHr:field(f,'hr'),pace:field(f,'pace'),intervals:split(f)}]});})}>
        <label>{l.date}<input name="date" type="date" required defaultValue={localDay()} className={inputClass}/></label>
        <label>{l.plannedKind}<select name="kind" className={inputClass}>{['easy','long','tempo','intervals','recovery','race','rest'].map(k=><option key={k} value={k}>{item(k)}</option>)}</select></label>
        <label>{l.time}<input name="time" type="number" min={1} max={1080} step={0.1} className={inputClass}/></label>
        <label>{l.dist}<input name="km" type="number" min={0.01} max={200} step={0.01} className={inputClass}/></label>
        <label>{l.plannedPace}<input name="pace" type="number" min={130} max={1200} className={inputClass}/></label>
        <label>{l.hr}<input name="hr" type="number" min={40} max={240} className={inputClass}/></label>
        <label className="sm:col-span-3">{l.steps}<input name="steps" maxLength={150} className={inputClass}/></label>
        <label className="sm:col-span-3"><input name="owned" type="checkbox" required/> {l.owned}</label>
        <button className={btn.secondary} disabled={busy}>{l.save}</button>
      </form></details>
      <details className="ritmas-editor"><summary className="font-semibold">{l.recovery}</summary><form className="mt-2 grid gap-2 sm:grid-cols-3" onSubmit={submit(f=>{const hr=field(f,'sleep');void perform('/wellness','POST',{ownData:f.has('owned'),date:f.get('date'),source:f.get('source'),hrvMs:field(f,'hrv'),restingHr:field(f,'rhr'),sleepS:hr==null?undefined:Math.round(hr*3600)});})}>
        <label>{l.date}<input name="date" type="date" required max={localDay()} defaultValue={localDay()} className={inputClass}/></label>
        <label className="sm:col-span-2">{l.source}<input name="source" placeholder={l.sourceHint} required maxLength={40} className={inputClass}/></label>
        <label>{l.sleep}<input name="sleep" type="number" min={1} max={20} step={0.1} className={inputClass}/></label>
        <label>{l.rhr}<input name="rhr" type="number" min={25} max={130} className={inputClass}/></label>
        <label>{l.hrv}<input name="hrv" type="number" min={1} max={300} step={0.1} className={inputClass}/></label>
        <label className="sm:col-span-3"><input name="owned" type="checkbox" required/> {l.owned}</label>
        <button className={btn.secondary} disabled={busy}>{l.save}</button>
      </form></details>
      <details className="ritmas-editor"><summary className="font-semibold">{l.past}</summary>{!read.data.comparison?.length?<p>{l.empty}</p>:<ul className="space-y-2 pt-2">{read.data.comparison.map(c=><li key={(c.planned?.id??'')+':'+(c.actual?.id??'')} className="rounded-lg border border-outline-variant p-2">
        <p>{c.planned?.date??c.actual?.date} · {item(c.status)}{c.status==='possible_move'&&c.actual?' → '+c.actual.date:''}{c.actual?.rpe!=null?' · RPE '+c.actual.rpe+'/10':''}</p>
        {c.intent&&<p className="text-sm">{item(c.intent.status)}</p>}
        {c.delta&&<p>Δ {diff(c.delta.distanceM,1000,'km')} · {diff(c.delta.durationS,60,'min.')} · {diff(c.delta.paceSPerKm,1,'s/km')} · {diff(c.delta.avgHr,1,'bpm')}{c.delta.intervalCount!=null&&<> · Δ {c.delta.intervalCount} × {c.delta.intervalDurationS?.join(', ')} s</>}</p>}
      </li>)}</ul>}</details>
      <button className={btn.secondary} type="button" disabled={busy} onClick={()=>{if(window.confirm(l.confirm))void perform('','DELETE')}}>{l.delete}</button>
      </div>
    </details>}
      </div>
    </details>
  </div>;
}

