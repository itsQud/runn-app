import { useMe } from '../../auth/AuthContext';
import { useApi } from '../../lib/useApi';
import { formatDistance, formatPace, formatRaceTime } from '../../lib/format';
import { getLang, num } from '../../i18n/i18n';
import { ErrorNote, Loading } from '../ui';
import type { AthleteModelResponse } from './AthleteEvidencePanel';
import { AssessmentTrend } from './AssessmentTrend';
import { canOpenRunnCoach } from '../../lib/adaptiveCoachEntry';
import { href } from '../../router';

const axes = [
  {key:'aerobic',lt:'Aerobinis pajėgumas',en:'Aerobic fitness',metric:'easyPace',caption:['Lengvas tempas','Easy pace']},
  {key:'endurance',lt:'Ištvermė',en:'Endurance',metric:'longest',caption:['Ilgiausias bėgimas','Longest run']},
  {key:'speed',lt:'Greitis / slenkstis',en:'Speed / threshold',metric:'criticalSpeedPace',caption:['Greičio įvertis','Speed estimate']},
  {key:'recovery',lt:'Pasirengimas šiandien',en:'Readiness today',metric:'fatigue',caption:['Nuovargis','Fatigue']},
  {key:'loadTolerance',lt:'Krūvio tolerancija',en:'Load tolerance',metric:'usualWeekly',caption:['Įprasta savaitės apimtis','Typical weekly volume']},
] as const;
export function FiveAssessments(){
  const me=useMe(),lt=getLang()==='lt', enabled=canOpenRunnCoach(me);
  const read=useApi<AthleteModelResponse>(enabled?'/api/adaptive-coach/athlete-model':null);
  const model=read.data?.model;
  const value=(n:number,u:string)=>u==='m'||u==='metres'?formatDistance(n,me.units):u==='sPerKm'?formatPace(n,me.units):u==='seconds'?formatRaceTime(n):num(n,1)+(u==='bpm'?' bpm':u==='ms'?' ms':'');
  if(!enabled)return null;
  return <section className="center-assessments"><div className="center-section"><h2>{lt?'Penki vertinimai':'Five assessments'}</h2><a href={href.progress}>{lt?'Progresas':'Progress'}</a></div>
    <ErrorNote message={read.error} onRetry={read.reload}/>{read.loading&&!read.data&&<Loading/>}
    <div className="center-five">{axes.map(a=>{
      const assessment=model?.assessments.find(x=>x.key===a.key);
      const metric=assessment?.metrics.find(x=>x.key===a.metric);
      const ready=model?.progressSignals?.readiness;
      const status=a.key==='recovery'&&ready?.status!=='insufficient'?ready?.status:undefined;
      const text=status==='pain-reported'?(lt?'Skausmas':'Pain reported'):status==='review'?(lt?'Peržiūrėti krūvį':'Review load'):status==='usual-reported'?(lt?'Įprasta savijauta':'Usual feeling'):metric?value(metric.value,metric.unit):'—';
      const series=model?.assessmentTrends?.series.find(s=>s.key===a.key);
      return <details key={a.key} className="center-axis"><summary><span>{lt?a.lt:a.en}</span><strong>{text}</strong><small>{metric?a.caption[lt?0:1]:lt?'Trūksta duomenų':'Insufficient data'}</small><span className="center-axis-open" aria-hidden>⌄</span></summary>
        {series&&model?.assessmentTrends?<AssessmentTrend series={series} through={model.assessmentTrends.throughDate} period={42} lt={lt} units={me.units}/>:<p className="text-sm text-on-surface-variant">{lt?'Tendencijai nepakanka įrašų.':'Not enough observations for a trend.'}</p>}
      </details>;
    })}</div>
  </section>;
}
