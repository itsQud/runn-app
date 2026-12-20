import { nativePlatform } from './nativeApi';

const key='runn:native-last-runner-v1';
type Owner = {id:string;language:'lt'|'en'};
export function cacheOfflineNativeRunner(user:{id:string;role:string;language:'lt'|'en'}|null){
  if(!nativePlatform())return;
  try{
    if(user?.role==='runner')localStorage.setItem(key,JSON.stringify({id:user.id,language:user.language}));
    else localStorage.removeItem(key);
  }catch{/* No durable identity means no cold-start offline screen. */}
}
export function offlineNativeRunner():Owner|null{
  if(!nativePlatform())return null;
  try{
    const value=JSON.parse(localStorage.getItem(key)??'null') as Owner|null;
    return value&&typeof value.id==='string'&&value.id.length>0&&value.id.length<=200&&(value.language==='lt'||value.language==='en')?value:null;
  }catch{return null;}
}
