import type { ReactNode } from 'react';
import './visual-evidence.css';

export function InfoDetails({label,children}:{label:string;children:ReactNode}) {
  return <details className="visual-info">
    <summary aria-label={label} title={label}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" width="17" height="17">
        <circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01" strokeLinecap="round"/>
      </svg>
    </summary>
    <div>{children}</div>
  </details>;
}
export function MetricTile({label,value,extra}:{label:ReactNode;value:ReactNode;extra?:ReactNode}) {
  return <div className="visual-metric"><dt>{label}</dt><dd>{value}{extra&&<small>{extra}</small>}</dd></div>;
}
export type Segment = {key:string;amount:number;label:string;variant?:'current'|'context'|'reference'|'empty'};
/** Shares only for observations that have a meaningful common denominator. */
export function DataSegments({label,parts}:{label:string;parts:Segment[]}) {
  const values=parts.filter(p=>Number.isFinite(p.amount)&&p.amount>0);
  if(!values.length)return null;
  return <div className="visual-segments" role="img" aria-label={label}>
    {values.map(p=><span key={p.key} className={'visual-'+(p.variant??'context')} aria-hidden="true"
      title={p.label} style={{flexGrow:p.amount}} />)}
  </div>;
}
/** Plot an indicative range, not a percent or calibrated confidence interval. */
export function EstimateRange({lower,upper,estimate,optimistic,domain,label}:{lower:number;upper:number;estimate:number;optimistic:number|null;domain:[number,number];label:string}) {
  const [min,max]=domain;
  if(![min,max,lower,upper,estimate].every(Number.isFinite)||max<=min||upper<lower)return null;
  const pos=(n:number)=>Math.max(0,Math.min(100,(n-min)/(max-min)*100));
  return <div className="visual-estimate-range" role="img" aria-label={label}>
    <span className="visual-range-rail" aria-hidden="true"/>
    <span className="visual-range-band" aria-hidden="true" style={{left:pos(lower)+'%',width:(pos(upper)-pos(lower))+'%'}}/>
    {optimistic!=null&&Number.isFinite(optimistic)&&<span className="visual-range-optimistic" aria-hidden="true" style={{left:pos(optimistic)+'%'}}/>}
    <span className="visual-range-estimate" aria-hidden="true" style={{left:pos(estimate)+'%'}}/>
  </div>;
}

/** One shared zero-based scale for positive comparable measurements. Missing never fills the track. */
export function MeasuredBars({label,rows}:{label:string;rows:{label:string;value:number|null;display:string;reference?:boolean}[]}) {
  const scale=Math.max(0,...rows.map(r=>r.value!=null&&Number.isFinite(r.value)?r.value:0));
  return <dl className="visual-measurements" aria-label={label}>
    {rows.map(r=>{
      const valid=r.value!=null&&Number.isFinite(r.value)&&r.value>=0;
      return <div key={r.label}>
        <dt>{r.label}</dt><dd>{r.display}</dd>
        {valid&&scale>0&&<span className="visual-measurements-track" aria-hidden="true">
          <span className={r.reference?'visual-measurements-reference':''} style={{width:100*r.value!/scale+'%'}}/>
        </span>}
      </div>;
    })}
  </dl>;
}
