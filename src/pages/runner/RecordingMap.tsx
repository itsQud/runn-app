import { useEffect, useRef, useState } from 'react';
import { circleMarker, latLngBounds, map, polyline, tileLayer, type LatLngTuple, type Map as LeafletMap, type Polyline, type CircleMarker } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { GpsPoint } from '../../lib/activityRecorder';

export function RecordingMap({points,fit,lt}:{points:readonly GpsPoint[];fit:boolean;lt:boolean}){
  const node=useRef<HTMLDivElement>(null);
  const scene=useRef<{map:LeafletMap;line:Polyline;start:CircleMarker;last:CircleMarker}|null>(null);
  const following=useRef(true);
  const recenter=useRef<()=>void>(()=>{});
  const [tiles,setTiles]=useState(false);
  const [tilesFailed,setTilesFailed]=useState(false);
  const hasTrack=points.length>0;
  useEffect(()=>{
    if(!node.current||!hasTrack)return;
    const m=map(node.current,{zoomControl:false,attributionControl:true,minZoom:2,maxZoom:19,zoomSnap:.25,keyboard:true});
    m.attributionControl.setPrefix(false);
    const line=polyline([],{color:'#d6f17d',weight:5,opacity:.98,interactive:false}).addTo(m);
    const marker=(color:string,radius:number)=>circleMarker([0,0],{color:'#15271d',weight:2,fillColor:color,fillOpacity:1,radius,interactive:false}).addTo(m);
    scene.current={map:m,line,start:marker('#e8f4e3',5),last:marker('#d6f17d',7)};
    const unFollow=()=>{following.current=false};
    m.on('dragstart',unFollow);
    const resize=new ResizeObserver(()=>m.invalidateSize({pan:false}));
    resize.observe(node.current);
    return ()=>{resize.disconnect();m.remove();scene.current=null;following.current=true};
  },[hasTrack]);
  useEffect(()=>{
    const m=scene.current?.map;
    if(!m||!tiles)return;
    const layer=tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxNativeZoom:19, keepBuffer:1, updateWhenIdle:true,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    layer.on('tileerror',()=>setTilesFailed(true));
    layer.on('tileload',()=>setTilesFailed(false));
    return ()=>{layer.remove()};
  },[tiles,hasTrack]);
  useEffect(()=>{
    const s=scene.current, first=points[0];
    if(!s||!first)return;
    const groups:LatLngTuple[][]=[];
    let previousLon=first.lon;
    for(const p of points){
      const adjusted=previousLon+(((p.lon-previousLon+180)%360+360)%360-180);
      previousLon=adjusted;
      if(p.breakBefore||!groups.length) groups.push([]);
      groups.at(-1)!.push([Math.max(-85,Math.min(85,p.lat)),adjusted]);
    }
    const start=groups[0][0],last=groups.at(-1)!.at(-1)!;
    s.line.setLatLngs(groups);s.start.setLatLng(start);s.last.setLatLng(last);
    recenter.current=()=>{
      following.current=true;
      if(fit&&points.length>1)s.map.fitBounds(latLngBounds(groups.flat()),{padding:[25,30],maxZoom:17,animate:false});
      else s.map.setView(last,Math.max(16,s.map.getZoom()||0),{animate:false});
    };
    if(following.current||!Number.isFinite(s.map.getZoom()))recenter.current();
  },[points,fit,hasTrack]);
  return <section className="runn-rec-map" aria-label={lt?'Veiklos trasa':'Activity route'}>
    <div className="runn-rec-canvas" ref={node} role={hasTrack?'region':undefined} aria-label={hasTrack?(lt?'GPS žemėlapis':'GPS map'):undefined}/>
    {!hasTrack&&<div className="runn-rec-map-empty">
      <svg viewBox="0 0 52 42" width="52" height="42" aria-hidden="true"><path d="M5 33C18 33 12 9 25 9s6 25 22 17" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="3 5" strokeLinecap="round"/><circle cx="47" cy="26" r="4" fill="currentColor"/></svg>
      <span>{lt?'Trasa atsiras gavus GPS signalą':'Route appears once GPS is ready'}</span>
    </div>}
    {hasTrack&&<div className="runn-rec-map-tools">
      <button type="button" onClick={()=>recenter.current()}>{lt?'Centruoti':'Recenter'}</button>
      <button type="button" aria-pressed={tiles} onClick={()=>{setTilesFailed(false);setTiles(x=>!x)}}>{lt?'Žemėlapio fonas':'Map tiles'}</button>
    </div>}
    {hasTrack&&<p className="runn-rec-map-note">{tilesFailed?(lt?'Fonas nepasiekiamas. Trasa tebeįrašoma atidarytame lange.':'Tiles unavailable. The route still works in the open window.'):
      tiles?(lt?'Fonas: OpenStreetMap':'Basemap: OpenStreetMap'):(lt?'Įjungus foną, „OpenStreetMap“ gauna peržiūrimą vietovę.':'Enabling tiles shares the viewed area with OpenStreetMap.')}</p>}
  </section>;
}
