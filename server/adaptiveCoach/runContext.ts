import { addDays } from '../analytics/dates.ts';

export const runSurfaces=['road','trail','track','treadmill','mixed'] as const;
type Surface=typeof runSurfaces[number];
export type OwnerRunContext={
  surface?:Surface; temperatureC?:number; humidityPct?:number; windKph?:number; climbM?:number;
  shoe?:string; device?:string; cadenceSpm?:number; contactMs?:number;
};
type ContextRun={date:string;distanceM?:number;context?:OwnerRunContext};
const finite=(x:unknown,a:number,b:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=a&&x<=b;
const tag=(s:unknown)=>typeof s==='string'?s.normalize('NFKC').trim().replace(/\s+/gu,' ').slice(0,48):'';
const sum=(values:number[])=>values.reduce((a,b)=>a+b,0);
function median(values:number[]){
  const a=[...values].sort((x,y)=>x-y);
  return a.length?(a[(a.length-1)>>1]+a[a.length>>1])/2:null;
}

/** Input is the owner's already selected, closed-day and as-of eligible history. */
export function ownerRunContext(date:string, selected:ContextRun[]){
  const closed=addDays(date,-1);
  const runs=selected.filter(r=>r.date<=closed);
  const recent=runs.filter(r=>r.date>=addDays(date,-90));
  const surfaces=runSurfaces.map(key=>({key,count:recent.filter(r=>r.context?.surface===key).length})).filter(s=>s.count);
  const outside=recent.filter(r=>r.context?.surface!=null&&runSurfaces.includes(r.context.surface)&&r.context.surface!=='treadmill');
  const weather=[
    {key:'temperatureC',min:-50,max:60},
    {key:'humidityPct',min:0,max:100},
    {key:'windKph',min:0,max:150},
  ].map(({key,min,max})=>{
    const values=outside.flatMap(r=>{
      const x=r.context?.[key as 'temperatureC'|'humidityPct'|'windKph'];
      return finite(x,min,max)?[x]:[];
    });return {key,median:median(values),samples:values.length};
  });
  const climb=recent.flatMap(r=>{
    const x=r.context?.climbM;
    return r.context?.surface!=='treadmill'&&finite(x,0,20000)?[x]:[];
  });
  const shoed=new Map<string,{name:string;metres:number;runs:number}>();
  let withDistance=0, tagged=0;
  for(const r of runs){
    if(!finite(r.distanceM,1,200000))continue;
    withDistance++;
    const name=tag(r.context?.shoe);
    if(!name)continue;
    tagged++;
    const key=name.toLowerCase(), prev=shoed.get(key);
    shoed.set(key,{name,metres:(prev?.metres??0)+r.distanceM,runs:(prev?.runs??0)+1});
  }
  const shoes=[...shoed.values()].sort((a,b)=>b.metres-a.metres||a.name.localeCompare(b.name));
  const observations=recent.flatMap(r=>{
    const c=r.context,device=tag(c?.device);
    if(!device)return [];
    const cadence=finite(c?.cadenceSpm,80,260)?c.cadenceSpm:null;
    const contact=finite(c?.contactMs,80,600)?c.contactMs:null;
    return cadence!=null||contact!=null?[{date:r.date,device,surface:c?.surface??null,cadenceSpm:cadence,contactMs:contact}]:[];
  }).sort((a,b)=>a.date.localeCompare(b.date));
  return {source:'owner-run' as const,throughDate:closed,days:90,runs:recent.length,
    surfaces,weather,climb:{metres:climb.length?sum(climb):null,samples:climb.length},
    shoes:{withDistance,tagged,count:shoes.length,items:shoes.slice(0,8)},
    dynamics:{samples:observations.length,latest:observations.slice(-6).reverse()}};
}
