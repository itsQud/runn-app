import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../../components/ui';
import { useMe } from '../../auth/AuthContext';
import { api } from '../../lib/api';
import { acceptPosition, isGpsPoint, summarizeTrack, type GpsPoint, type Sport, type TrackSummary } from '../../lib/activityRecorder';
import { NativeRecordActivity } from './NativeRecordActivity';
import { isNativeRecordingPlatform } from '../../lib/nativeRecording';
import { RecordingMap } from './RecordingMap';
import './ritmas-record.css';

type Recording={id:string;sport:Sport;startedAt:number;activeMs:number;points:GpsPoint[]};
type Saved=Omit<Recording,'points'>&{pointCount:number};
type Mode='idle'|'fixing'|'active'|'paused'|'review'|'saved';
type Draft={recording:Recording;mode:'paused'|'review'};
const MAX_POINTS=8_000, MAX_MS=86_400_000;
const empty=():Recording=>({id:'',sport:'run',startedAt:0,activeMs:0,points:[]});
const options={enableHighAccuracy:true,maximumAge:0,timeout:15_000};
const clock=(s:number)=>{
  const n=Math.max(0,Math.floor(s)),pad=(v:number)=>String(v).padStart(2,'0');
  return n>=3600?String(Math.floor(n/3600))+':'+pad(Math.floor(n/60)%60)+':'+pad(n%60):pad(Math.floor(n/60))+':'+pad(n%60);
};
const copy={
  lt:{title:'Įrašyk judesį',run:'Bėgimas',walk:'Ėjimas',start:'Pradėti įrašymą',pause:'Pristabdyti',resume:'Tęsti',finish:'Baigti',cancel:'Atšaukti',discard:'Atmesti juodraštį',save:'Išsaugoti',back:'Naujas įrašas',history:'Mano GPS įrašai',active:'Aktyvus laikas',distance:'Atstumas',pace:'Vid. tempas',splits:'Atkarpų tempas',waiting:'Ieškoma GPS signalo',recording:'Įrašoma',paused:'Pristabdyta',saved:'Išsaugota privačiai',summary:'Veiklos suvestinė',ready:'GPS dar neįjungtas',weak:'Silpnas arba nutrūkęs GPS signalas',gap:'Trasoje yra GPS spragų',foreground:'Naršyklėje įrašoma tik laikant šį ekraną atidarytą ir telefoną atrakintą.',blocked:'Vietos leidimas nesuteiktas. Suteik jį naršyklėje ir bandyk dar kartą.',timeout:'GPS signalo nepakanka. Pabandyk lauke, atviroje vietoje.',noGps:'Ši naršyklė negali įrašyti vietos.',hidden:'Ekranas buvo paslėptas. Įrašymas pristabdytas.',recovered:'Atkurtas juodraštis. Įrašymas pristabdytas.',limit:'Pasiekta įrašo riba. Peržiūrėk ir išsaugok veiklą.',empty:'Patikimos trasos dar nėra. Tęsk įrašymą arba atmesk juodraštį.',saveErr:'Nepavyko išsaugoti. Juodraštis liko šiame skirtuke.',readErr:'Nepavyko atverti įrašo.',remove:'Ištrinti įrašą',confirm:'Ištrinti šį GPS įrašą? Šio veiksmo atšaukti negalima.',none:'Išsaugotų įrašų dar nėra.',loading:'Kraunama…',private:'Trasa išsaugoma tik tavo RUNN paskyroje.',noDraft:'Šiame skirtuke negalima išsaugoti juodraščio.',discardConfirm:'Atmesti neišsaugotą veiklą?'},
  en:{title:'Record your move',run:'Run',walk:'Walk',start:'Start recording',pause:'Pause',resume:'Resume',finish:'Finish',cancel:'Cancel',discard:'Discard draft',save:'Save',back:'New recording',history:'My GPS recordings',active:'Active time',distance:'Distance',pace:'Avg pace',splits:'Split pace',waiting:'Finding a GPS signal',recording:'Recording',paused:'Paused',saved:'Saved privately',summary:'Activity summary',ready:'GPS not started',weak:'Weak or interrupted GPS signal',gap:'The route has GPS gaps',foreground:'Browser recording works only while this screen is visible and your phone is unlocked.',blocked:'Location access was denied. Allow it in the browser and try again.',timeout:'GPS signal is too weak. Try outdoors in an open area.',noGps:'This browser cannot record your location.',hidden:'The screen was hidden. Recording paused.',recovered:'Draft restored. Recording paused.',limit:'Recording limit reached. Review and save the activity.',empty:'No reliable track yet. Resume or discard the draft.',saveErr:'Could not save. The draft is still in this tab.',readErr:'Could not open the recording.',remove:'Delete recording',confirm:'Delete this GPS recording? This cannot be undone.',none:'No saved GPS recordings yet.',loading:'Loading…',private:'The route is only saved to your RUNN account.',noDraft:'Draft backup is unavailable in this tab.',discardConfirm:'Discard this unsaved activity?'}
};

function readDraft(key:string):Draft|null{
  try {
    const raw=sessionStorage.getItem(key);if(!raw)return null;
    const d=JSON.parse(raw) as Draft;
    const r=d.recording;
    if((d.mode!=='paused'&&d.mode!=='review')||!r||typeof r.id!=='string'||!r.id||
      (r.sport!=='run'&&r.sport!=='walk')||!Number.isFinite(r.startedAt)||!Number.isFinite(r.activeMs)||
      r.activeMs<0||r.activeMs>MAX_MS||!Array.isArray(r.points)||r.points.length>MAX_POINTS||!r.points.every(isGpsPoint))return null;
    return d;
  }catch{return null;}
}

export default function RecordActivity({visible=true}:{visible?:boolean}={}){
  const me=useMe();
  if(isNativeRecordingPlatform())return <NativeRecordActivity key={me.id} ownerId={me.id} lt={me.language==='lt'} visible={visible} />;
  return <Recorder key={me.id} owner={me.id} lt={me.language==='lt'} visible={visible} />;
}

function Recorder({owner,lt,visible}:{owner:string;lt:boolean;visible:boolean}){
  const l=copy[lt?'lt':'en'];
  const key='runn:gps-draft:'+owner;
  const [restored]=useState(()=>readDraft(key));
  const [rec,setRec]=useState(()=>restored?.recording??empty());
  const recRef=useRef(rec);
  const [mode,setMode]=useState<Mode>(restored?.mode??'idle');
  const modeRef=useRef<Mode>(mode);
  const [notice,setNotice]=useState(restored?.mode==='paused'?l.recovered:'');
  const [backup,setBackup]=useState(true);
  const [accuracy,setAccuracy]=useState<number|null>(null);
  const [poor,setPoor]=useState(false);
  const [saved,setSaved]=useState<Saved[]|null>(null);
  const [listError,setListError]=useState(false);
  const [nextPage,setNextPage]=useState<string>();
  const [busy,setBusy]=useState(false);
  const [deleting,setDeleting]=useState(false);
  const [,setTick]=useState(0);
  const [deleteConfirm,setDeleteConfirm]=useState(false);
  const watch=useRef<number|undefined>(undefined);
  const wake=useRef<WakeLockSentinel|undefined>(undefined);
  const epoch=useRef(0);
  const began=useRef(0);
  const crossed=useRef(false);
  const lastGood=useRef(0);
  const started=useRef(0);
  const activeStage=(m:Mode)=>m==='active'||m==='fixing';
  const setStage=(m:Mode)=>{modeRef.current=m;setMode(m)};
  const put=(r:Recording)=>{recRef.current=r;setRec(r)};
  const elapsed=()=>Math.min(MAX_MS,recRef.current.activeMs+(began.current?Math.max(0,Date.now()-began.current):0));
  const checkpoint=(r:Recording,m:Draft['mode'])=>{
    if(!r.id)return;
    try{sessionStorage.setItem(key,JSON.stringify({recording:r,mode:m}));}catch{setBackup(false);}
  };
  const clean=()=>{try{sessionStorage.removeItem(key)}catch{/* No stored draft */}};
  const stop=()=>{
    epoch.current++;
    if(watch.current!==undefined){navigator.geolocation?.clearWatch(watch.current);watch.current=undefined}
    if(wake.current){void wake.current.release().catch(()=>{});wake.current=undefined}
  };
  const park=(to:'paused'|'review',message='')=>{
    stop();
    const r={...recRef.current,activeMs:elapsed()};
    began.current=0;
    put(r);setStage(to);setNotice(message);checkpoint(r,to);
  };
  const leaveRef=useRef(park);leaveRef.current=park;
  const hiddenLabel=useRef(l.hidden);hiddenLabel.current=l.hidden;
  const resume=()=>{
    if(!visible||document.visibilityState!=='visible')return;
    if(!navigator.geolocation||!window.isSecureContext){setNotice(l.noGps);return;}
    const r=recRef.current;
    const existing=Boolean(r.id);
    stop();setNotice('');setAccuracy(null);setPoor(false);setStage('fixing');
    crossed.current=existing;started.current=Date.now();
    const token=epoch.current;
    if(navigator.wakeLock)void navigator.wakeLock.request('screen').then(w=>{
      if(token!==epoch.current||!activeStage(modeRef.current))return w.release();
      wake.current=w;
    }).catch(()=>{});
    watch.current=navigator.geolocation.watchPosition(pos=>{
      if(token!==epoch.current||!activeStage(modeRef.current)||document.visibilityState!=='visible')return;
      const t=Math.round(pos.timestamp);
      if(!Number.isFinite(t)||t<started.current-2000||t<Date.now()-15_000||t>Date.now()+5_000)return;
      const {latitude:lat,longitude:lon,accuracy}=pos.coords;
      if(!Number.isFinite(accuracy)||accuracy<=0)return;
      setAccuracy(Math.round(accuracy));
      if(accuracy<=30){lastGood.current=Date.now();setPoor(false);}
      const prev=recRef.current;
      const p=acceptPosition(prev.points,{lat,lon,t,accuracy,...(crossed.current?{breakBefore:true}:{})},prev.sport);
      if(!p){if(accuracy>30)setPoor(true);return;}
      crossed.current=false;lastGood.current=Date.now();setPoor(false);
      if(!began.current){
        began.current=Date.now();setStage('active');
      }
      const compact={...p,lat:Number(p.lat.toFixed(7)),lon:Number(p.lon.toFixed(7)),accuracy:Math.round(p.accuracy*100)/100||.01};
      const next={...prev,id:prev.id||crypto.randomUUID(),startedAt:prev.startedAt||t,points:[...prev.points,compact]};
      put(next);checkpoint({...next,activeMs:elapsed()},'paused');
      if(next.points.length>=MAX_POINTS||Date.now()-next.startedAt>=MAX_MS-60_000)park('review',l.limit);
    },err=>{
      if(token!==epoch.current||!activeStage(modeRef.current))return;
      if(err.code===1){if(recRef.current.id)park('paused',l.blocked);else{stop();setStage('idle');setNotice(l.blocked)}}
      else setPoor(true);
    },options);
  };
  useEffect(()=>{
    if(!visible&&activeStage(modeRef.current))leaveRef.current('paused',l.hidden);
  },[visible,l.hidden]);
  useEffect(()=>{
    const onHide=()=>{if(document.visibilityState!=='visible'&&activeStage(modeRef.current))leaveRef.current('paused',hiddenLabel.current);};
    const onPageHide=()=>{if(activeStage(modeRef.current))leaveRef.current('paused',hiddenLabel.current);};
    document.addEventListener('visibilitychange',onHide);window.addEventListener('pagehide',onPageHide);
    return ()=>{
      document.removeEventListener('visibilitychange',onHide);window.removeEventListener('pagehide',onPageHide);
      stop();
    };
  },[]);
  useEffect(()=>{
    if(!activeStage(mode))return;
    const timer=window.setInterval(()=>{
      setTick(n=>n+1);
      const now=Date.now();
      if(modeRef.current==='active'&&elapsed()>=MAX_MS){park('review',l.limit);return;}
      if(modeRef.current==='fixing'&&now-started.current>=35_000){
        if(recRef.current.id)park('paused',l.timeout);else{stop();setStage('idle');setNotice(l.timeout);}
        return;
      }
      if(modeRef.current==='active'&&now-lastGood.current>20_000)setPoor(true);
      if(modeRef.current==='active'&&Math.floor(elapsed()/1000)%5===0)checkpoint({...recRef.current,activeMs:elapsed()},'paused');
    },1000);
    return ()=>window.clearInterval(timer);
  },[mode]);
  const list=async(signal?:AbortSignal,before?:string)=>{
    setListError(false);
    try{const x=await api<{recordings:Saved[];next?:string}>('/api/recordings'+(before?'?before='+encodeURIComponent(before):''),{signal});
      setSaved(previous=>before?[...new Map([...(previous??[]),...x.recordings].map(row=>[row.id,row])).values()]:x.recordings);setNextPage(x.next);}
    catch{if(!signal?.aborted)setListError(true);}
  };
  useEffect(()=>{
    if(!visible)return;
    const query=new AbortController();void list(query.signal);
    return ()=>query.abort();
  },[visible,owner]);
  const totalActive = mode==='active'?elapsed():rec.activeMs;
  const summary=useMemo(()=>summarizeTrack(rec.points,totalActive),[rec.points,totalActive]);
  const fresh=(confirm:boolean)=>{
    if(confirm&&recRef.current.id&&!window.confirm(l.discardConfirm))return;
    stop();began.current=0;clean();put(empty());setStage('idle');setNotice('');setPoor(false);setAccuracy(null);setDeleteConfirm(false);
  };
  const persist=async()=>{
    if(busy||!rec.id||summary.distanceM<=0||rec.activeMs<1000)return;
    setBusy(true);setNotice('');
    try{
      await api('/api/recordings',{method:'POST',json:rec});
      clean();setStage('saved');void list();
    }catch{setNotice(l.saveErr)}
    finally{setBusy(false)}
  };
  const show=async(id:string)=>{
    if(busy||!['idle','saved'].includes(mode))return;
    setBusy(true);setNotice('');setDeleteConfirm(false);
    try{const x=await api<{recording:Recording}>('/api/recordings/'+encodeURIComponent(id));put(x.recording);setStage('saved');}
    catch{setNotice(l.readErr)}
    finally{setBusy(false)}
  };
  const remove=async()=>{
    setDeleting(true);setNotice('');
    try{await api('/api/recordings/'+encodeURIComponent(rec.id),{method:'DELETE'});fresh(false);void list();}
    catch{setNotice(l.readErr)}
    finally{setDeleting(false)}
  };
  const review=mode==='review'||mode==='saved';
  const status=mode==='fixing'?l.waiting:mode==='active'?poor?l.weak:l.recording:mode==='paused'?l.paused:mode==='saved'?l.saved:l.ready;
  return <section className="runn-rec">
    <header className="runn-rec-head"><div className="runn-rec-eyebrow"><span aria-hidden="true"/> RUNN GPS</div>
      <h1>{review?l.summary:l.title}</h1>
      {review&&<p>{l[rec.sport]} · {new Intl.DateTimeFormat(lt?'lt-LT':'en-GB',{dateStyle:'medium',timeStyle:'short'}).format(rec.startedAt)}</p>}
    </header>
    <div className="runn-rec-body">
      <section className="runn-rec-console">
        {mode==='idle'&&<div className="runn-rec-sports" role="group" aria-label={lt?'Veiklos tipas':'Activity type'}>
          {(['run','walk'] as const).map(s=><button type="button" key={s} aria-pressed={rec.sport===s} onClick={()=>put({...rec,sport:s})}>
            <Icon name={s==='run'?'directions_run':'directions_walk'}/>{l[s]}</button>)}
        </div>}
        {mode!=='review'&&<p className="runn-rec-status" role="status" data-active={mode==='active'&&!poor}><span aria-hidden="true"/>{status}
          {accuracy!==null&&mode==='active'?' · ±'+accuracy+' m':''}</p>}
        <RecordingMap points={rec.points} fit={review} lt={lt}/>
        <RecStats s={summary} known={rec.points.length>0} l={l} lt={lt}/>
        {review&&rec.points.some((p,i)=>i>0&&p.breakBefore)&&<p className="runn-rec-hint">{l.gap}</p>}
        {notice&&<p className="runn-rec-alert" role="status">{notice}</p>}
        {!backup&&!review&&<p className="runn-rec-alert" role="status">{l.noDraft}</p>}
        {mode==='idle'&&<><p className="runn-rec-hint">{l.foreground}</p><button className="runn-rec-start" type="button" onClick={resume}><Icon name="fiber_manual_record"/>{l.start}</button></>}
        {mode==='fixing'&&<button className="runn-rec-secondary" type="button" onClick={()=>recRef.current.id?park('paused'):fresh(false)}>{l.cancel}</button>}
        {mode==='active'&&<button className="runn-rec-start" type="button" onClick={()=>park('paused')}><Icon name="pause"/>{l.pause}</button>}
        {mode==='paused'&&<div className="runn-rec-actions">
          <button type="button" className="runn-rec-start" onClick={resume}><Icon name="play_arrow"/>{l.resume}</button>
          <button type="button" className="runn-rec-secondary" onClick={()=>rec.id?park('review'):fresh(false)}>{rec.id?l.finish:l.back}</button>
        </div>}
        {mode==='review'&&<>
          <p className="runn-rec-hint">{summary.distanceM>0?l.private:l.empty}</p>
          <div className="runn-rec-actions"><button className="runn-rec-start" type="button" disabled={busy||summary.distanceM<=0||rec.activeMs<1000} onClick={()=>void persist()}>{l.save}</button>
            <button type="button" className="runn-rec-secondary" disabled={busy} onClick={()=>park('paused')}>{l.resume}</button></div>
          <button type="button" className="runn-rec-text" disabled={busy} onClick={()=>fresh(true)}>{l.discard}</button>
        </>}
        {mode==='saved'&&<>
          <div className="runn-rec-actions"><button type="button" className="runn-rec-start" disabled={busy||deleting} onClick={()=>fresh(false)}>{l.back}</button>
            <button type="button" className="runn-rec-secondary" disabled={busy||deleting} onClick={()=>setDeleteConfirm(v=>!v)}>{deleteConfirm?l.cancel:l.remove}</button></div>
          {deleteConfirm&&<div className="runn-rec-alert"><p>{l.confirm}</p><button type="button" className="runn-rec-text" disabled={deleting} onClick={()=>void remove()}>{l.remove}</button></div>}
        </>}
      </section>
      {review&&summary.splits.length>0&&<section className="runn-rec-splits">
        <h2>{l.splits}</h2><ol>{summary.splits.map((s,i)=><li key={i}>
          <span>{km(s.distanceM,lt)} km</span><meter min={0} max={Math.max(...summary.splits.map(x=>1/x.paceSecondsPerKm))}
            value={1/s.paceSecondsPerKm} aria-label={(lt?'Atkarpa ':'Split ')+(i+1)}/><b>{clock(s.paceSecondsPerKm)} /km</b>
        </li>)}</ol>
      </section>}
    </div>
    {(mode==='idle'||mode==='saved')&&<section className="runn-rec-history"><h2>{l.history}</h2>
      {listError?<p role="status">{l.readErr} <button type="button" className="runn-rec-text" onClick={()=>void list()}>{lt?'Bandyti dar kartą':'Retry'}</button></p>:
        !saved?<p>{l.loading}</p>:saved.length===0?<p>{l.none}</p>:<ul>{saved.map(r=><li key={r.id}>
          <button type="button" onClick={()=>void show(r.id)} disabled={busy||deleting}><Icon name={r.sport==='run'?'directions_run':'directions_walk'}/>
          <strong>{l[r.sport]}</strong><time dateTime={new Date(r.startedAt).toISOString()}>{new Intl.DateTimeFormat(lt?'lt-LT':'en-GB',{dateStyle:'medium'}).format(r.startedAt)}</time><span>{clock(r.activeMs/1000)}</span><Icon name="chevron_right"/></button>
        </li>)}</ul>}
      {nextPage&&!listError&&<button type="button" className="runn-rec-text" onClick={()=>void list(undefined,nextPage)}>{lt?'Senesni įrašai':'Older recordings'}</button>}
    </section>}
  </section>;
}
const km=(m:number,lt:boolean)=>new Intl.NumberFormat(lt?'lt-LT':'en-GB',{maximumFractionDigits:2,minimumFractionDigits:2}).format(m/1000);
function RecStats({s,known,l,lt}:{s:TrackSummary;known:boolean;l:typeof copy.lt;lt:boolean}){
  return <dl className="runn-rec-stats">
    <div><dt>{l.distance}</dt><dd>{known?km(s.distanceM,lt):'–'} <small>km</small></dd></div>
    <div><dt>{l.active}</dt><dd>{clock(s.seconds)}</dd></div>
    <div><dt>{l.pace}</dt><dd>{s.paceSecondsPerKm===null?'–':clock(s.paceSecondsPerKm)} <small>/km</small></dd></div>
  </dl>;
}
