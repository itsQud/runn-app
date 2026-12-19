/** RUNN race forecast v1. VDOT (Daniels & Gilbert) and Riegel are correlated
 * transfer methods, not independent samples. Vickers & Vertosick (2016),
 * doi:10.1186/s13102-016-0052-y, found short-distance transfer optimistic for
 * marathons. All bands, limits, and corrections here are product heuristics,
 * not confidence intervals, medical advice, or calibrated probabilities. */
export const RACE_DISTANCES = [5000,10000,21097.5,42195] as const;
export type RaceObservation = {date:string;distanceM:number;seconds:number;knownAt?:string;paceComparable?:boolean};
export type RaceForecastInput = {
  asOf:string; goalDate?:string; races?:RaceObservation[]; runs?:RaceObservation[];
  recovery?:'normal'|'strained';
};
export type RaceEstimate = {
  seconds:number;lowerSeconds:number;upperSeconds:number;
  confidence:'low'|'moderate';rangeType:'heuristic';optimisticSeconds:number|null;
};
export type RaceMethod = {method:'direct'|'vdot'|'riegel'|'training-proxy';seconds:number;anchorDate:string;weight:number};
export type DistanceForecast = {
  distanceM:number; today:RaceEstimate|null;future:RaceEstimate|null; factors:string[];methods:RaceMethod[];
};
const DAY=86400000;
function dateMs(d:string) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(d))return NaN;
  const time=Date.parse(d);
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===d?time:NaN;
}
const age=(from:string,to:number)=>(to-dateMs(from))/DAY;
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
const med=(v:number[])=>{const s=[...v].sort((a,b)=>a-b),mid=Math.floor(s.length/2);return s.length%2?s[mid]:(s[mid-1]+s[mid])/2;};
const close=(a:number,b:number)=>Math.abs(a/b-1)<=0.005;
function vdot(distance:number,seconds:number) {
  const t=seconds/60,v=distance/t;
  return (-4.60+0.182258*v+0.000104*v*v)/(0.8+0.1894393*Math.exp(-0.012778*t)+0.2989558*Math.exp(-0.1932605*t));
}
function transferVdot(distance:number,score:number) {
  let lo=distance*.14,hi=distance*1.25;
  if(vdot(distance,lo)<score||vdot(distance,hi)>score)return null;
  for(let i=0;i<32;i++) {
    const mid=(lo+hi)/2;
    if(vdot(distance,mid)>score)lo=mid;else hi=mid;
  }
  return (lo+hi)/2;
}
export function forecastRaceResults(input:RaceForecastInput):{
  version:string;asOf:string;goalDate:string|null;distances:DistanceForecast[];
  trainingWindows:{weeks:number;observedRunDays:number;weeksWithRuns:number;distanceM:number|null;longestM:number|null}[];
} {
  const todayDate=input.asOf.slice(0,10),today=dateMs(todayDate);
  const knownCutoff=input.asOf.length===10?today+DAY-1:Date.parse(input.asOf);
  const horizon=input.goalDate?(dateMs(input.goalDate)-today)/DAY:NaN;
  const futureDate=Number.isFinite(horizon)&&horizon>0?input.goalDate!:null;
  const observed=(records:RaceObservation[],days:number,minDistance:number)=>{
    const seen=new Set<string>();
    return records.filter(r=>Number.isFinite(knownCutoff)&&Number.isFinite(r.distanceM)&&Number.isFinite(r.seconds)
      &&r.distanceM>=minDistance&&r.distanceM<=100000&&r.seconds/r.distanceM>=.145&&r.seconds/r.distanceM<=1.2
      &&age(r.date,today)>=0&&age(r.date,today)<=days
      &&(!r.knownAt||Date.parse(r.knownAt)<=knownCutoff))
      .sort((a,b)=>b.date.localeCompare(a.date)||a.distanceM-b.distanceM||a.seconds-b.seconds)
      .filter(r=>{const key=[r.date,r.distanceM,r.seconds].join(':');if(seen.has(key))return false;seen.add(key);return true;});
  };
  const races=observed(input.races??[],180,1500).filter(r=>r.distanceM<=50000&&r.seconds/r.distanceM<=.95).slice(0,24);
  const history=observed(input.runs??[],168,1500);
  const runs=history.filter(r=>age(r.date,today)<=42);
  // Whole preceding days; absence in the feed is not assumed to be a rest day.
  const trainingWindows=[4,8,12,24].map(weeks=>{
    const rows=history.filter(r=>age(r.date,today)>=1&&age(r.date,today)<=weeks*7);
    return {weeks,observedRunDays:new Set(rows.map(r=>r.date)).size,
      weeksWithRuns:new Set(rows.map(r=>Math.floor((age(r.date,today)-1)/7))).size,
      distanceM:rows.length?rows.reduce((n,r)=>n+r.distanceM,0):null,
      longestM:rows.length?rows.reduce((n,r)=>Math.max(n,r.distanceM),0):null};
  });
  const raceScores=races.map(r=>vdot(r.distanceM,r.seconds)).filter(x=>x>=10&&x<=95);
  const center=med(raceScores);
  const anchors=races.filter(r=>{const v=vdot(r.distanceM,r.seconds);return v>=10&&v<=95&&(raceScores.length<3||v>=center*.72&&v<=center*1.28);});
  const exponentSamples:number[]=[];
  // Personal exponent only from comparable race pairs on distinct dates and distances.
  for(let i=0;i<anchors.length;i++)for(let j=i+1;j<anchors.length;j++){
    const [a,b]=[anchors[i],anchors[j]].sort((p,q)=>p.distanceM-q.distanceM);
    if(b.distanceM/a.distanceM<1.6||a.date===b.date||Math.abs(dateMs(a.date)-dateMs(b.date))>45*DAY)continue;
    const exp=Math.log(b.seconds/a.seconds)/Math.log(b.distanceM/a.distanceM);
    if(exp>=1.02&&exp<=1.20)exponentSamples.push(exp);
  }
  const personal=exponentSamples.length>0;
  // Shrink even apparently comparable samples toward the fixed population reference.
  const k=personal?(1.07+med(exponentSamples))/2:1.07;
  const distinctDays=new Set(runs.map(r=>r.date)).size;
  const runProxy=distinctDays>=6?runs.filter(r=>r.paceComparable!==false&&r.distanceM>=3000&&r.seconds>=900):[];
  const weekly=[0,1,2,3].map(w=>runs.filter(r=>Math.floor((age(r.date,today)-1)/7)===w).reduce((n,r)=>n+r.distanceM,0));
  const recentLongest=runs.reduce((m,r)=>age(r.date,today)<=35?Math.max(m,r.distanceM):m,0);
  const adequateMarathonHistory=weekly.filter(n=>n>=40000).length>=3&&recentLongest>=26000;
  const distances=RACE_DISTANCES.map((distanceM):DistanceForecast=>{
    const methods:RaceMethod[]=[],factors:string[]=[];
    const row:DistanceForecast={distanceM,today:null,future:null,factors,methods};
    const direct=anchors.find(r=>close(r.distanceM,distanceM)&&age(r.date,today)<=90);
    // A recent near-distance race beats a less comparable result; penalize stale exact matches.
    const nearest=direct??[...anchors].sort((a,b)=>{
      const cost=(r:RaceObservation)=>Math.abs(Math.log(distanceM/r.distanceM))+age(r.date,today)/140;
      return cost(a)-cost(b)||b.date.localeCompare(a.date);
    })[0];
    let seconds:number,band:number,confidence:RaceEstimate['confidence']='low';
    if(nearest){
      const stale=age(nearest.date,today)>90;
      if(stale)factors.push('stale-race');
      const cost=(r:RaceObservation)=>Math.abs(Math.log(distanceM/r.distanceM))+age(r.date,today)/140;
      const candidates=[nearest,...anchors.filter(r=>r!==nearest&&r.date!==nearest.date)
        .sort((a,b)=>cost(a)-cost(b)||b.date.localeCompare(a.date))];
      const usedDays=new Set<string>();
      const forecasts:{raw:number;rows:Omit<RaceMethod,'weight'>[];vote:number}[]=[];
      for(const r of candidates){
        if(forecasts.length===3)break;
        if(usedDays.has(r.date))continue;
        const isDirect=close(r.distanceM,distanceM);
        const estimate=r.seconds*(distanceM/r.distanceM)**k;
        const v=isDirect?null:transferVdot(distanceM,vdot(r.distanceM,r.seconds));
        const values:Omit<RaceMethod,'weight'>[]=isDirect?
          [{method:'direct',seconds:Math.round(r.seconds),anchorDate:r.date}]:
          [{method:'riegel',seconds:Math.round(estimate),anchorDate:r.date},
            ...(v===null?[]:[{method:'vdot' as const,seconds:Math.round(v),anchorDate:r.date}])];
        const raw=isDirect?r.seconds:v===null?estimate:(estimate+v)/2;
        if(forecasts.length&&Math.abs(raw/forecasts[0].raw-1)>.15){
          if(!factors.includes('discordant-anchor-excluded'))factors.push('discordant-anchor-excluded');
          continue;
        }
        usedDays.add(r.date);
        forecasts.push({raw,rows:values,vote:Math.exp(-2*cost(r))});
      }
      const total=forecasts.reduce((n,f)=>n+f.vote,0);
      const others=total-forecasts[0].vote;
      const first=direct&&others>0?Math.max(.80,forecasts[0].vote/total):forecasts[0].vote/total;
      seconds=0;
      for(const [i,f] of forecasts.entries()){
        const weight=i===0?first:f.vote/others*(1-first);
        seconds+=f.raw*weight;
        methods.push(...f.rows.map(row=>({...row,weight:weight/f.rows.length})));
      }
      if(forecasts.length>1)factors.push('multiple-race-anchors');
      if(methods.some(m=>m.method==='riegel'))factors.push(personal?'personal-fatigue-exponent':'reference-fatigue-exponent');
      band=(direct?.045+age(direct.date,today)*.0004:(stale?.12:.07)+.02*Math.abs(Math.log(distanceM/nearest.distanceM)))+
        .5*Math.max(...methods.map(m=>Math.abs(m.seconds/seconds-1)));
      if(!stale && (direct||anchors.some(a=>a.date!==nearest.date&&Math.abs(vdot(a.distanceM,a.seconds)/vdot(nearest.distanceM,nearest.seconds)-1)<=.12)))confidence='moderate';
    }else{
      // Typical ordinary training pace (no inferred race effort or "best lap").
      // Insufficient for a marathon or half; for short events this is a low-trust
      // completion scenario, not an estimate of maximal speed.
      if(runProxy.length<5||new Set(runProxy.map(r=>r.date)).size<5||distanceM>=21097.5){
        factors.push('insufficient-evidence');return row;
      }
      seconds=med(runProxy.map(r=>r.seconds/r.distanceM))*distanceM*(distanceM===10000?1.035:1);
      const anchorDate=runProxy[0].date;
      methods.push({method:'training-proxy',seconds:Math.round(seconds),anchorDate,weight:1});
      factors.push('ordinary-training-proxy');
      band=.18;
    }
    if(distanceM===42195&&!direct){
      factors.push(adequateMarathonHistory?'marathon-specific-load-observed':'marathon-specific-load-unconfirmed');
      seconds*=adequateMarathonHistory?1.02:1.06;
      band+=adequateMarathonHistory?.025:.065;
      if(!adequateMarathonHistory)confidence='low';
    }
    const nowPenalty=input.recovery==='strained'?1.025:1;
    if(input.recovery==='strained')factors.push('temporary-recovery-strain');
    if(futureDate)factors.push('future-assumes-maintained-fitness');
    const estimate=(base:number,width:number,level:RaceEstimate['confidence']):RaceEstimate=>({
      seconds:Math.round(base),lowerSeconds:Math.round(base*(1-clamp(width,.035,.35))),
      upperSeconds:Math.round(base*(1+clamp(width,.035,.35))),confidence:level,rangeType:'heuristic',
      // A wide uncertainty boundary is not an achievable optimistic finish.
      optimisticSeconds:level==='moderate'?Math.round(base*.98):null,
    });
    row.today=estimate(seconds*nowPenalty,band+(nowPenalty>1?.018:0),confidence);
    // No projected fitness improvements, even with a long lead time. Strain
    // remains in near-term scenarios; recovery is an explicit assumption later.
    if(futureDate){
      if(nowPenalty>1&&horizon>=7)factors.push('future-assumes-recovery');
      row.future=estimate(seconds*(horizon<7?nowPenalty:1),band+Math.min(.10,horizon/1500),horizon>90?'low':confidence);
    }
    return row;
  });
  return {version:'race-forecast-1.1.0',asOf:input.asOf,goalDate:futureDate,distances,trainingWindows};
}
