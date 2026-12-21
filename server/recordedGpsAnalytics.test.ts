import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { joinRecordedRuns, recordedRunSummary } from './adaptiveCoach/recordedRunSummary.ts';
import { randomUUID } from './auth.ts';
import { get, run } from './db.ts';
import { adaptiveCoachRouter } from './routes/adaptiveCoach.ts';
import { recordingsRouter } from './routes/recordings.ts';

function fixture(startedAt:number){
  return {
    id:randomUUID(),sport:'run',startedAt,activeMs:400_000,startedOffsetMinutes:120,
    points:Array.from({length:81},(_,i)=>({lat:54.315+i*.000145,lon:25.123456,
      t:startedAt+i*5000,accuracy:4})),
  };
}

// These flows belong to the RUNN coach, which is off by default (server/adaptiveCoach/access.ts).
process.env.RUNN_ADAPTIVE_COACH = '1';

test('GPS load aggregate rejects walks, poor temporal coverage and impossible jumps',()=>{
  const data=fixture(Date.parse('2026-12-19T23:30:00Z'));
  const load=recordedRunSummary(data);
  assert(load&&load.day==='2026-12-20');
  assert(load.distanceM>1150&&load.distanceM<1400);
  assert.equal(recordedRunSummary({...data,sport:'walk'}),null);
  assert.equal(recordedRunSummary({...data,points:data.points.filter((_,i)=>i<20)}),null);
  assert.equal(recordedRunSummary({...data,points:data.points.map((p,i)=>({...p,lat:i%2?54:55}))}),null);
});

test('recorded load merges probable duplicates without changing manual records or using future receipts',()=>{
  const data=fixture(Date.parse('2026-12-19T05:30:00Z'));
  const load=recordedRunSummary(data)!;
  const first={...load,id:'exact-retry',savedAt:load.observedThrough+100};
  const duplicate={...first,id:'second-device',startedAt:first.startedAt+1000,observedThrough:first.observedThrough+1000,
    savedAt:first.savedAt+2000};
  const separate={...first,id:'separate-run',startedAt:first.startedAt+3600000,observedThrough:first.observedThrough+3600000,
    savedAt:first.savedAt+3600000};
  const asOf=(value:number)=>new Date(value).toISOString();
  assert.equal(joinRecordedRuns([], [first],asOf(first.savedAt-1)).length,0);
  assert.deepEqual(joinRecordedRuns([], [first,first,duplicate,separate],asOf(separate.savedAt)).map(x=>x.id),[
    'runn-gps:exact-retry','runn-gps:separate-run',
  ]);
  const manual={id:'manual',date:load.day,seconds:load.seconds+1,distanceM:Math.round(load.distanceM/10)*10,avgHr:136,
    happenedAt:asOf(first.observedThrough),knownAt:asOf(first.savedAt)};
  assert.deepEqual(joinRecordedRuns([manual],[first],asOf(first.savedAt)),[manual]);
});

test('GPS owner / consent / deletion through authenticated storage and coach',async()=>{
  assert.equal(process.env.RUNN_DB,':memory:');
  const flag='RUNN_ADAPTIVE_COACH_PILOT',allow='RUNN_ADAPTIVE_COACH_OWNER_IDS';
  const env = [flag,allow].map(k=>process.env[k]);
  const start=Date.now()-3*86_400_000;
  function account(){
    const id=randomUUID(),token=randomUUID();
    run(`INSERT INTO users (id,email,name,role,password_hash,plan_id,created_at)
      VALUES (?,?,?,'runner',?,'igno-planas',?)`,id,id+'@example.invalid','Isolated recorder test','test',new Date(start).toISOString());
    run('INSERT INTO sessions (token,user_id,expires_at) VALUES (?,?,?)',token,id,Date.now()+60_000);
    return {id,cookie:'runn_session='+token};
  }
  const a=account(),b=account();
  process.env[flag]='1'; process.env[allow]=a.id+','+b.id;
  const app=express();
  app.use('/recordings',recordingsRouter);
  app.use(express.json(),adaptiveCoachRouter);
  const server=app.listen(0,'127.0.0.1');
  await once(server,'listening');
  try{
    const base='http://127.0.0.1:'+(server.address() as AddressInfo).port;
    const call=(path:string,method:string,owner:{cookie:string},body?:unknown,requestOwner?:string)=>fetch(base+path,{
      method,headers:{Cookie:owner.cookie,'Content-Type':'application/json',...(requestOwner?{'x-runn-recording-owner':requestOwner}:{})},
      body:body==null?undefined:JSON.stringify(body),
    });
    const data=fixture(start);
    assert.equal((await call('/recordings','POST',a,data,b.id)).status,403);
    assert.equal((await call('/recordings','POST',a,data,a.id)).status,201);
    assert.equal((await call('/recordings','POST',a,data,a.id)).status,200);
    assert.equal((await call('/recordings','POST',a,{...data,sport:'walk',id:randomUUID()},a.id)).status,201);
    const read=async(owner=a)=>await(await call('/adaptive-coach','GET',owner)).json() as {
      profile?:unknown; recorded?:number; historySources?:{ownerGpsRuns?:number};
    };
    assert.deepEqual((await read()).profile,null);
    const profile={consent:true,importedHistoryConsent:true,age:30,experienceMonths:12,method:'pyramidal',pastInjury:false,minutesByDay:[30,0,45,0,0,0,0]};
    const opt=async(on:boolean,owner=a)=>assert.equal((await call('/adaptive-coach/profile','PUT',owner,{...profile,useGpsRecordings:on})).status,200);
    await opt(false);
    assert.equal((await read()).recorded,0);
    await opt(true,b);
    assert.equal((await read(b)).recorded,0);
    await opt(true);
    assert.equal((await read()).recorded,1);
    assert.equal((await read()).historySources?.ownerGpsRuns,1);
    const load=recordedRunSummary(data)!;
    const manual=await call('/adaptive-coach/runs','POST',a,{ownData:true,runs:[{
      date:load.day,seconds:load.seconds,distanceM:load.distanceM,avgHr:134,
    }]});
    assert.equal(manual.status,200,await manual.clone().text());
    assert.equal((await read()).recorded,1);
    assert.equal((await read()).historySources?.ownerGpsRuns,undefined);
    assert.equal((await call('/recordings/'+data.id,'DELETE',a,undefined,b.id)).status,403);
    assert.equal((await call('/recordings/'+data.id,'DELETE',a,undefined,a.id)).status,204);
    assert.equal(get<{n:number}>('SELECT count(*) AS n FROM activity_recording_load WHERE owner_id=?',a.id)?.n,0);
    await opt(false);
    assert.equal((await read()).recorded,1,'withdrawal did not delete the manual log');
  } finally{
    [flag,allow].forEach((key,i)=>env[i]===undefined?delete process.env[key]:process.env[key]=env[i]);
    server.closeAllConnections();server.close();await once(server,'close');
  }
});
