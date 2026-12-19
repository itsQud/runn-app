import test from 'node:test';
import assert from 'node:assert/strict';
import express, { type ErrorRequestHandler } from 'express';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { authRouter } from '../routes/auth.ts';
import { integrationsRouter } from '../routes/integrations.ts';
import { HttpError } from '../auth.ts';
import { run } from '../db.ts';
import { logRequest } from '../requestLog.ts';
import { garminImportStatus } from './status.ts';

test('Garmin diagnostics separate cached runs, connector responses, and official entitlement', async () => {
  assert.equal(process.env.RUNN_DB, ':memory:');
  const app = express();
  app.use(express.json(), authRouter, integrationsRouter('http://127.0.0.1'));
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    res.status(err instanceof HttpError ? err.status : 500).json({ error: err.message });
  };
  app.use(errors);
  const srv = app.listen(0, '127.0.0.1');
  await once(srv, 'listening');
  try {
    const base = 'http://127.0.0.1:' + (srv.address() as AddressInfo).port;
    const signup = async (label: string) => {
      const r = await fetch(base+'/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name:label,email:label+'@example.invalid',password:'only synthetic audit credentials'})});
      assert.equal(r.status,201);
      const data = await r.json() as {user:{id:string}};
      return {id:data.user.id,cookie:r.headers.get('set-cookie')!.split(';')[0]};
    };
    const a=await signup('garmin-audit-fixture'), b=await signup('garmin-audit-other');
    const call=(path:string,cookie?:string,method='GET')=>fetch(base+path,{method,headers:cookie?{Cookie:cookie}:undefined});
    assert.equal((await call('/integrations')).status,401);
    const request = {kind:'sync' as const,service:'garmin',operation:'GET /activitylist-service/activities/search/activities?start=0&limit=100',userId:a.id};
    logRequest({...request,ok:true,status:200,response:[]});
    assert.equal(garminImportStatus(a.id).lastAttempt,'responded');
    assert.equal(garminImportStatus(a.id).storedRuns,0);
    run("INSERT INTO activities (id,user_id,source,name,type,start_local,date,distance_m,duration_s) VALUES (?,?,?,?,?,?,?,?,?)",
      'audit-fixture',a.id,'garmin','synthetic', 'Trail Running','2026-10-12T08:30:00','2026-10-12',3000,1200);
    logRequest({...request,ok:false,status:403,error:'fixture-private-breadcrumb'});
    for(const path of ['/garmin/login','/garmin/mfa']) {
      const blocked=await call(path,a.cookie,'POST');
      assert.equal(blocked.status,503);
      assert.match(await blocked.text(),/official Garmin integration/i);
    }
    const first = await call('/integrations',a.cookie);
    const body = await first.text();
    assert(!body.includes('fixture-private-breadcrumb'));
    assert.deepEqual(JSON.parse(body).garmin,{
      connected:false,officialApi:'not-configured',adaptiveHistory:'unavailable',legacySignInAvailable:false,storedRuns:1,
      firstRunDate:'2026-10-12',lastRunDate:'2026-10-12',lastAttemptAt:garminImportStatus(a.id).lastAttemptAt,lastAttempt:'not-authorized',
    });
    const other=await (await call('/integrations',b.cookie)).json() as {garmin:{storedRuns:number;lastAttempt:string}};
    assert.equal(other.garmin.storedRuns,0);
    assert.equal(other.garmin.lastAttempt,'none');
  } finally { srv.closeAllConnections(); srv.close(); await once(srv,'close'); }
});
