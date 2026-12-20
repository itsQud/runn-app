import { isBackgroundNumeric, runningBackgroundFields, type RunningBackground } from '../../lib/runningBackground';
const names={
  typicalMinutes:['Kiek paprastai trunka lengvas bėgimas?','How long is a typical easy run?'],
  lastRunWithin:['Kada paskutinį kartą bėgai?','When did you last run?'],
  months:['Kiek mėnesių bėgioji arba anksčiau bėgiojai reguliariai?','For how many months have you run regularly, now or before?'],
  daysPerWeek:['Kiek dienų per savaitę bėgi?','How many days per week do you run?'],
  typicalKm:['Įprastas bėgimo atstumas (km)','Typical run distance (km)'],
  currentWeeklyKm:['Kiek kilometrų įprastai nubėgi per savaitę?','How far do you usually run per week?'],
  recentLongestKm:['Ilgiausias bėgimas per pastarąsias 4 savaites (km)','Longest run in the last 4 weeks (km)'],
  lifetimeLongestKm:['Ilgiausias tavo bėgimas (km)','Your longest-ever run (km)'],
  breakWeeks:['Kiek savaičių nebėgioji reguliariai?','Weeks since you last ran regularly'],
  oldWeeklyKm:['Ankstesnis savaitės kilometražas (km)','Previous weekly distance (km)'],
  activeMinutes:['Kiek minučių gali judėti be didelio nuovargio?','How many minutes can you stay active comfortably?'],
  activeDays:['Kiek dienų per savaitę aktyviai judi?','How many days per week are you active?'],
  lastRun:['Kada paskutinį kartą bėgai?','When did you last run?'],
  ranRegularly:['Ar anksčiau bėgiojai reguliariai?','Have you run regularly before?'],
  strengthOrOtherSport:['Ar užsiimi kita sporto šaka?','Do you do another sport?'],
  walksRegularly:['Ar reguliariai vaikštai?','Do you walk regularly?'],
} as const;
// For ranges, store the lower bound (not the midpoint) as the declared planning input.
const ranges={
  months:[[1,'1–2'],[3,'3–5'],[6,'6–11'],[12,'12–23'],[24,'24–35'],[36,'36+']],
  daysPerWeek:Array.from({length:8},(_,n)=>[n,String(n)] as const),
  typicalKm:[[1,'1–2'],[3,'3–4'],[5,'5–7'],[8,'8–9'],[10,'10–14'],[15,'15+']],
  typicalMinutes:[[10,'10–19'],[20,'20–29'],[30,'30–44'],[45,'45–59'],[60,'60–74'],[75,'75–89'],[90,'90+']],
  currentWeeklyKm:[[1,'1–9'],[10,'10–19'],[20,'20–29'],[30,'30–39'],[40,'40–49'],[50,'50–59'],[60,'60–79'],[80,'80+']],
  recentLongestKm:[[1,'1–4'],[5,'5–9'],[10,'10–14'],[15,'15–20'],[21,'21–29'],[30,'30+']],
  lifetimeLongestKm:[[1,'1–4'],[5,'5–9'],[10,'10–20'],[21,'21–41'],[42,'42+']],
  breakWeeks:[[1,'1–2'],[3,'3–4'],[5,'5–8'],[9,'9–12'],[13,'13–25'],[26,'26+']],
  oldWeeklyKm:[[1,'1–9'],[10,'10–24'],[25,'25–44'],[45,'45–59'],[60,'60+']],
  activeMinutes:[[0,'0–9'],[10,'10–19'],[20,'20–29'],[30,'30–44'],[45,'45–59'],[60,'60+']],
  activeDays:Array.from({length:8},(_,n)=>[n,String(n)] as const),
} as const;

export function RunningBackgroundFields({value,lt,inputClass,onChange}:{value:RunningBackground;lt:boolean;inputClass:string;onChange:(x:RunningBackground)=>void}){
  const skip=lt?'Nežinau / praleisti':'Not sure / skip';
  return <fieldset className="space-y-3">
    <legend className="font-semibold">{lt?'Tavo bėgimo patirtis':'Your running background'}</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      {runningBackgroundFields(value.pattern).map(key=>{
        // An older exact date remains usable until the runner chooses a recency range.
        if(key==='lastRun')return null;
        const title=names[key][lt?0:1];
        if(isBackgroundNumeric(key)){
          const options:readonly (readonly [number,string])[]=ranges[key];
          const selected=value[key];
          return <label key={key} className="block text-sm">{title}
            <select className={inputClass} value={selected??''}
              onChange={e=>onChange({...value,[key]:e.currentTarget.value===''?undefined:Number(e.currentTarget.value)})}>
              <option value="">{skip}</option>
              {selected!==undefined&&!options.some(([n])=>n===selected)&&<option value={selected}>{selected}</option>}
              {options.map(([n,label])=><option key={n} value={n}>{label}</option>)}
            </select>
          </label>;
        }
        if(key==='lastRunWithin')return <label key={key} className="block text-sm">{title}
          <select className={inputClass} value={value.lastRunWithin??(value.lastRun?'saved':'')}
            onChange={e=>{const selected=e.currentTarget.value;if(selected!=='saved')onChange({...value,lastRun:undefined,lastRunWithin:selected===''?undefined:selected as RunningBackground['lastRunWithin']});}}>
            <option value="">{skip}</option>
            {value.lastRun&&<option value="saved">{value.lastRun}</option>}
            <option value="week">{lt?'Per paskutines 7 dienas':'Within 7 days'}</option>
            <option value="fortnight">{lt?'Prieš 8–14 dienų':'8–14 days ago'}</option>
            <option value="month">{lt?'Prieš 15–30 dienų':'15–30 days ago'}</option>
            <option value="older">{lt?'Seniau nei prieš mėnesį':'More than a month ago'}</option>
          </select>
        </label>;
        return <label key={key} className="block text-sm">{title}
          <select className={inputClass} value={value[key]===undefined?'':String(value[key])}
            onChange={e=>onChange({...value,[key]:e.currentTarget.value===''?undefined:e.currentTarget.value==='true'})}>
            <option value="">{skip}</option><option value="true">{lt?'Taip':'Yes'}</option><option value="false">{lt?'Ne':'No'}</option>
          </select>
        </label>;
      })}
    </div>
  </fieldset>;
}
