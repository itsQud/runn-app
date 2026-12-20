import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeRequestArgs,nativeApiRequest} from '../src/lib/nativeApi.ts';
test('native network permits only the RUNN API namespace and bounded header names',()=>{
  const r=nativeRequestArgs('/api/recordings?before=a%3Ab',{method:'post',body:'{}',
    headers:{cookie:'ignored',authorization:'ignored','X-Runn-Lang':'lt','X-Runn-Recording-Owner':'runner'}});
  assert.deepEqual(r,{path:'/api/recordings?before=a%3Ab',method:'POST',body:'{}',
    headers:{'x-runn-lang':'lt','x-runn-recording-owner':'runner'}});
  for(const p of ['https://foreign.invalid/api/me','//foreign.invalid/api/me','/api/../login','/api/%2e%2e/login','/api/%2F..','/api/x\\foo','/api/me#x'])
    assert.throws(()=>nativeRequestArgs(p,{}));
  assert.throws(()=>nativeRequestArgs('/api/me',{method:'CONNECT'}));
  assert.throws(()=>nativeRequestArgs('/api/me',{method:'GET',body:'{}'}));
});
test('native transport fails closed and never sends an aborted request',async()=>{
  const host=globalThis as typeof globalThis & {Capacitor?:object};
  try {
    let calls=0;
    host.Capacitor={getPlatform:()=> 'android', nativePromise:async(p:string,m:string,_a:unknown)=>{
      assert.equal(p,'RunnApi');assert.equal(m,'request');calls++;return {status:200,body:'{}'};
    }};
    assert.deepEqual(await nativeApiRequest('/api/me',{}),{status:200,body:'{}'});
    const cancelled=new AbortController();cancelled.abort();
    await assert.rejects(nativeApiRequest('/api/me',{signal:cancelled.signal}),{name:'AbortError'});
    assert.equal(calls,1);
    host.Capacitor={getPlatform:()=> 'ios'};
    await assert.rejects(nativeApiRequest('/api/me',{}),/unavailable/);
  }finally{delete host.Capacitor}
});
