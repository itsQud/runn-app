import { prescribeSession } from './sessionPrescription.ts';
import { isOwnerRunSource } from './recordedRunSummary.ts';
import { easyZoneFromMeasuredMax, type MaxHrSettings } from './maxHeartRate.ts';
import type { RunningBackground } from '../../src/lib/runningBackground.ts';
import { activityLocalDay, addDays, daysBetween, eachDay, weekdayMon0 } from '../analytics/dates.ts';

import { habitualEasy, applyHabitualEasy, habitualLong, applyHabitualLong, type HabitualKind } from './habitualEasy.ts';
import { recoveryContext } from './recoveryContext.ts';
import { returnContext } from './returnContext.ts';
import { goalWindows } from './macrocycle.ts';
import { eventBlock, raceSpecificity, type TrainingFocus, type RaceBand } from './specificity.ts';

import { calibrateBlock, familiarDose, isDemanding } from './sessionRhythm.ts';

export const VERSION = 'adaptive-0.4.12';
export type Method = 'pyramidal' | 'polarized' | 'threshold';
export type Goal = { date: string; distanceM: number };
export type CheckIn = { fatigue: number; pain: 'none' | 'mild' | 'worsening' | 'gait' | 'urgent'; breakDays?:number };
export type Profile = MaxHrSettings & {
  age?: number; experienceMonths?: number; method: Method; minutesByDay: number[];
  sessionsPerWeekOptions?: number[]; runWeekdays?: number[]; longRunDays?: number[];
  timeZone?:string; pastInjury: boolean; useGpsRecordings?:boolean; importedHistoryConsent?:boolean; focus?: TrainingFocus; easyPace?: [number, number]; easyHr?: [number, number];
};
export type Timed<T> = T & { happenedAt: string; knownAt: string };
export type Run = { kind?: 'recovery'|'easy'|'long'|'tempo'|'intervals'; id: string; date: string; seconds?: number; distanceM?: number; avgHr?: number; activityMaxHr?: number; sources?: string[]; perceivedActual?:'easy'|'hard'; hard?: boolean; rpe?: number; intervals?: number[] };
export type Wellness = { date: string; source: string; hrvMs?: number; restingHr?: number; sleepS?: number };
export type PlanKind = 'rest' | 'run_walk' | 'easy' | 'long' | 'tempo' | 'intervals' | 'race_review';
export type Session = { date: string; kind: PlanKind; minutes: number; qualityMinutes: number; declaredDistanceM?:number; targetDistanceM?:number; hrCeiling?:number; rpe?: [number,number]; habitual?: {kind:HabitualKind;minutes:number;samples:number;weeks:number;approxDistanceM?:number}; pace?: [number,number]; hr?: [number,number]; steps?: {kind: 'warmup'|'work'|'recovery'|'cooldown'|'walk'|'jog'; minutes: number; distanceM?:number}[] };
export type Plan = {
  version: string; date: string; asOf: string; status: 'hold' | 'reduced' | 'conservative' | 'normal';
  phase: 'foundation' | 'build' | 'taper' | 'post-race';
  raceBand?: RaceBand; focus: TrainingFocus;
  recoveryEvidence: ReturnType<typeof recoveryContext>;
  returnEvidence?: ReturnType<typeof returnContext>;
  reasons: string[]; sessions: Session[]; stats: { runs: number; weeksWithRuns: number; priorWeeklyMinutes: number | null; longestPriorMinutes: number | null; wellnessDays: number; longestPriorMeters: number | null }; limitedByHistory: boolean;
  basis?: { questionnaire: boolean; recordedRuns: number };
};
export type Input = {
  asOf: string; date: string; profile: Timed<Profile>; goal?: Timed<Goal>;
  checkIns: Timed<CheckIn>[]; runs: Timed<Run>[]; wellness: Timed<Wellness>[];
  completedRaces?:Timed<Goal>[];
  historyCoverage?:readonly {from:string;through:string}[];
  planned?:Timed<Planned>[];
  calibrationStartedOn?: string;
  initialBackground?:Timed<{answer:RunningBackground}>;
  blockedDays?: string[]; reducedDays?: string[];
};

export const known = (event: { happenedAt: string; knownAt: string }, cutoff: string) => {
  const values = [event.happenedAt, event.knownAt, cutoff].map(Date.parse);
  return values.every(Number.isFinite) && values[0] <= values[1] && values[1] <= values[2];
};
const median = (a: number[]) => {const s=[...a].sort((x,y)=>x-y);return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;};
const adequate = (x: number | undefined): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;
const distinct = <T>(arr: T[], id: (v: T) => string) => [...new Map(arr.map(v=>[id(v),v])).values()];
/** A coverage certificate is required for every day; missing logs are not rest. */
function closedLoadJump(input:Input){
  const first=addDays(input.date,-weekdayMon0(input.date)-28);
  const last=addDays(first,27);
  const spans=input.historyCoverage??[];
  if(!spans.length||!eachDay(first,last).every(d=>spans.some(r=>r.from<=d&&d<=r.through)))return false;
  const rows=distinct(input.runs.filter(r=>r.date>=first&&r.date<=last&&known(r,input.asOf)&&adequate(r.seconds)),r=>r.id);
  const weeks=Array.from({length:4},(_,i)=>rows.filter(r=>Math.floor(daysBetween(first,r.date)/7)===i));
  if(weeks.slice(0,3).some(w=>new Set(w.map(r=>r.date)).size<2))return false;
  const minutes=weeks.map(w=>w.reduce((n,r)=>n+r.seconds!/60,0));
  const days=weeks.map(w=>new Set(w.map(r=>r.date)).size);
  const baseline=median(minutes.slice(0,3));
  const frequency=median(days.slice(0,3));
  // Local conservative review triggers, not injury-risk or universal progression rules.
  return (minutes[3]>=baseline*1.35&&minutes[3]-baseline>=30)||days[3]-frequency>=2;
}
/** Contextual signals, not health thresholds. A single high or missing HR never changes load by itself. */
function recentEffort(input:Input, runs:Timed<Run>[], byDate:Map<string,Timed<Run>[]>) {
  const comparedPlans=(input.planned??[]).filter(p=>known(p,input.asOf));
  const recent=runs.filter(r=>daysBetween(r.date,input.date)<=2);
  let reportedHard=false, disproportionate=false, longerAndHarder=false, noteworthyHr=false;
  for (const r of recent) {
    // A date-only run can be compared for safety only against a plan recorded before that day.
    // Two runs on a day do not establish which run fulfilled the plan.
    const plan=byDate.get(r.date)?.length===1
      ? comparedPlans.filter(p=>p.date===r.date&&p.knownAt.slice(0,10)<r.date)
          .sort((a,b)=>a.knownAt.localeCompare(b.knownAt)).at(-1)
      : undefined;
    const easy=plan ? ['easy','recovery','long'].includes(plan.kind) : r.hard===false;
    const highRpe=adequate(r.rpe)&&r.rpe>=7&&r.rpe<=10;
    const hard=r.hard===true||r.perceivedActual==='hard'||highRpe;
    if(hard) reportedHard=true;
    const hasHr=adequate(r.avgHr)&&r.avgHr>=40&&r.avgHr<=240;
    let hrHigh=false;
    const easyTop=input.profile.easyHr?.[1];
    if(easy&&hasHr&&adequate(easyTop)) hrHigh=r.avgHr!>=easyTop+8;
    const biggerThanPlan=plan!=null&&plan.kind!=='rest'&&(
      (adequate(plan.seconds)&&adequate(r.seconds)&&r.seconds>plan.seconds*1.2)||
      (adequate(plan.distanceM)&&adequate(r.distanceM)&&r.distanceM>plan.distanceM*1.2));
    const previousMeasured=runs.filter(x=>x.date<r.date&&x.date>=addDays(r.date,-30)).map(x=>x.distanceM).filter(adequate);
    const aboveRecent=previousMeasured.length>=3&&adequate(r.distanceM)&&r.distanceM>Math.max(...previousMeasured)*1.1;
    if((aboveRecent||biggerThanPlan)&&hard) longerAndHarder=true;
    if(hrHigh&&(hard||biggerThanPlan||aboveRecent)){noteworthyHr=true;disproportionate=true;}
  }
  return {reportedHard,disproportionate,longerAndHarder,noteworthyHr};
}

type Starter={kind:'easy'|'run_walk';minutes:number;count:number;declaredDistanceM?:number;longConfirmed?:boolean};
const declaredRecency=(a:RunningBackground,date:string)=>a.lastRun ? daysBetween(a.lastRun,date) :
  a.lastRunWithin==='week'?7:a.lastRunWithin==='fortnight'?14:a.lastRunWithin==='month'?30:a.lastRunWithin==='older'?31:null;
const declaredBreak=(a:RunningBackground,date:string)=>a.pattern==='regular'&&(declaredRecency(a,date)??0)>14;
function startingSession(answer:RunningBackground,date:string,runs:Timed<Run>[]):Starter|null{
  const comparable=runs.filter(r=>r.date<=date&&r.date>=addDays(date,-14)&&r.hard!==true&&r.perceivedActual!=='hard'&&(r.rpe??0)<6);
  const recentDates=new Set(comparable.map(r=>r.date)).size;
  const minutes=comparable.length?Math.floor(median(comparable.map(r=>r.seconds!/60))):null;
  // Product starting caps, not inferred fitness. Earlier mileage and personal records never set the load here.
  if(answer.pattern==='regular'){
    // An explicitly reported current easy-run duration and frequency are usable
    // in the first week, but do not become measurements or unlock intensity.
    const typical=answer.typicalMinutes;
    const frequency=answer.daysPerWeek;
    if(declaredBreak(answer,date)&&recentDates===0)return {kind:'run_walk',minutes:(declaredRecency(answer,date)??31)>30?12:14,count:2};
    if(typical!==undefined&&frequency!==undefined&&frequency>0){
      const size=Math.min(typical,90,minutes??Infinity);
      if(size<10)return null;
      const supported=runs.length ? Math.max(1,recentDates+1) : 4;
      const km=answer.typicalKm;
      // These are questionnaire range floors, not measured distance or pace.
      const kmCap=km&&answer.currentWeeklyKm?Math.max(1,Math.floor(answer.currentWeeklyKm/km)):Infinity;
      const count=Math.min(frequency,4,supported,kmCap);
      const distancePlausible=km!==undefined&&km>0&&size===typical&&size/km>=3&&size/km<=15&&
        (answer.recentLongestKm===undefined||answer.recentLongestKm>=km)&&
        (answer.currentWeeklyKm===undefined||answer.currentWeeklyKm>=km);
      const longConfirmed=distancePlausible&&answer.recentLongestKm!==undefined&&answer.recentLongestKm>km!&&
        (declaredRecency(answer,date)??Infinity)<=14;
      return {kind:'easy',minutes:size,count,
        ...(distancePlausible?{declaredDistanceM:km!*1000,longConfirmed}:{})};
    }
    if(recentDates>=2&&minutes!==null&&minutes>=10)return {kind:'easy',minutes:Math.min(60,minutes),count:2};
    if(minutes!==null&&minutes>=10)return {kind:'easy',minutes:Math.min(60,minutes),count:1};
    return null;
  }
  if(answer.pattern==='occasional'){
    const recent=answer.lastRunWithin==='week'||answer.lastRunWithin==='fortnight'||answer.lastRun!=null&&answer.lastRun<=date&&answer.lastRun>=addDays(date,-14);
    if(recent&&recentDates>=1&&minutes!==null&&minutes>=12)return {kind:'easy',minutes:Math.min(answer.typicalMinutes??18,30,minutes),count:Math.min(answer.daysPerWeek??2,2)||1};
    return {kind:'run_walk',minutes:Math.min(answer.typicalMinutes??12,15),count:recent&&(answer.daysPerWeek??0)>=2?2:1};
  }
  if(answer.pattern==='returning'){
    const breakWeeks=answer.breakWeeks;
    if(breakWeeks===undefined&&declaredRecency(answer,date)===null)return null;
    const recency=declaredRecency(answer,date);
    const short=breakWeeks!==undefined?breakWeeks<=4:recency!==null&&recency<=30;
    return {kind:'run_walk',minutes:short?14:12,count:answer.activeDays!==undefined&&answer.activeDays<2?1:2};
  }
  if(answer.activeMinutes!==undefined&&answer.activeMinutes<10)return null;
  return {kind:'run_walk',minutes:Math.min(15,answer.activeMinutes??12),count:2};
}
function walkRunSteps(minutes:number):NonNullable<Session['steps']>{
  const steps:NonNullable<Session['steps']>=[{kind:'walk',minutes:3}];
  let left=minutes-6;
  while(left>=3){steps.push({kind:'jog',minutes:1},{kind:'walk',minutes:2});left-=3;}
  const last=steps.at(-1)!;
  last.minutes+=3+left;
  return steps;
}

export function generateAdaptive(input: Input): Plan {
  if (!known(input.profile,input.asOf)) throw new Error('Coach profile unavailable at decision time');
  const p=input.profile;
  const easyHr=p.easyHr??easyZoneFromMeasuredMax(p);
  const date=input.date;
  const g=input.goal && known(input.goal,input.asOf) ? input.goal : undefined;
  const goalDays=g ? daysBetween(date,g.date):null;
  const focus=p.focus??'balanced';
  const race=raceSpecificity(g?.distanceM);
  const windows=g ? goalWindows(g.distanceM) : null;
  const TAPER=windows?.taperDays ?? 7;
  const filtered=distinct(input.runs.filter(r=>known(r,input.asOf) && r.date<=date && r.date>=addDays(date,-30)), r=>r.id);
  const runs=filtered.filter(r=>adequate(r.seconds));
  const weeks=Array.from({length:4},(_,i)=>runs.filter(r=>{const d=daysBetween(r.date,date);return d>=1+7*i&&d<=7+7*i;}));
  const totals=weeks.map(w=>w.reduce((s,x)=>s+x.seconds!/60,0));
  const observed=weeks.filter(w=>w.length).length;
  const latestLoad=runs.filter(r=>r.date>=addDays(date,-6)).reduce((s,r)=>s+r.seconds!/60,0);
  const daily=runs.filter(r=>r.date===date);
  const byDate=new Map<string,Timed<Run>[]>();
  for (const r of runs) byDate.set(r.date,[...(byDate.get(r.date)??[]),r]);
  const effort=recentEffort(input, runs, byDate);
  const calibrationDay=input.calibrationStartedOn ? daysBetween(input.calibrationStartedOn,date) : Infinity;
  const calibrating=calibrationDay>=0&&calibrationDay<7;
  const prior=observed>=3 && weeks[0].length>0 && runs.length>=6 ? Math.min(totals[0],median(totals.filter((_,i)=>weeks[i].length))) : null;
  const longest = runs.length ? Math.max(...runs.map(r=>r.seconds!/60)) : null;
  const measured=filtered.map(r=>r.distanceM).filter(adequate);
  const longestM = measured.length ? Math.max(...measured) : null;
  const wellness=distinct(input.wellness.filter(r=>known(r,input.asOf)&&r.date<=date), r=>r.source+':'+r.date);
  const hints=recoveryContext(wellness,date);
  const availableCheckIns=input.checkIns.filter(c=>known(c,input.asOf))
    .sort((a,b)=>a.happenedAt.localeCompare(b.happenedAt)||a.knownAt.localeCompare(b.knownAt));
  const returnEvidence=returnContext({date,asOf:input.asOf,runs:input.runs,checkIns:availableCheckIns});
  const returning=returnEvidence.confirmed?.active===true;
  const recent=availableCheckIns.at(-1);
  const check=recent&&Date.parse(recent.happenedAt)>Date.parse(input.asOf)-36*3600000?recent:undefined;
  const lastClear=availableCheckIns.findLastIndex(c=>c.pain==='none');
  const sustained=availableCheckIns.slice(lastClear+1).findLast(c=>['gait','worsening','urgent'].includes(c.pain));
  const ageOk=(p.age??0)>=18;
  const familiar=(p.experienceMonths??0)>=12 && prior!==null && prior>=90;
  // A past target date is not evidence that the athlete actually raced. Only an explicit,
  // timestamped completed race influences this protected return period.
  const actualRace=input.completedRaces?.filter(e=>known(e,input.asOf)&&e.date<=date)
    .sort((a,b)=>a.date.localeCompare(b.date)||a.knownAt.localeCompare(b.knownAt)).at(-1);
  const daysSinceRace=actualRace?daysBetween(actualRace.date,date):Infinity;
  // Product heuristics, not medical clearance or claims from a single training study.
  const protectedDays=actualRace ? actualRace.distanceM>=40000 ? 7 : actualRace.distanceM>=15000 ? 4 : 2 : 0;
  const recentRace=daysSinceRace<=protectedDays+7;
  const phase: Plan['phase']=recentRace?'post-race':goalDays!==null&&goalDays>=0&&goalDays<=TAPER?'taper':!familiar||goalDays===null||goalDays>(windows?.specificDays??56)||goalDays<0?'foundation':'build';
  const reasons:string[]=[];
  let status:Plan['status']='normal';
  if (!ageOk){status='hold';reasons.push('adult-scope');}
  if (sustained) {
    status='hold';reasons.push(sustained.pain==='urgent'?'urgent-symptoms':'pain-hold');
  }
  if(status!=='hold'&&recentRace&&(daysSinceRace<=protectedDays||!check)){
    status='hold';
    reasons.push(daysSinceRace<=protectedDays?'post-race-protection':'post-race-checkin');
  }
  if (status!=='hold' && (check?.pain==='mild'||(check?.fatigue??0)>=4||hints.bad>=2||(hints.bad>=1&&(check?.fatigue??0)>=3)||phase==='post-race')) {
    status='reduced'; reasons.push(phase==='post-race'?'post-race-rest':check?.pain==='mild'?'pain-reduce':(check?.fatigue??0)>=4?'fatigue-reduce':'recovery-signals');
  }
  if(returning){
    reasons.push('reported-break-return');
    if(status!=='hold'&&prior===null) {status='hold';reasons.push('break-no-load-baseline');}
    else if(status!=='hold'&&!check){status='hold';reasons.push('break-checkin');}
    else if(status!=='hold')status='reduced';
  }
  if(calibrating) reasons.push('first-week-calibration');
  if(status!=='hold'&&(effort.longerAndHarder||effort.disproportionate||(effort.reportedHard&&(hints.bad>=1||(check?.fatigue??0)>=3)))){
    status='reduced';
    reasons.push(effort.longerAndHarder?'distance-and-effort':'effort-and-recovery');
  }
  if(status!=='hold'&&effort.reportedHard) reasons.push('session-effort');
  if(status!=='hold'&&closedLoadJump(input)){
    reasons.push('closed-week-load-jump');
    if(status==='normal')status='conservative';
  }
  // A fresh explicit positive check-in permits optional easy calibration,
  // not inferred low fitness, readiness, or a distance/recovery prescription.
  const supplied=input.initialBackground;
  const answerAge=supplied&&known(supplied,input.asOf)?daysBetween(activityLocalDay(new Date(supplied.knownAt),p.timeZone),date):Infinity;
  const background=prior===null&&supplied&&Number.isFinite(answerAge)&&answerAge>=0?supplied.answer:undefined;
  const staleBackground=Boolean(background&&answerAge>=14);
  const declaredStarter=background&&!staleBackground?startingSession(background,date,runs):null;
  // Partial evidence can establish a repeatable, short easy dose, but not a
  // weekly baseline, a target pace/HR, or permission to train hard.
  const sparseDays=new Map<string,number>();
  if(prior===null)for(const r of runs){
    const authorizedImport=p.importedHistoryConsent===true&&r.sources?.length===1&&r.sources[0]==='garmin'
      &&/^runn-import:garmin-[1-9]\d*$/.test(r.id);
    if(r.date>=date||r.date<addDays(date,-14)||!(isOwnerRunSource(r.sources)||authorizedImport)||isDemanding(r)||r.seconds!<600||r.seconds!>10800)continue;
    const mins=Math.floor(r.seconds!/60);
    sparseDays.set(r.date,Math.min(sparseDays.get(r.date)??Infinity,mins));
  }
  const sparseStarter:Starter|null=sparseDays.size>=2&&[...sparseDays.keys()].some(d=>d>=addDays(date,-7))
    ? {kind:'easy',minutes:Math.min(60,Math.floor(median([...sparseDays.values()]))),count:2}:null;
  const starter=declaredStarter??sparseStarter;
  const fromSparse=starter!==null&&starter===sparseStarter;
  const completeRegular=background?.pattern==='regular'&&!declaredBreak(background,date)&&
    (background.typicalMinutes??0)>=10&&(background.daysPerWeek??0)>0&&declaredStarter?.kind==='easy';
  const calibrationEligible=!background && status==='normal' && prior===null && (p.experienceMonths??0)>=6
    && goalDays!==null && goalDays>7 && phase!=='post-race'
    && hints.bad===0 && !effort.reportedHard && !effort.noteworthyHr;
  const todayCheck=check&&activityLocalDay(new Date(check.happenedAt),p.timeZone)===date?check:undefined;
  const historyCalibration=calibrationEligible && todayCheck?.pain==='none' && todayCheck.fatigue<=2;
  const canProceedWithoutDailyCheck=(fromSparse||completeRegular) && recent?.pain!=='mild'
    && !(check && (check.pain!=='none'||check.fatigue>2));
  const usingStarter=Boolean(starter&&status==='normal'&&!returning&&!p.pastInjury&&!effort.reportedHard&&!effort.noteworthyHr&&hints.bad===0&&
    phase!=='post-race'&&!(goalDays!==null&&goalDays>=0&&goalDays<=7)&&
    (canProceedWithoutDailyCheck||todayCheck?.pain==='none'&&todayCheck.fatigue<=2));
  if(usingStarter){
    status='conservative';reasons.push(fromSparse?'sparse-recent-easy-start':'initial-easy-start');
  } else if(background&&status!=='hold'){
    status='hold';
    reasons.push(staleBackground?'initial-background-stale':!declaredStarter?(background.pattern==='regular'?'initial-background-incomplete':'initial-low-capacity'):!todayCheck?'history-calibration-checkin':check?.pain==='mild'?'pain-reduce':
      (check?.fatigue??0)>=3?'fatigue-reduce':'limited-history');
  } else if(historyCalibration){
    status='conservative';reasons.push('limited-history','history-calibration');
  } else if(status!=='hold'&&prior===null&&(p.experienceMonths??Infinity)>=6){
    status='hold';reasons.push('limited-history');
    if(calibrationEligible&&!todayCheck)reasons.push('history-calibration-checkin');
  }
  if (status==='normal' && (!check || prior===null || !familiar || p.pastInjury || hints.bad===1)) {
    status='conservative'; reasons.push(!check?'missing-checkin':prior===null?'limited-history':p.pastInjury?'injury-history':hints.bad===1?'single-recovery-signal':'foundation');
  }
  if (calibrating && status==='normal') status='conservative';
  if (phase==='taper') reasons.push('taper');
  if (race&&phase==='build') reasons.push('event-specific');
  const rollingRoom = prior!=null ? Math.max(0,prior-latestLoad) : 0;
  // A small progression is permissible only on explicitly stable build weeks. For rolling
  // scheduling, each day's capacity counts the actual loaded minutes in its preceding 6 days.
  const taperFactor = phase!=='taper' ? 1 : goalDays!<=7 ? .55 : goalDays!<=14 ? .75 : .85;
  const demandHistory=filtered.filter(isDemanding);
  const enteringTaper=goalDays!==null&&goalDays>TAPER&&goalDays-6<=TAPER;
  const stable = !enteringTaper && !demandHistory.some(r=>daysBetween(r.date,date)<=1) && status==='normal' && !effort.reportedHard && !effort.noteworthyHr && phase==='build' && hints.available>=2 && hints.bad===0 && weeks.every(w=>w.length>=2) && Math.max(...totals)<=Math.min(...totals)*1.15;
  if (prior!=null && rollingRoom<10) reasons.push('recent-load');
  if (hints.available<2) reasons.push('limited-wellness');
  if (p.method==='threshold') reasons.push('threshold-guardrail');
  const start = daily.length ? addDays(date,1) : date;
  const horizon = eachDay(start,addDays(date,6));
  const explicitDays=new Set((input.planned??[]).filter(p=>known(p,input.asOf)&&p.date>=date).map(p=>p.date));
  const eligible=horizon.filter(d=>!explicitDays.has(d)&&!input.blockedDays?.includes(d)&&(!historyCalibration||!input.reducedDays?.includes(d)&&(!daily.length||daysBetween(date,d)>=2))&&p.minutesByDay[weekdayMon0(d)]>=10 && (!p.runWeekdays||p.runWeekdays.includes(weekdayMon0(d))) && (!g||d<g.date||g.date<date));
  const selectedCounts=p.sessionsPerWeekOptions?.filter(n=>Number.isInteger(n)&&n>=2&&n<=7)??[];
  const previousFrequency=prior===null?3:Math.max(1,Math.floor(median(weeks.map(w=>new Set(w.map(r=>r.date)).size))));
  const capacity=Math.min(eligible.length,Math.max(0,previousFrequency-Number(daily.length>0)));
  const target=selectedCounts.length?Math.max(0,...selectedCounts.map(n=>n-Number(daily.length>0)).filter(n=>n<=capacity)):capacity;
  const count=selectedCounts.length&&!target?Math.min(capacity,Math.min(...selectedCounts)-Number(daily.length>0)):target;
  const afterDemand=(d:string)=>demandHistory.some(r=>daysBetween(r.date,d)>=0&&daysBetween(r.date,d)<2);
  const preferredLong=eligible.filter(d=>!afterDemand(d)&&count>=3&&!input.reducedDays?.includes(d)&&(!p.longRunDays?.length||p.longRunDays.includes(weekdayMon0(d))));
  const longDay=prior!=null&&phase!=='post-race'&&status!=='reduced' ? [...preferredLong].reverse().sort((a,b)=>p.minutesByDay[weekdayMon0(b)]-p.minutesByDay[weekdayMon0(a)])[0] : undefined;
  const scheduled:string[]=longDay?[longDay]:[];
  while(scheduled.length<count) {
    const gap=(d:string)=>scheduled.length?Math.min(...scheduled.map(s=>Math.abs(daysBetween(s,d)))):0;
    const next=eligible.filter(d=>!scheduled.includes(d)).sort((a,b)=>gap(b)-gap(a)||p.minutesByDay[weekdayMon0(b)]-p.minutesByDay[weekdayMon0(a)])[0];
    if(!next) break;
    scheduled.push(next);
  }
  if(usingStarter&&starter){
    scheduled.length=0;
    for(const d of eligible){
      if(input.reducedDays?.includes(d)||runs.some(r=>r.date<=date&&Math.abs(daysBetween(r.date,d))<2))continue;
      if(scheduled.length>=Math.max(0,Math.min(starter.count,selectedCounts.length?Math.max(...selectedCounts):starter.count)-Number(daily.length>0)))break;
      if(scheduled.length&&daysBetween(scheduled.at(-1)!,d)<2)continue;
      scheduled.push(d);
    }
  } else if(historyCalibration||returning){
    scheduled.length=0;
    for(const d of eligible){
      if(returning){
        if(input.reducedDays?.includes(d)||runs.some(r=>r.date<=date&&Math.abs(daysBetween(r.date,d))<2))continue;
        // Don't fill both return slots with early dates on which the existing
        // rolling cap already makes an easy session impossible.
        const loaded=runs.filter(r=>r.date>=addDays(d,-6)&&r.date<=d).reduce((sum,r)=>sum+r.seconds!/60,0);
        if(prior===null||.65*prior*taperFactor-loaded<10)continue;
      }
      if(scheduled.length>=Math.min(returning?Math.max(0,count):2,Math.max(0,2-Number(daily.length>0)))) break;
      if(scheduled.length&&daysBetween(scheduled.at(-1)!,d)<2) continue;
      scheduled.push(d);
    }
  }
  const available=eligible.filter(d=>scheduled.includes(d));
  const tapering=phase==='taper'||enteringTaper;
  const template=eventBlock(race,focus,p.method==='polarized',p.method==='threshold',tapering);
  const dose=familiarDose(filtered,date,template.kind);
  const longDose=familiarDose(filtered,date,'long');
  const standaloneQuality=status==='normal' && (phase==='build'||phase==='taper') && available.length>=3 && ((g?.distanceM??0)<30000 || longestM!==null&&longestM>=12000)
    ? available.find(d=>!input.reducedDays?.includes(d)&&p.minutesByDay[weekdayMon0(d)]>=35&&(!longDay||Math.abs(daysBetween(d,longDay))>=2)&&!afterDemand(d)&&(g?daysBetween(d,g.date)>=3:true))
    : undefined;
  const longShare=phase==='build'&&race ? Math.min(.43,Math.max(.28,race.longShare+
      (focus==='endurance'?.03:focus==='speed'?-.02:0))) : .35;
  const supportsLongBlock=longDay!==undefined&&prior!==null&&longest!==null&&
    Math.min(prior*longShare,longest,p.minutesByDay[weekdayMon0(longDay)])>=55&&(()=>{
      const back=addDays(longDay,-6);
      const completedMinutes=runs.filter(r=>r.date>=back&&r.date<=longDay).reduce((n,r)=>n+r.seconds!/60,0);
      // Reserve at most the ordinary shares that might precede the long run.
      // If the slot still cannot fit, keep the separate quality candidate.
      const share=(1-longShare)*prior/Math.max(1,available.length-1);
      const reserved=available.filter(d=>d>=back&&d<longDay).reduce((n,d)=>n+Math.min(share,p.minutesByDay[weekdayMon0(d)],longest),0);
      return prior-completedMinutes-reserved>=55;
    })();
  const controlledLong=!tapering&&phase==='build'&&status==='normal'&&template.kind==='tempo'&&(race?.band==='marathon'||race?.band==='half')&&
    longestM!==null&&longestM>=12000&&!!longDay&&longDose?.repeated===true&&!effort.reportedHard&&!effort.noteworthyHr&&
    hints.bad===0&&longDose.totalMinutes>=55&&supportsLongBlock;
  // A long run with work is the quality session, never an added second hard day.
  const qualityDay=controlledLong?longDay:standaloneQuality;
  const block=calibrateBlock(controlledLong?{...template,rpe:[4,5]}:template,controlledLong?longDose:dose,stable&&!controlledLong);
  // Hold the rolling ceiling when introducing or extending quality. If the
  // athlete has repeated the same dose, any growth budget goes to easy volume.
  const raiseVolume=stable&&!controlledLong&&(!qualityDay||dose?.repeated===true&&!block.increasesWork);
  const decisionLimit = prior!=null ? prior*taperFactor*(status==='reduced' ? .65 : raiseVolume ? 1.05 : 1) : usingStarter&&starter?starter.minutes*starter.count : historyCalibration?20:45;
  if(raiseVolume)reasons.push('small-progression');
  const sessions:Session[]=[];
  // The return week also caps each session against observed typical duration;
  // a smaller weekly total alone could otherwise hide a near-usual long effort.
  const typicalRunMinutes=runs.length?median(runs.map(r=>r.seconds!/60)):null;
  const maxMinutes=returning&&typicalRunMinutes!==null?Math.min(135,Math.floor(.65*typicalRunMinutes)):135;
  const recoveryCap=typicalRunMinutes===null?Infinity:Math.max(10,Math.floor(.8*typicalRunMinutes));
  const closeToQuality=(d:string)=>d!==qualityDay&&qualityDay!==undefined&&Math.abs(daysBetween(qualityDay,d))===1;
  const holdLongCap=raiseVolume&&qualityDay&&longest!==null?Math.floor(Math.min(longest,prior!*longShare)):Infinity;
  const starterLong=usingStarter&&todayCheck?.pain==='none'&&starter?.longConfirmed&&Boolean(race)&&available.length>=3 ?
    [...available].reverse().find(d=>p.longRunDays?.includes(weekdayMon0(d))&&p.minutesByDay[weekdayMon0(d)]>=starter.minutes) : undefined;
  let priorSession='',pendingSlots=0,rollingSlotSkipped=false;
  const eligibleSet=new Set(eligible);
  const preferredSlots=new Set(available);
  for (const d of horizon) {
    if (g?.date===d) { sessions.push({date:d,kind:status==='hold'?'rest':'race_review',minutes:0,qualityMinutes:0}); continue; }
    const selected=preferredSlots.has(d);
    const backfill=!selected&&pendingSlots>0&&eligibleSet.has(d)&&
      !input.reducedDays?.includes(d)&&(!(usingStarter||returning)||!runs.some(r=>r.date<=date&&Math.abs(daysBetween(r.date,d))<2));
    const spaced=!(prior===null||returning)||!priorSession||daysBetween(priorSession,d)>=2;
    if (status==='hold'||!spaced||!selected&&!backfill) {
      if(selected&&!spaced&&status!=='hold')pendingSlots++;
      sessions.push({date:d,kind:'rest',minutes:0,qualityMinutes:0});continue;
    }
    const considered=runs.filter(r=>r.date>=addDays(d,-6)&&r.date<=d).reduce((s,r)=>s+r.seconds!/60,0)+sessions.filter(s=>s.date>=addDays(d,-6)).reduce((s,r)=>s+r.minutes,0);
    const isLong = d===longDay;
    const perSession = prior===null ? (usingStarter&&starter?starter.minutes:status==='reduced'||historyCalibration?10:15) : (isLong ? longShare : (longDay?1-longShare:1)/Math.max(1,available.length-Number(!!longDay)))*decisionLimit;
    const low = input.reducedDays?.includes(d)||status==='reduced'&&check?.pain==='mild';
    const cap=Math.min(p.minutesByDay[weekdayMon0(d)],maxMinutes,usingStarter&&starter?starter.minutes:longest??15, low?20:Infinity,
      afterDemand(d)||closeToQuality(d)?recoveryCap:Infinity,
      isLong?(controlledLong?longDose?.totalMinutes??Infinity:holdLongCap):Infinity);
    const daysLeft=g?daysBetween(d,g.date):Infinity;
    const dayLimit=tapering&&daysLeft>0&&daysLeft<=TAPER&&prior!==null
      ? Math.min(decisionLimit,prior*(daysLeft<=7?.55:daysLeft<=14?.75:.85)) : decisionLimit;
    const mins = Math.max(0,Math.floor(Math.min(cap, perSession, dayLimit-considered)));
    if (mins<10) {
      if(selected){pendingSlots++;if(dayLimit-considered<10)rollingSlotSkipped=true;}
      sessions.push({date:d,kind:'rest',minutes:0,qualityMinutes:0});continue;
    }
    if(backfill)pendingSlots--;
    priorSession=d;
    const reps=block.reps;
    const q=d===qualityDay&&mins>=(controlledLong?55:34)
      ? Math.min(reps*block.work,Math.floor(dayLimit*(tapering?.09:.13)),mins-22-2*(reps-1))
      : 0;
    const rep=Math.floor(q/reps);
    const rpe: [number,number] = rep ? block.rpe : [2,3];
    const kind = rep ? controlledLong?'long':block.kind : prior===null?(usingStarter&&starter?(d===starterLong?'long':starter.kind):historyCalibration?'easy':'run_walk'):isLong?'long':'easy';
    const steps:Session['steps']=rep?[{kind:'warmup',minutes:12}]:undefined;
    if(steps&&rep){
      for(let i=0;i<reps;i++) {
        steps.push({kind:'work',minutes:rep});
        if(i!==reps-1) steps.push({kind:'recovery',minutes:2});
      }
      steps.push({kind:'cooldown',minutes:mins-12-reps*rep-2*(reps-1)});
    }
    if(rep&&controlledLong)reasons.push('controlled-long');
    if(rep&&block.increasesWork&&rep*reps>(dose?dose.work*dose.reps:Infinity))reasons.push('quality-progression');
    sessions.push({date:d,kind,minutes:mins,qualityMinutes:rep*reps,rpe,
      ...(usingStarter&&starter?.declaredDistanceM!=null&&mins===starter.minutes?{declaredDistanceM:starter.declaredDistanceM}:{}),
      ...(!rep&&kind!=='run_walk'&&status==='normal'&&p.easyPace?{pace:p.easyPace}:{}),
      ...(!rep&&!historyCalibration&&!usingStarter&&kind!=='run_walk'&&easyHr?{hr:easyHr}:{}),...(steps?{steps}:{})});
  }
  if(rollingSlotSkipped&&pendingSlots>0)reasons.push('rolling-session-capacity');
  else if(status!=='hold'&&available.length>0&&sessions.filter(s=>s.minutes>0).length===1&&selectedCounts.length>0&&
    Math.min(...selectedCounts)>1+Number(daily.length>0))reasons.push('limited-session-capacity');
  let proposal=sessions;
  if(status==='normal' && !tapering && phase!=='post-race' && prior!==null && !effort.reportedHard) {
    // Older runs inform a duration only; the most recent measured workload remains the hard ceiling.
    const allKnown=distinct(input.runs.filter(r=>known(r,input.asOf)),r=>r.id);
    const context={easyHr:p.easyHr,checkIns:availableCheckIns};
    const baseline=habitualEasy(date,allKnown,context);
    const caps=new Map(sessions.filter(s=>s.minutes>0).map(({date:d})=>[d,Math.min(p.minutesByDay[weekdayMon0(d)],maxMinutes,longest??15,afterDemand(d)||closeToQuality(d)?recoveryCap:Infinity)]));
    if(baseline) {
      const updated=applyHabitualEasy(sessions,baseline,{caps,reducedDays:input.reducedDays??[],limit:decisionLimit,actual:runs});
      if(updated){proposal=updated;reasons.push('habitual-easy');}
    }
    const longBaseline=habitualLong(date,allKnown,context);
    if(longBaseline)proposal=applyHabitualLong(proposal,longBaseline,input.reducedDays??[]);
  }
  proposal=proposal.map(s=>{
    if(s.minutes<=0||s.qualityMinutes>0)return s;
    if(s.kind==='run_walk')return {...s,steps:walkRunSteps(s.minutes)};
    const warmup=Math.min(10,Math.floor(s.minutes/4)),cooldown=Math.min(8,Math.floor(s.minutes/4));
    return {...s,steps:[{kind:'warmup',minutes:warmup},{kind:'work',minutes:s.minutes-warmup-cooldown},{kind:'cooldown',minutes:cooldown}]};
  });
  proposal=proposal.map(s=>prescribeSession(s,{date,asOf:input.asOf,profile:p,runs:filtered,status}));
  return {version:VERSION,date,asOf:input.asOf,status,phase,raceBand:race?.band,focus,recoveryEvidence:hints,returnEvidence,reasons,sessions:proposal,stats:{runs:filtered.length,weeksWithRuns:observed,
    priorWeeklyMinutes:prior!==null?Math.round(prior):null,longestPriorMinutes:longest!==null?Math.round(longest):null,wellnessDays:wellness.length,longestPriorMeters:longestM},limitedByHistory:prior===null,
    ...(usingStarter||runs.length>0?{basis:{questionnaire:usingStarter&&!fromSparse,recordedRuns:runs.length}}:{})};
}

export type Planned = { id: string; date: string; kind: string; seconds?: number; distanceM?: number; pace?: number; avgHr?: number; intervals?: number[] };
type ExecutionReason = 'plan-not-known-before-run'|'missing-effort-evidence'|'reported-hard'|'high-rpe'|'no-clear-overrun';
export type ExecutionIntent = {
  status:'harder-than-planned'|'insufficient-evidence'|'no-clear-overrun';
  reasons:ExecutionReason[];
};
type Comparable<T> = T & Partial<Pick<Timed<T>,'happenedAt'|'knownAt'>>;
function executionIntent(plan:Comparable<Planned>,actual:Comparable<Run>):ExecutionIntent|undefined {
  if(plan.kind!=='easy'&&plan.kind!=='recovery')return undefined;
  const startOfRunDay=Date.parse(actual.date+'T00:00:00.000Z');
  const happened=Date.parse(actual.happenedAt??'');
  const recorded=Date.parse(actual.knownAt??'');
  const planned=Date.parse(plan.happenedAt??'');
  const knownBy=Date.parse(plan.knownAt??'');
  // Manual history has day resolution, not a defensibly exact start time.
  // Never use a same-day or later retrospective plan for an intent judgment.
  if(!(planned<=knownBy&&knownBy<startOfRunDay&&startOfRunDay<=happened&&happened<=recorded)){
    return {status:'insufficient-evidence',reasons:['plan-not-known-before-run']};
  }
  const reasons:ExecutionReason[]=[];
  if(actual.perceivedActual==='hard')reasons.push('reported-hard');
  if(typeof actual.rpe==='number'&&Number.isInteger(actual.rpe)&&actual.rpe>=6&&actual.rpe<=10)reasons.push('high-rpe');
  if(reasons.length)return {status:'harder-than-planned',reasons};
  // Faster pace or higher mean HR alone is not comparable exertion (hills,
  // heat, drift, stops and device effects are not controlled).
  if(actual.perceivedActual==='easy'||(typeof actual.rpe==='number'&&Number.isInteger(actual.rpe)&&actual.rpe>=1&&actual.rpe<=4)){
    return {status:'no-clear-overrun',reasons:['no-clear-overrun']};
  }
  return {status:'insufficient-evidence',reasons:['missing-effort-evidence']};
}
export type Comparison = {
  status:'matched'|'changed'|'possible_move'|'not_found'|'ambiguous'|'unplanned'; planned?:Planned; actual?: Run;
  intent?: ExecutionIntent;
  delta?: {distanceM?:number; durationS?:number; paceSPerKm?:number; avgHr?:number; intervalCount?:number; intervalDurationS?:number[]};
};
const relative=(a?:number,b?:number)=>adequate(a)&&adequate(b)?Math.abs(a-b)/a:null;
const pace=(r:Run)=>adequate(r.seconds)&&adequate(r.distanceM)?r.seconds/r.distanceM*1000:undefined;
const delta=(a?:number,b?:number)=>adequate(a)&&adequate(b)?b-a:undefined;
export function comparePlan(events: Comparable<Planned>[], history: Comparable<Run>[]): Comparison[] {
  const starts = events.map((p) => p.date).sort()[0];
  if (!starts) return [];
  // Historical baseline runs remain useful to training load, not adherence.
  const activities = history.filter((r) => r.date >= starts);
  const plans=events.filter(x=>x.kind!=='rest');
  const used=new Set<string>();
  const output:Comparison[]=[];
  const missing:Planned[]=[];
  for(const p of plans){
    const same=activities.filter(r=>r.date===p.date&&!used.has(r.id));
    if(same.length!==1){ if(same.length>1)output.push({status:'ambiguous',planned:p});else missing.push(p);continue; }
    const a=same[0];
    used.add(a.id);
    const d=relative(p.distanceM,a.distanceM), t=relative(p.seconds,a.seconds);
    const intent=plans.filter(x=>x.date===p.date).length===1?executionIntent(p,a):undefined;
    output.push({...(intent?{intent}:{}),status:d!==null&&d>.2||t!==null&&t>.2?'changed':'matched',planned:p,actual:a,delta:{
      distanceM:delta(p.distanceM,a.distanceM),durationS:delta(p.seconds,a.seconds),paceSPerKm:delta(p.pace,pace(a)),avgHr:delta(p.avgHr,a.avgHr),
      intervalCount:p.intervals&&a.intervals?a.intervals.length-p.intervals.length:undefined,
      intervalDurationS:p.intervals&&a.intervals&&p.intervals.length===a.intervals.length?a.intervals.map((s,i)=>s-p.intervals![i]):undefined}});
  }
  const candidates=(p: Planned)=>activities.filter(a=>!used.has(a.id)&&Math.abs(daysBetween(p.date,a.date))===1&&!plans.some(x=>x.date===a.date)&&
    ([relative(p.distanceM,a.distanceM),relative(p.seconds,a.seconds)].filter((v): v is number=>v!==null).length>0)&&
    ([relative(p.distanceM,a.distanceM),relative(p.seconds,a.seconds)].every(v=>v===null||v<=.1)));
  const possible=new Map(missing.map(p=>[p.id,candidates(p)]));
  for (const p of missing) {
    const c=possible.get(p.id)!;
    const sole=c.length===1 && [...possible.values()].filter(r=>r.some(a=>a.id===c[0].id)).length===1;
    output.push(sole?{status:'possible_move',planned:p,actual:c[0]}:{status:c.length?'ambiguous':'not_found',planned:p});
    if (sole) used.add(c[0].id);
  }
  for(const a of activities)if(!used.has(a.id)&&!plans.some(p=>p.date===a.date))output.push({status:'unplanned',actual:a});
  return output.sort((a,b)=>(b.planned?.date??b.actual!.date).localeCompare(a.planned?.date??a.actual!.date));
}

