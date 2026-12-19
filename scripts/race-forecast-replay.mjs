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
const validOutcome=(r)=>['owner-confirmed-official','verified-official','synthetic-fixture'].includes(r.provenance)
  && Number.isFinite(r.finishS)&&r.finishS>0&&Number.isFinite(r.distanceM)&&r.distanceM>0
  && instant(r.knownAt)>=instant(r.startAt)+r.finishS*1000;

export function replayRaces({races=[],runs=[],archive=[]},horizons=[7,14]){
  if(new Set(races.map(r=>r.key)).size!==races.length)throw Error('Duplicate race keys');
  const cases=[];
  for(const target of races.filter(validOutcome))for(const horizon of horizons){
    if(!Number.isInteger(horizon)||horizon<1||horizon>90)throw Error('Invalid cutoff');
    const cutoff=instant(target.startAt)-horizon*DAY;
    if(target.targetKnownAt!=null && !(instant(target.targetKnownAt)<=cutoff))continue;
    const history=races.filter(r=>r.key!==target.key&&validOutcome(r)&&instant(r.knownAt)<=cutoff)
      .sort((a,b)=>instant(b.startAt)-instant(a.startAt));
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
      cases.push({key:target.key,horizon, model, observedRuns:active.length, availableRaces:race.length,
        assumedTarget:target.targetKnownAt==null, actualS:target.finishS, seconds,
        errorS:seconds==null?null:seconds-target.finishS,
        intervalCovers:Number.isFinite(low)&&Number.isFinite(high)?target.finishS>=low&&target.finishS<=high:null});
    }
  }
  const metrics=[];
  for(const model of ['ensemble','riegel','vdot','archive'])for(const horizon of horizons) {
    const group=cases.filter(x=>x.model===model&&x.horizon===horizon), scored=group.filter(x=>x.errorS!=null);
    const covered=scored.filter(x=>x.intervalCovers!=null);
    metrics.push({model,horizon,total:group.length,scored:scored.length,
      maeS:average(scored.map(x=>Math.abs(x.errorS))),mapePct:average(scored.map(x=>100*Math.abs(x.errorS)/x.actualS)),
      biasS:average(scored.map(x=>x.errorS)),rangeCoverage:average(covered.map(x=>Number(x.intervalCovers)))});
  }
  const movement=cases.filter(x=>x.horizon===7&&x.seconds!=null).flatMap(x=>{
    const past=cases.find(y=>y.horizon===14&&y.model===x.model&&y.key===x.key&&y.seconds!=null);
    return past?[{key:x.key,model:x.model,deltaS:x.seconds-past.seconds}]:[];
  });
  return {cases,metrics,movement};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length!==3)throw Error('Pass one private JSON input file');
  const rows=JSON.parse(await readFile(process.argv[2],'utf8'));
  console.log(JSON.stringify(replayRaces(rows),null,2));
}
