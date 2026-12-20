import { useState } from 'react';
import { formatDistance } from '../../lib/format';
import { num } from '../../i18n/i18n';
import { InfoDetails, MetricTile } from '../VisualEvidence';
import type { ownerRunContext } from '../../../server/adaptiveCoach/runContext';

const labels={
  road:['Kelias','Road'],trail:['Takas','Trail'],track:['Stadionas','Track'],treadmill:['Bėgimo takelis','Treadmill'],mixed:['Mišri danga','Mixed'],
  temperatureC:['Temperatūra (°C)','Temperature (°C)'],humidityPct:['Drėgmė (%)','Humidity (%)'],windKph:['Vėjas (km/h)','Wind (km/h)'],
  climbM:['Pakilimas (m)','Elevation gain (m)'],cadenceSpm:['Kadencija (ž./min.)','Cadence (steps/min)'],contactMs:['Kontakto laikas (ms)','Ground contact (ms)'],
} as const;
const surfaces=['road','trail','track','treadmill','mixed'] as const;
const fieldSpec=[
  ['temperatureC',-50,60,.1],['humidityPct',0,100,.1],['windKph',0,150,.1],['climbM',0,20000,.1],
  ['cadenceSpm',80,260,.1],['contactMs',80,600,.1],
] as const;
type Quality=ReturnType<typeof ownerRunContext>;

export function RunContextFields({lt,inputClass}:{lt:boolean;inputClass:string}){
  const [surface,setSurface]=useState('');
  const l=(a:string,b:string)=>lt?a:b;
  return <details className="ritmas-subdetails sm:col-span-4">
    <summary>{l('Sąlygos, avalynė ir dinamika','Conditions, shoes and dynamics')}</summary>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <label>{l('Danga','Surface')}<select name="contextSurface" value={surface} onChange={e=>setSurface(e.currentTarget.value)} className={inputClass}>
        <option value="">{l('Nežinoma','Unknown')}</option>
        {surfaces.map(key=><option key={key} value={key}>{labels[key][lt?0:1]}</option>)}
      </select></label>
      <label>{l('Batelių poros pavadinimas','Shoe pair name')}<input name="contextShoe" maxLength={48} className={inputClass}/></label>
      {fieldSpec.map(([key,min,max,step],i)=>(i>=4||(surface!=='treadmill'&&(i===3||surface!=='')))&&
        <label key={key}>{labels[key][lt?0:1]}<input name={'context-'+key} type="number" min={min} max={max} step={step} className={inputClass}/></label>)}
      <label>{l('Dinamikos matavimo įrenginys','Dynamics measuring device')}<input name="contextDevice" maxLength={48} className={inputClass}/></label>
    </div>
  </details>;
}
export function readRunContext(f:FormData){
  const str=(name:string)=>String(f.get(name)??'').trim()||undefined;
  const context={surface:str('contextSurface'),shoe:str('contextShoe'),device:str('contextDevice'),
    ...Object.fromEntries(fieldSpec.map(([key])=>{
      const value=str('context-'+key);return [key,value===undefined?undefined:Number(value)];
    }))};
  const missingDevice=(f.has('context-cadenceSpm')&&str('context-cadenceSpm')!==undefined||
    f.has('context-contactMs')&&str('context-contactMs')!==undefined)&&!context.device;
  return {context:Object.values(context).some(x=>x!=null)?context:undefined,missingDevice};
}

export function RunContextPanel({context:c,lt,units}:{context:Quality;lt:boolean;units:Parameters<typeof formatDistance>[1]}){
  const l=(a:string,b:string)=>lt?a:b;
  const withSurface=c.surfaces.reduce((n,x)=>n+x.count,0);
  const title=l('Sąlygos, avalynė ir dinamika','Conditions, shoes and dynamics');
  const weather=c.weather.filter(w=>w.median!=null);
  const shoeMax=c.shoes.items[0]?.metres??1;
  return <section aria-label={title} className="space-y-3 rounded-xl border border-outline-variant bg-surface-container-low p-3">
    <h4 className="font-headline text-sm font-semibold">{title}</h4>
    <div className="grid gap-3 md:grid-cols-3">
      <div className="min-w-0">
        <h5 className="mb-1 text-xs font-semibold">{l('Sąlygos · 90 d.','Conditions · 90 days')}</h5>
        {withSurface===0&&weather.length===0&&c.climb.metres==null&&<p className="text-xs text-on-surface-variant">{l('Neįrašyta','Not recorded')}</p>}
        {withSurface>0&&<ul className="space-y-1">
          {c.surfaces.map(s=><li key={s.key} className="text-xs"><div className="flex justify-between gap-2"><span>{labels[s.key][lt?0:1]}</span><b className="tabular-nums">{s.count}/{c.runs}</b></div>
            <div aria-hidden="true" className="h-1 rounded-full bg-primary" style={{width:100*s.count/c.runs+'%'}}/></li>)}
        </ul>}
        {(weather.length>0||c.climb.metres!=null)&&<dl className="mt-2 grid grid-cols-2 gap-1">
          {weather.map(w=><MetricTile key={w.key} label={labels[w.key as 'temperatureC'|'humidityPct'|'windKph'][lt?0:1]}
            value={num(w.median!,1)} extra={w.samples+' '+l('įr.','obs.')} />)}
          {c.climb.metres!=null&&<MetricTile label={l('Pakilimas iš viso (m)','Total elevation gain (m)')} value={num(c.climb.metres,0)} extra={c.climb.samples+' '+l('įr.','obs.')} />}
        </dl>}
      </div>
      <div className="min-w-0">
        <h5 className="mb-1 text-xs font-semibold">{l('Batelių kilometražas','Shoe mileage')}</h5>
        {c.shoes.items.length===0?<p className="text-xs text-on-surface-variant">{l('Nepriskirta','No shoe tags')}</p>:<ul className="space-y-1">
          {c.shoes.items.map(s=><li key={s.name} className="text-xs"><div className="flex justify-between gap-2"><span className="min-w-0 break-words">{s.name}</span><b className="shrink-0">{formatDistance(s.metres,units)}</b></div>
            <div aria-hidden="true" className="h-1 rounded-full bg-primary" style={{width:100*s.metres/shoeMax+'%'}}/></li>)}
        </ul>}
        {c.shoes.withDistance>0&&<p className="mt-1 text-xs text-on-surface-variant">{c.shoes.tagged}/{c.shoes.withDistance} {l('įrašų su atstumu priskirta','distance records tagged')}</p>}
        {c.shoes.count>8&&<p className="text-xs text-on-surface-variant">{l('Rodomos 8 daugiausia naudotos poros','Top 8 pairs by recorded distance')}</p>}
      </div>
      <div className="min-w-0">
        <h5 className="mb-1 text-xs font-semibold">{l('Dinamika · 90 d.','Dynamics · 90 days')}</h5>
        {c.dynamics.latest.length===0?<p className="text-xs text-on-surface-variant">{l('Neįrašyta','Not recorded')}</p>:<ul className="space-y-1">
          {c.dynamics.latest.map((x,i)=><li className="rounded-lg bg-surface-container px-2 py-1 text-xs" key={x.date+':'+i}>
            <span className="block break-words text-on-surface-variant">{x.date} · {x.device}{x.surface?' · '+labels[x.surface][lt?0:1]:''}</span>
            <b>{[x.cadenceSpm!=null?num(x.cadenceSpm,1)+' '+l('ž./min.','spm'):null,x.contactMs!=null?num(x.contactMs,1)+' ms':null].filter(Boolean).join(' · ')}</b>
          </li>)}
        </ul>}
      </div>
    </div>
    <InfoDetails label={l('Apie šiuos duomenis','About these data')}>{l(
      'Tik paties pateikti duomenys. Oro rodikliai – įrašytų reikšmių medianos. Bateliams sumuojama tik priskirta distancija. RUNN pagal šiuos duomenis nenustato batelių efektyvumo ir nekoreguoja tempo, plano ar prognozės.',
      'Owner-entered only. Weather figures are medians of recordings. Shoe totals include tagged distance only. RUNN does not infer shoe effectiveness or adjust pace, plans or forecasts from these observations.')}</InfoDetails>
  </section>;
}
