import { useState } from 'react';

export type MaxHrSource = 'test' | 'measurement' | 'device_estimate' | 'unknown';
const valid = (v:number) => Number.isInteger(v) && v>=100 && v<=240;

export function MaxHrFields({lt,initial,initialSource,deviceMaxHr,onAnswer,inputClass}: {
  lt:boolean; initial?:number|null; initialSource?:MaxHrSource; deviceMaxHr?:number;
  onAnswer?:(maxHr:number|null|undefined,source?:MaxHrSource)=>void; inputClass:string;
}) {
  const [choice, setChoice] = useState(initial === null ? 'unknown' : initial === undefined ? '' : 'yes');
  const [value,setValue] = useState(initial == null ? '' : String(initial));
  const [source,setSource] = useState<MaxHrSource>(initialSource ?? 'unknown');
  const change = (next:string, v=value, s=source) => {
    setChoice(next); setValue(v); setSource(s);
    const known=next==='yes'&&valid(Number(v));
    onAnswer?.(next==='unknown'?null:known?Number(v):undefined,known?s:undefined);
  };
  return <fieldset className="space-y-2">
    <legend className="font-semibold">{lt?'Ar žinai savo maksimalų pulsą (Max HR)?':'Do you know your maximum heart rate (Max HR)?'}</legend>
    <div className="flex flex-wrap gap-2">
      {([['yes',lt?'Taip':'Yes'],['unknown',lt?'Nežinau':'I don’t know']] as const).map(([v,label])=><label key={v} className="flex items-center gap-2 rounded-lg border border-outline-variant px-3 py-2"><input type="radio" name="maxHrChoice" value={v} checked={choice===v} onChange={()=>change(v)}/>{label}</label>)}
    </div>
    {deviceMaxHr!==undefined&&valid(deviceMaxHr)&&<div className="flex flex-wrap items-center gap-2">
      <span>{lt?'Įrenginio nustatymas':'Device setting'}: {deviceMaxHr} bpm</span>
      <button type="button" className="rounded-lg border border-outline-variant px-3 py-2" onClick={()=>change('yes',String(deviceMaxHr),'device_estimate')}>{lt?'Naudoti šią reikšmę':'Use this value'}</button>
    </div>}
    {choice==='yes'&&<div className="grid gap-2 sm:grid-cols-2">
      <label>{lt?'Maksimalus pulsas (bpm)':'Maximum heart rate (bpm)'}<input name="maxHr" type="number" min={100} max={240} step={1} required value={value} className={inputClass} onChange={e=>change('yes',e.target.value)}/></label>
      <label>{lt?'Šaltinis':'Source'}<select name="maxHrSource" className={inputClass} value={source} onChange={e=>change('yes',value,e.target.value as MaxHrSource)}>
        <option value="unknown">{lt?'Nežinau':'Unknown'}</option><option value="test">{lt?'Testas':'Test'}</option><option value="measurement">{lt?'Ankstesnis patikimas matavimas':'Previous reliable measurement'}</option><option value="device_estimate">{lt?'Įrenginio įvertis':'Device estimate'}</option>
      </select></label>
    </div>}
  </fieldset>;
}
