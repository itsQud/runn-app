import { addDays, daysBetween, isDate, todayLocal } from './dates.ts';

export type SavedForecastDay={date:string;distanceM:number;version:string;seconds:number;createdAt:string};
type Finish={id:string;date:string;distanceM:number;seconds:number;knownAt:string};
export type SavedForecastComparison={
  finishId:string; raceDate:string; distanceM:number; actualSeconds:number;
  snapshot:null|{date:string;daysBefore:number;version:string;seconds:number;errorSeconds:number;absErrorPct:number};
};

/** Compares already recorded current-form estimates, not reconstructed predictions
 * or an event-specific forecast. Selection never uses finishing time or error. */
export function compareSavedForecasts(asOf:string,finishes:Finish[],observations:SavedForecastDay[]):SavedForecastComparison[] {
  const end=Date.parse(asOf+'T23:59:59.999');
  if(!Number.isFinite(end))return [];
  const validObservations=observations.filter(o=>{
    const instant=Date.parse(o.createdAt);
    return Number.isFinite(instant)&&instant<=end&&isDate(o.date)&&todayLocal(new Date(instant))===o.date&&
      o.date>=addDays(asOf,-90)&&o.date<=asOf&&Number.isFinite(o.seconds)&&o.seconds>0&&o.version.length>0;
  });
  return finishes.filter(f=>isDate(f.date)&&f.date<=asOf&&f.date>=addDays(asOf,-90)&&Number.isFinite(f.seconds)&&f.seconds>0&&
    Number.isFinite(Date.parse(f.knownAt))&&Date.parse(f.knownAt)<=end&&todayLocal(new Date(f.knownAt))>=f.date)
    .map(f=>{
      // Pick the freshest available snapshot in the predeclared 7–14-day interval.
      // Same-day model versions are resolved by observation instant, not best error.
      const candidate=validObservations.filter(o=>o.distanceM===f.distanceM&&o.date>=addDays(f.date,-14)&&o.date<=addDays(f.date,-7))
        .sort((a,b)=>b.date.localeCompare(a.date)||Date.parse(b.createdAt)-Date.parse(a.createdAt)||a.version.localeCompare(b.version))[0];
      const snapshot=candidate?{date:candidate.date,daysBefore:daysBetween(candidate.date,f.date),version:candidate.version,
        seconds:candidate.seconds,errorSeconds:candidate.seconds-f.seconds,
        absErrorPct:Math.round(Math.abs(candidate.seconds-f.seconds)*1000/f.seconds)/10}:null;
      return {finishId:f.id,raceDate:f.date,distanceM:f.distanceM,actualSeconds:f.seconds,snapshot};
    });
}
