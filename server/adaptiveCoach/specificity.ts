export type TrainingFocus = 'balanced' | 'speed' | 'endurance';
export type RaceBand = '5k' | '10k' | 'half' | 'marathon';
export type FocusBlock = { kind: 'intervals' | 'tempo'; reps: number; work: number; rpe: [number, number] };
type Specificity = { band: RaceBand; buildDays: number; taperDays: number; longShare: number; block: FocusBlock };

// Pilot defaults, not physiological cutoffs. The whole eight-week marathon window
// includes taper; it is not eight weeks of ever-increasing load.
const distances: [number,Specificity][] = [
  [5000,{band:'5k',buildDays:35,taperDays:7,longShare:.30,block:{kind:'intervals',reps:4,work:2,rpe:[6,7]}}],
  [10000,{band:'10k',buildDays:42,taperDays:7,longShare:.33,block:{kind:'intervals',reps:3,work:3,rpe:[6,7]}}],
  [21097.5,{band:'half',buildDays:49,taperDays:14,longShare:.36,block:{kind:'tempo',reps:2,work:6,rpe:[5,6]}}],
  [42195,{band:'marathon',buildDays:56,taperDays:21,longShare:.40,block:{kind:'tempo',reps:2,work:7,rpe:[4,5]}}],
];
export function raceSpecificity(distanceM?:number):Specificity|undefined {
  return typeof distanceM==='number'
    ? distances.find(([m])=>Math.abs(distanceM-m)<=m*.025)?.[1]
    : undefined;
}
export function eventBlock(race:Specificity|undefined,focus:TrainingFocus,polarized:boolean,threshold:boolean,tapering:boolean):FocusBlock {
  const block:FocusBlock=race?.block??(polarized?
    {kind:'intervals',reps:4,work:2,rpe:[6,7]}:{kind:'tempo',reps:2,work:6,rpe:[5,6]});
  const endurance=focus==='endurance';
  const shortened=focus==='speed'||(polarized&&race?.band==='5k');
  const extraRep=shortened&&block.kind==='intervals'&&!tapering;
  if(threshold) return {kind:'tempo',reps:2,work:Math.min(tapering?3:6,block.work),rpe:[5,6]};
  if(endurance&&race?.band==='5k') return {kind:'tempo',reps:2,work:tapering?2:4,rpe:[5,6]};
  return {...block,work:Math.min(tapering?3:Infinity,Math.max(1,block.work-Number(shortened))),
    reps:Math.max(2,block.reps+Number(extraRep)-Number(endurance||tapering)),
    rpe:endurance?[Math.max(3,block.rpe[0]-1),block.rpe[0]]:block.rpe};
}
