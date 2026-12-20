/** Largest remainder in tenths of a percent; visible numbers sum to 100.0. */
export function exactShares(seconds:readonly number[]):number[] {
  const sum=seconds.reduce((a,b)=>a+b,0);
  if(!Number.isFinite(sum)||sum<=0||!seconds.every(s=>Number.isFinite(s)&&s>=0))return seconds.map(()=>0);
  const fractions=seconds.map(s=>s/sum*1000), points=fractions.map(Math.floor);
  const ranked=fractions.map((f,i)=>({i,part:f-points[i]})).sort((a,b)=>b.part-a.part||a.i-b.i);
  const pending=1000-points.reduce((a,b)=>a+b,0);
  for(let i=0;i<pending&&i<ranked.length;i++)points[ranked[i].i]++;
  return points.map(p=>p/10);
}
