import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, api } from '../../lib/api';
import { newNativeRecordingId,nativeCall,nativeReadyEvent,nativeUploadEvent,withNativeRecordingLock,type NativeStatus,type NativeRecording,type NativeSummary } from '../../lib/nativeRecording';
import { isGpsPoint,summarizeTrack,type GpsPoint,type Sport } from '../../lib/activityRecorder';
import { Icon } from '../../components/ui';
import { RecordingMap } from './RecordingMap';

const clock=(ms:number)=>{
  const s=Math.floor(Math.max(0,ms)/1000), pad=(x:number)=>String(x).padStart(2,'0');
  return (s>=3600?Math.floor(s/3600)+':':'')+pad(Math.floor(s/60)%60)+':'+pad(s%60);
};
const amount=(n:number|undefined)=>typeof n==='number'&&Number.isFinite(n)&&n>=0?n:undefined;
const words={
  lt:{title:'RUNN GPS',run:'Bėgimas',walk:'Ėjimas',start:'Pradėti',pause:'Pristabdyti',resume:'Tęsti',finish:'Baigti',idle:'Pasiruošęs',wait:'Ieškoma GPS',good:'GPS signalas',weak:'Silpnas GPS',paused:'Pristabdyta',saved:'Veiklos suvestinė',elapsed:'Bendras laikas',active:'Aktyvus laikas',moving:'Judėjimo laikas',distance:'Atstumas',pace:'Vid. tempas',current:'Tempas dabar',elevation:'Pakilimas',splits:'Atkarpų tempas',history:'Mano GPS įrašai',offline:'Laukia sinchronizavimo',synced:'Paskyroje',error:'Nepavyko. Patikrink vietos leidimą ir bandyk dar kartą.',readError:'Nepavyko atverti įrašo.',back:'Naujas įrašas',remove:'Ištrinti',confirm:'Ištrinti šį GPS įrašą?',auto:'Automatiškai pristabdyti sustojus'},
  en:{title:'RUNN GPS',run:'Run',walk:'Walk',start:'Start',pause:'Pause',resume:'Resume',finish:'Finish',idle:'Ready',wait:'Finding GPS',good:'GPS signal',weak:'Weak GPS',paused:'Paused',saved:'Activity summary',elapsed:'Elapsed time',active:'Active time',moving:'Moving time',distance:'Distance',pace:'Avg pace',current:'Current pace',elevation:'Climb',splits:'Split pace',history:'My GPS recordings',offline:'Waiting to sync',synced:'In your account',error:'Could not continue. Check location permission and try again.',readError:'Could not open the recording.',back:'New recording',remove:'Delete',confirm:'Delete this GPS recording?',auto:'Auto-pause when stopped'},
};
export function NativeRecordActivity({ownerId,lt,visible}:{ownerId:string;lt:boolean;visible:boolean}){
  const l=words[lt?'lt':'en'], locale=lt?'lt-LT':'en-GB';
  const [sport,setSport]=useState<Sport>('run');
  const [autoPause,setAutoPause]=useState(false);
  const [status,setStatus]=useState<NativeStatus>({state:'idle'});
  const [trail,setTrail]=useState<GpsPoint[]>([]), [detail,setDetail]=useState<NativeRecording>();
  const [pending,setPending]=useState<NativeSummary[]>([]), [remote,setRemote]=useState<NativeSummary[]>([]);
  const [busy,setBusy]=useState(false), [error,setError]=useState('');
  const ignored=useRef<string|undefined>(undefined), current=useRef(''), requested=useRef(false), waitNative=useRef(false), mounted=useRef(true);
  const previousRead=useRef(0);
  const refreshList=async()=>{
    const [a,b]=await Promise.allSettled([nativeCall<{recordings:NativeSummary[]}>('pending',{ownerId}),api<{recordings:NativeSummary[]}>('/api/recordings')]);
    if(!mounted.current)return;
    if(a.status==='fulfilled')setPending(a.value.recordings);
    if(b.status==='fulfilled')setRemote(b.value.recordings);
  };
  const read=async(id:string)=>{
    try{return (await nativeCall<{recording:NativeRecording}>('read',{ownerId,id})).recording;}
    catch{return (await api<{recording:NativeRecording}>('/api/recordings/'+encodeURIComponent(id))).recording;}
  };
  const refresh=async()=>{
    if(requested.current||!visible||document.visibilityState!=='visible')return;
    requested.current=true;
    try{
      const s=await nativeCall<NativeStatus>('status',{ownerId}); if(!mounted.current)return;
      setStatus(s); if(s.id!==current.current){current.current=s.id??'';setTrail([]);previousRead.current=0;}
      if(s.lastPoint&&isGpsPoint(s.lastPoint)){
        const p=s.lastPoint; setTrail(xs=>xs.at(-1)&&xs.at(-1)!.t>=p.t?xs:[...xs,p]);
      }
      if(s.id&&(s.state==='recording'||s.state==='paused')&&Date.now()-previousRead.current>=20000){
        previousRead.current=Date.now();
        try{const rr=(await nativeCall<{recording:NativeRecording}>('read',{ownerId,id:s.id})).recording;
          if(mounted.current&&current.current===rr.id)setTrail(rr.points.filter(isGpsPoint));}catch{/* Last accepted fix is still useful. */}
      }
      if(s.id&&s.state==='finished'&&ignored.current!==s.id){
        ignored.current=s.id;
        try{const row=await read(s.id); if(mounted.current)setDetail(row);}catch{if(mounted.current)setError(words[lt?'lt':'en'].readError);}
        window.dispatchEvent(new Event(nativeReadyEvent));void refreshList();
      }
    }catch{if(mounted.current)setError(words[lt?'lt':'en'].error);}
    finally{requested.current=false;}
  };
  const actions=useRef({refresh,refreshList});actions.current={refresh,refreshList};
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    if(!visible)return;
    const poll=()=>{void actions.current.refresh();};
    const list=()=>{void actions.current.refreshList();};
    const resume=()=>{if(document.visibilityState==='visible'){previousRead.current=0;poll();list();}};
    poll();list();const tick=window.setInterval(poll,1000);
    document.addEventListener('visibilitychange',resume);window.addEventListener(nativeUploadEvent,list);window.addEventListener('online',list);
    return()=>{clearInterval(tick);document.removeEventListener('visibilitychange',resume);window.removeEventListener(nativeUploadEvent,list);window.removeEventListener('online',list);};
  },[visible]);
  const cmd=async(method:string,args:object={})=>{
    if(waitNative.current)return;waitNative.current=true;setBusy(true);setError('');
    try{await nativeCall(method,{ownerId,...args});await refresh();if(method==='finish'){void refreshList();window.dispatchEvent(new Event(nativeReadyEvent));}}
    catch{if(mounted.current)setError(l.error);}
    finally{waitNative.current=false;if(mounted.current)setBusy(false);}
  };
  const select=async(id:string)=>{
    if(waitNative.current)return;waitNative.current=true;setBusy(true);setError('');
    try{const row=await read(id);if(mounted.current)setDetail(row);}
    catch{if(mounted.current)setError(l.readError);}
    finally{waitNative.current=false;if(mounted.current)setBusy(false);}
  };
  const remove=async()=>{
    if(!detail||waitNative.current||!window.confirm(l.confirm))return;
    const id=detail.id;waitNative.current=true;setBusy(true);
    try{
      await withNativeRecordingLock(ownerId,async()=>{
        const android=(window as Window & {Capacitor?:{getPlatform?:()=>string}}).Capacitor?.getPlatform?.()==='android';
        // On Android the native worker owns the queue. First block/remove the local
        // upload under that worker's state guard, so a later POST can't revive a DELETE.
        if(android)await nativeCall('discard',{ownerId,id});
        // On iOS with this WebView lock, confirm remote removal before clearing its draft.
        if(remote.some(r=>r.id===id)||navigator.onLine!==false){
          try{await api('/api/recordings/'+encodeURIComponent(id),{method:'DELETE',headers:{'X-Runn-Recording-Owner':ownerId}});}
          catch(e){if(!(e instanceof ApiError&&e.status===404))throw e;}
        }
        if(!android){try{await nativeCall('discard',{ownerId,id});}
        catch(e){if(!remote.some(r=>r.id===id))throw e;}}
      });
      setDetail(undefined);void refreshList();
    }catch{setError(l.readError);}
    finally{waitNative.current=false;setBusy(false);}
  };
  const active=status.state==='recording', paused=status.state==='paused', session=active||paused;
  const view=useMemo(()=>detail?detail.points.filter(isGpsPoint):trail,[detail,trail]);
  const activeMs=detail?.activeMs??status.activeMs??0;
  const stats=useMemo(()=>summarizeTrack(view,activeMs),[view,activeMs]);
  const distance=detail?stats.distanceM:amount(status.distanceM)??stats.distanceM;
  const fmt=(n:number,dec=2)=>new Intl.NumberFormat(locale,{maximumFractionDigits:dec,minimumFractionDigits:dec}).format(n);
  const seen=status.lastPoint, quality=seen&&Date.now()-seen.t<15000&&seen.accuracy<=30;
  const splitLimit=Math.max(0,...stats.splits.map(x=>1/x.paceSecondsPerKm));
  const history=Array.from(new Map([...pending,...remote].sort((a,b)=>b.startedAt-a.startedAt).map(x=>[x.id,x])).values());
  const currentPace=amount(status.currentPaceSecondsPerKm);
  const liveMetrics=[[l.elapsed,amount(status.elapsedMs)],[l.moving,amount(status.movingMs)],[l.current,currentPace!==undefined?currentPace*1000:undefined]] as const;
  const latest=(status.id===detail?.id&&status.synced)||remote.some(x=>x.id===detail?.id)?l.synced:l.offline;
  return <section className="runn-rec">
    <header className="runn-rec-head"><div className="runn-rec-eyebrow"><span aria-hidden="true"/>{l.title}</div><h1>{detail?l.saved:l[session?(status.sport??sport):sport]}</h1></header>
    <div className="runn-rec-body"><section className="runn-rec-console">
      {!session&&!detail&&<div className="runn-rec-sports" role="group" aria-label={lt?'Veikla':'Activity'}>{(['run','walk'] as const).map(s=><button type="button" key={s} onClick={()=>setSport(s)} aria-pressed={sport===s}><Icon name={s==='run'?'directions_run':'directions_walk'}/>{l[s]}</button>)}</div>}
      <p className="runn-rec-status" role="status" data-active={active&&!!quality}><span aria-hidden="true"/>{detail?latest:paused?l.paused:active?seen?quality?l.good:l.weak:l.wait:l.idle}{session&&seen&&Number.isFinite(seen.accuracy)?' · ±'+Math.round(seen.accuracy)+' m':''}</p>
      <RecordingMap points={view} fit={!!detail} lt={lt}/>
      <dl className="runn-rec-stats">
        <div><dt>{l.distance}</dt><dd>{view.length||distance>0?fmt(distance/1000):'–'} <small>km</small></dd></div>
        <div><dt>{l.active}</dt><dd>{clock(activeMs)}</dd></div>
        <div><dt>{l.pace}</dt><dd>{stats.paceSecondsPerKm===null?'–':clock(stats.paceSecondsPerKm*1000)} <small>/km</small></dd></div>
        {!detail&&session&&liveMetrics.map(([label,ms])=>ms!==undefined&&<div key={label}><dt>{label}</dt><dd>{clock(ms)} {label===l.current&&<small>/km</small>}</dd></div>)}
        {!detail&&session&&amount(status.elevationGainM)!==undefined&&<div><dt>{l.elevation}</dt><dd>{fmt(status.elevationGainM!,0)} <small>m</small></dd></div>}
      </dl>
      {error&&<p className="runn-rec-alert" role="alert">{error}</p>}
      {!detail&&!session&&<><label className="runn-rec-hint"><input type="checkbox" checked={autoPause} onChange={e=>setAutoPause(e.currentTarget.checked)}/> {l.auto}</label>
        <button className="runn-rec-start" type="button" disabled={busy} onClick={()=>void cmd('start',{sport,id:newNativeRecordingId(),autoPause})}><Icon name="fiber_manual_record"/>{l.start}</button></>}
      {!detail&&session&&<div className="runn-rec-actions"><button className="runn-rec-start" type="button" disabled={busy} onClick={()=>void cmd(paused?'resume':'pause')}>{paused?l.resume:l.pause}</button><button className="runn-rec-secondary" type="button" disabled={busy} onClick={()=>void cmd('finish')}>{l.finish}</button></div>}
      {detail&&<div className="runn-rec-actions"><button className="runn-rec-start" type="button" disabled={busy} onClick={()=>setDetail(undefined)}>{l.back}</button><button className="runn-rec-secondary" type="button" disabled={busy} onClick={()=>void remove()}>{l.remove}</button></div>}
    </section>
    {detail&&stats.splits.length>0&&<section className="runn-rec-splits"><h2>{l.splits}</h2><ol>{stats.splits.map((s,i)=><li key={i}><span>{fmt(s.distanceM/1000)} km</span><meter min={0} max={splitLimit} value={1/s.paceSecondsPerKm} aria-label={l.splits+' '+(i+1)}/><b>{clock(s.paceSecondsPerKm*1000)} /km</b></li>)}</ol></section>}
    </div>
    {!session&&!detail&&history.length>0&&<section className="runn-rec-history"><h2>{l.history}</h2><ul>{history.map(row=><li key={row.id}><button type="button" disabled={busy} onClick={()=>void select(row.id)}><Icon name={row.sport==='run'?'directions_run':'directions_walk'}/><strong>{l[row.sport]}</strong><time>{new Intl.DateTimeFormat(locale,{dateStyle:'medium'}).format(row.startedAt)}</time><span>{clock(row.activeMs)}</span><Icon name="chevron_right"/></button></li>)}</ul></section>}
  </section>;
}
