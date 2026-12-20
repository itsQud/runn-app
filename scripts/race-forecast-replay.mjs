/** Offline replay. Run with Node 24 and a private JSON input file:
 * node scripts/race-forecast-replay.mjs /path/to/observations.json
 * Never commit real athlete inputs or output. Inputs without a knowable observation instant are excluded. */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { forecastRaceResults } from '../server/analytics/raceForecast.ts';
import { timeForVdot, vdotFromRace } from '../server/analytics/fitness.ts';

const DAY=86400000;
const instant=(s)=>typeof s==='string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
const average=(a)=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const median=(a)=>{
  const sorted=[...a].sort((x,y)=>x-y);
  return sorted.length?(sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.floor(sorted.length/2)])/2:null;
};
const validOutcome=(r)=>['owner-confirmed-official','verified-official','synthetic-fixture'].includes(r.provenance)
  && Number.isFinite(r.finishS)&&r.finishS>0&&Number.isFinite(r.distanceM)&&r.distanceM>0
  && instant(r.knownAt)>=instant(r.startAt)+r.finishS*1000;

// Keep each race identity separate from the chronological values of its result.
// A corrections file is opt-in. Deleted results are excluded throughout by the caller
// (never retain a tombstone with the deleted performance in a replay export).
function raceTimelines(races, revisions){
  if(new Set(races.map(r=>r.key)).size!==races.length)throw Error('Duplicate race keys');
  const timelines = new Map(races.filter(validOutcome).map(r=>[r.key,[r]]));
  for (const rev of revisions) {
    const versions=timelines.get(rev.key);
    if(!versions)throw Error('Race correction requires a verified original result');
    // Corrections may only change the finish time. Do not silently rewrite
    // distance, start time, target-known date or provenance of the original event.
    if(Object.keys(rev).some(k=>!['key','knownAt','finishS'].includes(k)))throw Error('Unexpected race correction field');
    const changed={...versions[0],knownAt:rev.knownAt,finishS:rev.finishS};
    if(!validOutcome(changed)||!(instant(changed.knownAt)>instant(versions[0].knownAt)))throw Error('Invalid race correction');
    if(versions.some(v=>instant(v.knownAt)===instant(changed.knownAt)))throw Error('Ambiguous race observation');
    versions.push(changed);
  }
  for(const versions of timelines.values()) versions.sort((a,b)=>instant(a.knownAt)-instant(b.knownAt));
  return timelines;
}

export function replayRaces({races=[],finishRevisions=[],runs=[],archive=[]},horizons=[7,14]){
  if (!horizons.length || new Set(horizons).size!==horizons.length ||
      horizons.some(h=>!Number.isInteger(h)||h<1||h>90)) throw Error('Invalid cutoff');
  const timelines=raceTimelines(races,finishRevisions);
  const cases=[];
  // Use the latest corrected finish as ground truth for scoring only, never
  // as an input at earlier cutoffs. The target is excluded by a stable event key.
  for(const versions of timelines.values())for(const horizon of horizons){
    const target=versions.at(-1);
    const cutoff=instant(target.startAt)-horizon*DAY;
    if(target.targetKnownAt!=null && !(instant(target.targetKnownAt)<=cutoff))continue;
    const history=[...timelines.entries()].flatMap(([key,entries])=>{
      if(key===target.key)return [];
      const known=entries.findLast(r=>instant(r.knownAt)<=cutoff);
      return known?[known]:[];
    }).sort((a,b)=>instant(b.startAt)-instant(a.startAt));
    const observations=new Map();
    for(const run of runs){
      const recorded=instant(run.knownAt), finished=instant(run.endAt);
      if(!['owner-direct-approved','provider-evaluation-approved','synthetic-fixture'].includes(run.provenance)
        || run.provider==='strava' || !run.key || !(finished<cutoff && finished<=recorded && recorded<=cutoff))continue;
      const prev=observations.get(run.key);
      if(prev && instant(prev.knownAt)===recorded)throw Error('Ambiguous activity observation');
      if(!prev || instant(prev.knownAt)<recorded)observations.set(run.key,run);
    }
    const race=history.map(r=>({date:r.localDate??r.startAt.slice(0,10),distanceM:r.distanceM,seconds:r.finishS,knownAt:r.knownAt}));
    const asOf=new Date(cutoff).toISOString();
    const active=[...observations.values()].filter(r=>r.deleted!==true);
    const v=forecastRaceResults({asOf, goalDate:target.localDate??target.startAt.slice(0,10), races:race, runs:active});
    const p=v.distances.find(x=>x.distanceM===target.distanceM)?.future;
    const nearest=history[0];
    const archived=archive.filter(r=>r.key===target.key&&r.provenance==='recorded-pre-race'&&instant(r.asOf)===cutoff&&instant(r.savedAt)===cutoff);
    if(archived.length>1)throw Error('Ambiguous archived prediction');
    const perModel=[
      ['ensemble',p?.seconds,p?.lowerSeconds,p?.upperSeconds],
      ['riegel',nearest?nearest.finishS*(target.distanceM/nearest.distanceM)**1.07:null],
      ['vdot',nearest?timeForVdot(target.distanceM,vdotFromRace(nearest.distanceM,nearest.finishS)):null],
      ['archive',archived[0]?.seconds],
    ];
    for(const [model,point,low,high] of perModel) {
      const seconds=Number.isFinite(point)&&point>0?point:null;
      cases.push({key:target.key,distanceM:target.distanceM,horizon, model, observedRuns:active.length, availableRaces:race.length,
        assumedTarget:target.targetKnownAt==null, actualS:target.finishS, seconds,
        errorS:seconds==null?null:seconds-target.finishS,
        intervalCovers:Number.isFinite(low)&&Number.isFinite(high)?target.finishS>=low&&target.finishS<=high:null});
    }
  }
  const models=['ensemble','riegel','vdot','archive'];
  const metrics=[];
  const byDistance=[];
  const paired=[];
  function measure(group) {
    const scored=group.filter(x=>x.errorS!=null);
    const covered=scored.filter(x=>x.intervalCovers!=null);
    return {total:group.length,scored:scored.length,intervalScored:covered.length,
      maeS:average(scored.map(x=>Math.abs(x.errorS))),medianAbsoluteErrorS:median(scored.map(x=>Math.abs(x.errorS))),
      mapePct:average(scored.map(x=>100*Math.abs(x.errorS)/x.actualS)),
      biasS:average(scored.map(x=>x.errorS)),rangeCoverage:average(covered.map(x=>Number(x.intervalCovers)))};
  }
  for(const model of models)for(const horizon of horizons) {
    const group=cases.filter(x=>x.model===model&&x.horizon===horizon);
    metrics.push({model,horizon,...measure(group)});
    for(const distanceM of new Set(group.map(x=>x.distanceM))) {
      byDistance.push({model,horizon,distanceM,...measure(group.filter(x=>x.distanceM===distanceM))});
    }
    if(model==='ensemble')continue;
    const verifiedTargets=new Map(cases.filter(x=>x.model==='ensemble'&&x.horizon===horizon&&
      x.errorS!=null&&!x.assumedTarget).map(x=>[x.key,x]));
    const shared=group.filter(x=>x.errorS!=null&&verifiedTargets.has(x.key));
    if(shared.length) paired.push({baseline:model,horizon,
      ensemble:measure(shared.map(x=>verifiedTargets.get(x.key))),comparison:measure(shared)});
  }
  const movement=cases.filter(x=>x.horizon===7&&x.seconds!=null).flatMap(x=>{
    const past=cases.find(y=>y.horizon===14&&y.model===x.model&&y.key===x.key&&y.seconds!=null);
    return past?[{key:x.key,model:x.model,deltaS:x.seconds-past.seconds}]:[];
  });
  return {cases,metrics,byDistance,paired,movement};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==3)throw Error('Pass one private JSON input file');
  const rows=JSON.parse(await readFile(process.argv[2],'utf8'));
  console.log(JSON.stringify(replayRaces(rows),null,2));
}
