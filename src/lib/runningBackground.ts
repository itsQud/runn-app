export const runningPatterns=['regular','occasional','returning','starting'] as const;
export type RunningPattern=typeof runningPatterns[number];
export type RunningBackground={
  pattern:RunningPattern; typicalMinutes?:number; lastRunWithin?:'week'|'fortnight'|'month'|'older'; months?:number; daysPerWeek?:number; typicalKm?:number; currentWeeklyKm?:number; recentLongestKm?:number; lifetimeLongestKm?:number;
  breakWeeks?:number; oldWeeklyKm?:number; activeMinutes?:number; activeDays?:number; lastRun?:string;
  ranRegularly?:boolean; strengthOrOtherSport?:boolean; walksRegularly?:boolean;
};
type NumericKey=Exclude<keyof RunningBackground,'pattern'|'lastRun'|'lastRunWithin'|'ranRegularly'|'strengthOrOtherSport'|'walksRegularly'>;
const ranges:Record<NumericKey,readonly [number,number,number]>={
  typicalMinutes:[10,180,1],months:[1,1000,1],daysPerWeek:[0,7,1],typicalKm:[.1,200,.1],currentWeeklyKm:[.1,300,.1],recentLongestKm:[.1,100,.1],lifetimeLongestKm:[.1,300,.1],
  breakWeeks:[1,1000,1],oldWeeklyKm:[1,300,1],activeMinutes:[0,180,1],activeDays:[0,7,1],
};
const fields={
  regular:['months','daysPerWeek','currentWeeklyKm','typicalMinutes','typicalKm','lastRun','lastRunWithin','recentLongestKm'],
  occasional:['lastRun','lastRunWithin','daysPerWeek','typicalMinutes','typicalKm','ranRegularly','lifetimeLongestKm'],
  returning:['months','breakWeeks','lastRun','lastRunWithin','oldWeeklyKm','lifetimeLongestKm','activeDays'],
  starting:['activeDays','activeMinutes','walksRegularly','strengthOrOtherSport'],
} as const satisfies Record<RunningPattern,readonly (keyof RunningBackground)[]>;
export const runningBackgroundFields=(pattern:RunningPattern)=>fields[pattern];
export const runningBackgroundRange=(key:NumericKey)=>ranges[key];
export function isBackgroundNumeric(key:keyof RunningBackground):key is NumericKey{return Object.hasOwn(ranges,key);}
export function readRunningBackground(raw:unknown,today:string):RunningBackground|undefined{
  if(!raw||typeof raw!=='object')return undefined;
  const r=raw as Record<string,unknown>, pattern=runningPatterns.find(p=>p===r.pattern);
  if(!pattern)return undefined;
  const out:Record<string,string|number|boolean>={pattern};
  for(const key of fields[pattern]){
    const v=r[key];
    if(isBackgroundNumeric(key)){
      const [min,max,step]=ranges[key];
      if(typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max&&Math.abs(v/step-Math.round(v/step))<1e-8)out[key]=v;
    }else if(key==='lastRun'){
      if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'1900-01-01'||v>today)continue;
      const t=Date.parse(v+'T00:00:00Z');
      if(Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v)out[key]=v;
    }else if(key==='lastRunWithin'){
      if(v==='week'||v==='fortnight'||v==='month'||v==='older')out[key]=v;
    }else if(typeof v==='boolean')out[key]=v;
  }
  return {...out,pattern};
}
