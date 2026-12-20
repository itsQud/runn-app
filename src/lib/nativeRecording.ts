import { useEffect } from 'react';
import { api } from './api';
import { isGpsPoint, type GpsPoint, type Sport } from './activityRecorder';

type Bridge = { getPlatform?:()=>string; platform?:string; nativePromise?:(plugin:string,method:string,args:unknown)=>Promise<unknown> };
const bridge=()=> (window as Window & {Capacitor?:Bridge}).Capacitor;
const hardwarePlatform=()=>{const c=bridge();return c?.getPlatform?.()??c?.platform;};
export const isNativeRecordingPlatform=()=>{
  const p=hardwarePlatform();
  return p==='ios'||p==='android';
};
export function newNativeRecordingId() {
  if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
  const b=crypto.getRandomValues(new Uint8Array(16));
  b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128;
  const h=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');
  return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
export type NativeStatus={state:'idle'|'recording'|'paused'|'finished';id?:string;synced?:boolean;sport?:Sport;startedAt?:number;activeMs?:number;lastPoint?:GpsPoint;quality?:string;distanceM?:number;elapsedMs?:number;movingMs?:number;currentPaceSecondsPerKm?:number;elevationGainM?:number};
export type NativeRecording={id:string;sport:Sport;startedAt:number;startedOffsetMinutes?:number;activeMs:number;points:GpsPoint[]};
export type NativeSummary=Omit<NativeRecording,'points'>&{pointCount:number};
export const nativeCall=async<T>(method:string,args:object):Promise<T>=>{
  const c=bridge();
  if(!isNativeRecordingPlatform()||!c?.nativePromise)throw new Error('Native recording unavailable');
  return await c.nativePromise('RunnLocation',method,args) as T;
};
const compact=(r:NativeRecording):NativeRecording=>({
  id:r.id,sport:r.sport,startedAt:Math.round(r.startedAt),activeMs:Math.round(r.activeMs),
  ...(typeof r.startedOffsetMinutes==='number'&&Number.isInteger(r.startedOffsetMinutes)&&Math.abs(r.startedOffsetMinutes)<=840?{startedOffsetMinutes:r.startedOffsetMinutes}:{}),
  points:r.points.map(p=>({lat:Number(p.lat.toFixed(7)),lon:Number(p.lon.toFixed(7)),t:Math.round(p.t),accuracy:Math.max(.01,Number(p.accuracy.toFixed(2))),
    ...(p.altitude!==undefined&&p.altitude>=-12000&&p.altitude<=10000?{altitude:Number(p.altitude.toFixed(1))}:{}),...(p.breakBefore?{breakBefore:true}:{})})),
});
const locks=new Map<string,Promise<void>>();
/** Serialize upload and discard for the same owner inside this WebView. */
export async function withNativeRecordingLock<T>(ownerId:string,work:()=>Promise<T>):Promise<T>{
  const previous=locks.get(ownerId)??Promise.resolve();
  let resolve!:()=>void;
  const gate=new Promise<void>(r=>{resolve=r;});
  locks.set(ownerId,gate);
  await previous;
  try{return await work();}
  finally{resolve();if(locks.get(ownerId)===gate)locks.delete(ownerId);}
}

export const nativeUploadEvent='runn:native-recording-saved';
export const nativeReadyEvent='runn:native-recording-finished';
/** Durable native queue owns the recording. Only acknowledged server writes may clear pending upload. */
export function NativeRecordingSync({ownerId}:{ownerId:string}){
  useEffect(()=>{
    if(!isNativeRecordingPlatform())return;
    let disposed=false,running=false,again=false;
    const request=new AbortController();
    const available=()=>!disposed&&document.visibilityState==='visible'&&navigator.onLine!==false;
    const sync=async()=>{
      if(!available())return;
      if(running){again=true;return;}
      running=true;again=false;
      try {
        if(hardwarePlatform()==='android'){
          await nativeCall('sync',{ownerId});
          return;
        }
        const {recordings}=await nativeCall<{recordings:NativeSummary[]}>('pending',{ownerId});
        for(const row of recordings){
          if(!available())break;
          try{
            await withNativeRecordingLock(ownerId,async()=>{
              if(!available())return;
              const out=await nativeCall<{recording:NativeRecording}>('read',{ownerId,id:row.id});
              if(!available())return;
              const r=out.recording;
              if(r.id!==row.id||r.points.length<2||!r.points.every(isGpsPoint))return;
              const saved=await api<{id:string}>('/api/recordings',{method:'POST',json:compact(r),signal:request.signal,headers:{'X-Runn-Recording-Owner':ownerId}});
              if(disposed||saved.id!==r.id)return;
              await nativeCall('acknowledge',{ownerId,id:r.id});
              if(!disposed)window.dispatchEvent(new CustomEvent(nativeUploadEvent,{detail:{ownerId,id:r.id}}));
            });
          }catch{/* Leave the recording intact and retry after connectivity/session is restored. */}
        }
      }catch{/* Plugin not available or its native lock is busy. */}
      finally{running=false;if(again&&!disposed)void sync();}
    };
    const trigger=()=>{void sync();};
    document.addEventListener('visibilitychange',trigger); window.addEventListener('online',trigger);
    window.addEventListener(nativeReadyEvent,trigger);
    const interval=window.setInterval(trigger,30_000);trigger();
    return ()=>{disposed=true;request.abort();clearInterval(interval);document.removeEventListener('visibilitychange',trigger);window.removeEventListener('online',trigger);window.removeEventListener(nativeReadyEvent,trigger);};
  },[ownerId]);
  return null;
}
