import { isBackgroundNumeric, runningBackgroundFields, runningBackgroundRange, type RunningBackground } from '../../lib/runningBackground';
const names={
  months:['Kiek mėnesių bėgioji arba anksčiau bėgiojai reguliariai?','For how many months have you run regularly, now or before?'],
  daysPerWeek:['Kiek dienų per savaitę bėgi?','How many days per week do you run?'],
  typicalKm:['Įprastas bėgimo atstumas (km)','Typical run distance (km)'],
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
export function RunningBackgroundFields({value,lt,today,inputClass,onChange}:{value:RunningBackground;lt:boolean;today:string;inputClass:string;onChange:(x:RunningBackground)=>void}){
  return <fieldset className="space-y-3">
    <legend className="font-semibold">{lt?'Tavo bėgimo patirtis':'Your running background'}</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      {runningBackgroundFields(value.pattern).map(key=>{
        const title=names[key][lt?0:1];
        if(isBackgroundNumeric(key)){
          const [min,max,step]=runningBackgroundRange(key);
          return <label key={key} className="block text-sm">{title}
            <input className={inputClass} type="number" min={min} max={max} step={step} value={value[key]??''}
              onChange={e=>onChange({...value,[key]:e.currentTarget.value===''?undefined:e.currentTarget.valueAsNumber})}/>
          </label>;
        }
        if(key==='lastRun')return <label key={key} className="block text-sm">{title}
          <input className={inputClass} type="date" min="1900-01-01" max={today} value={value.lastRun??''}
            onChange={e=>onChange({...value,lastRun:e.currentTarget.value||undefined})}/>
        </label>;
        return <label key={key} className="block text-sm">{title}
          <select className={inputClass} value={value[key]===undefined?'':String(value[key])}
            onChange={e=>onChange({...value,[key]:e.currentTarget.value===''?undefined:e.currentTarget.value==='true'})}>
            <option value="">{lt?'Nepasirinkta':'Not selected'}</option><option value="true">{lt?'Taip':'Yes'}</option><option value="false">{lt?'Ne':'No'}</option>
          </select>
        </label>;
      })}
    </div>
  </fieldset>;
}
