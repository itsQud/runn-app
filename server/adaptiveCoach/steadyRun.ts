export type SteadySplit = {
  km:number; elapsedS:number; avgHr:number; warmup?:boolean; hrCoverage?:number;
  simultaneousCadenceSpm?:number; cadencePairedCoverage?:number; cadenceOverlap?:number;
};
export type SteadyRunInput = {
  originalMeasurement:boolean; steady:boolean; flat:boolean; continuous:boolean;
  comparableConditions:boolean; comparisonGroup?:number; splits:readonly SteadySplit[];
};
export type SteadyRunFlag =
  | 'conditions-unconfirmed'|'split-sequence-invalid'|'warmup-not-leading'|'not-enough-steady-distance'
  | 'not-enough-steady-time'|'invalid-split-time'|'pace-not-steady'|'implausible-hr'
  | 'hr-coverage-too-low'|'abrupt-hr-change'|'possible-cadence-lock';
type Half = {km:number;elapsedS:number;speedMPerS:number;avgHr:number;efficiency:number};
type CadenceLock = 'possible'|'not_detected'|'unknown';
type SteadyRunAssessment = {
  status:'available'|'unavailable';driftPct:number|null;firstHalf:Half|null;secondHalf:Half|null;
  includedKm:number;droppedWarmupKm:number;droppedMiddleKm:number;flags:SteadyRunFlag[];cadenceLock:CadenceLock;
};
const finiteIn=(n:unknown,min:number,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const total=(rows:readonly SteadySplit[])=>rows.reduce((n,x)=>n+x.elapsedS,0);
function pool(rows:readonly SteadySplit[]):Half {
  const elapsedS=total(rows);
  const avgHr=rows.reduce((n,x)=>n+x.avgHr*x.elapsedS,0)/elapsedS;
  const speedMPerS=1000*rows.length/elapsedS;
  return {km:rows.length,elapsedS,speedMPerS,avgHr,efficiency:speedMPerS/avgHr};
}
function cadenceLockOf(rows:readonly SteadySplit[]):CadenceLock {
  // Overlap is the fraction of time-aligned samples with |bpm - spm| <= 3.
  // Per-kilometre means alone cannot supply alignment.
  const substantial=(x:SteadySplit)=>finiteIn(x.simultaneousCadenceSpm,100,240)&&
    finiteIn(x.cadencePairedCoverage,.8,1)&&finiteIn(x.cadenceOverlap,0,1);
  let contiguous=0;
  for(const x of rows){
    contiguous=substantial(x)&&x.cadenceOverlap!>=.8?contiguous+1:0;
    if(contiguous>=2)return 'possible';
  }
  return rows.every(substantial)?'not_detected':'unknown';
}
/** Field proxy on equal distances. Positive drift means less speed per bpm in the later half. */
export function assessSteadyRun(input:SteadyRunInput):SteadyRunAssessment{
  const flags=new Set<SteadyRunFlag>();
  let droppedWarmupKm=0,droppedMiddleKm=0;
  let cadenceLock:CadenceLock='unknown';
  const unavailable=():SteadyRunAssessment=>({status:'unavailable',driftPct:null,firstHalf:null,secondHalf:null,
    includedKm:0,droppedWarmupKm,droppedMiddleKm,flags:[...flags],cadenceLock});
  if(input.originalMeasurement!==true||input.steady!==true||input.flat!==true||input.continuous!==true||
    input.comparableConditions!==true)flags.add('conditions-unconfirmed');
  const rows=input.splits;
  if(!Array.isArray(rows)||rows.length<1||rows.length>100||Array.from(rows).some((s,i)=>!s||s.km!==i+1)){
    flags.add('split-sequence-invalid');return unavailable();
  }
  while(droppedWarmupKm<rows.length&&rows[droppedWarmupKm].warmup===true)droppedWarmupKm++;
  if(rows.slice(droppedWarmupKm).some(s=>s.warmup===true))flags.add('warmup-not-leading');
  droppedWarmupKm=Math.max(1,droppedWarmupKm);
  const working=rows.slice(droppedWarmupKm);
  if(working.length<6)flags.add('not-enough-steady-distance');
  if(working.some(s=>!finiteIn(s.elapsedS,140,900)))flags.add('invalid-split-time');
  if(working.some(s=>!finiteIn(s.avgHr,45,225)))flags.add('implausible-hr');
  if(working.some(s=>s.hrCoverage!==undefined&&!finiteIn(s.hrCoverage,.8,1)))flags.add('hr-coverage-too-low');
  if(flags.size)return unavailable();
  const times=working.map(s=>s.elapsedS).sort((a,b)=>a-b);
  const typical=(times[(times.length-1)>>1]+times[times.length>>1])/2;
  if(working.some(s=>Math.abs(s.elapsedS/typical-1)>.12))flags.add('pace-not-steady');
  if(working.some((s,i)=>i>0&&Math.abs(working[i-1].avgHr-s.avgHr)>25))flags.add('abrupt-hr-change');
  cadenceLock=cadenceLockOf(working);
  if(cadenceLock==='possible')flags.add('possible-cadence-lock');
  const split=Math.floor(working.length/2);
  droppedMiddleKm=working.length%2;
  const a=working.slice(0,split),b=working.slice(split+droppedMiddleKm);
  if(total(a)<720||total(b)<720)flags.add('not-enough-steady-time');
  if(Math.abs(total(a)/total(b)-1)>.08)flags.add('pace-not-steady');
  if(flags.size)return unavailable();
  const firstHalf=pool(a),secondHalf=pool(b);
  return {status:'available',driftPct:100*(firstHalf.efficiency-secondHalf.efficiency)/firstHalf.efficiency,
    firstHalf,secondHalf,includedKm:a.length+b.length,droppedWarmupKm,droppedMiddleKm,flags:[],cadenceLock};
}
