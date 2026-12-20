const root = new URL('https://runn.holymoly.tech');
const methods = new Set(['GET','HEAD','POST','PUT','PATCH','DELETE']);
const allowedHeaders = new Set(['content-type','x-runn-lang','x-runn-recording-owner']);

type Bridge = {
  getPlatform?: () => string;
  nativePromise?: (plugin:string,method:string,args:unknown)=>Promise<unknown>;
};
type Result = {status:number;body:string};

export function nativePlatform(): boolean {
  const platform=(globalThis as {Capacitor?:Bridge}).Capacitor?.getPlatform?.();
  return platform==='android'||platform==='ios';
}

export function nativeRequestArgs(path:string, init:RequestInit) {
  if (!path.startsWith('/api/') || /[\\#\u0000-\u0020\u007f]/.test(path)) throw Error('Invalid RUNN request path');
  const dest=new URL(path,root);
  if (dest.origin!==root.origin || !dest.pathname.startsWith('/api/') || /%2f|%5c/i.test(dest.pathname)) throw Error('Invalid RUNN request path');
  const method=(init.method??'GET').toUpperCase();
  if(!methods.has(method)) throw Error('Unsupported RUNN method');
  if(init.body!=null&&typeof init.body!=='string') throw Error('This request requires the web app');
  if(init.body!=null&&(method==='GET'||method==='HEAD'))throw Error('Unexpected RUNN request body');
  const headers:Record<string,string>={};
  new Headers(init.headers).forEach((value,k)=>{if(allowedHeaders.has(k))headers[k]=value;});
  return {path:dest.pathname+dest.search,method,headers,body:init.body??null};
}

export async function nativeApiRequest(path:string,init:RequestInit):Promise<Result> {
  const c=(globalThis as {Capacitor?:Bridge}).Capacitor;
  if (!nativePlatform()||!c?.nativePromise)throw Error('Native network unavailable');
  init.signal?.throwIfAborted();
  const r=await c.nativePromise('RunnApi','request',nativeRequestArgs(path,init)) as Partial<Result>;
  init.signal?.throwIfAborted();
  if (typeof r?.status!=='number'||!Number.isInteger(r.status)||r.status<100||r.status>599||typeof r.body!=='string')throw Error('Invalid native RUNN response');
  return {status:r.status,body:r.body};
}
