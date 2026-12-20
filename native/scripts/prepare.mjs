import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const platform=process.argv[2];
if(platform!=='android'&&platform!=='ios')throw new Error('Choose android or ios.');
const root=fileURLToPath(new URL('../',import.meta.url));
if(!existsSync(join(root,'..','dist','index.html')))throw new Error('Run npm run build in the repository root first.');
const run=(bin,args)=>execFileSync(bin,args,{cwd:root,stdio:'inherit'});
const cap=(...args)=>run(process.execPath,[join(root,'node_modules','@capacitor','cli','bin','capacitor'),...args]);
if(!existsSync(join(root,platform))){
  cap('add',platform,...(platform==='ios'?['--packagemanager','SPM']:[]));
}
cap('sync',platform);
if(platform==='ios'){
  const p=join(root,'ios','App','App','Info.plist');
  const replace=(key,json)=>{
    try{execFileSync('/usr/bin/plutil',['-remove',key,p],{cwd:root,stdio:'ignore'});}catch{/* Missing key is fine. */}
    run('/usr/bin/plutil',['-insert',key,'-json',JSON.stringify(json),p]);
  };
  replace('UIBackgroundModes',['location']);
  replace('NSLocationWhenInUseUsageDescription','RUNN records the route and pace of a run or walk you start, including when you lock the screen.');
  replace('NSLocationTemporaryUsageDescriptionDictionary',{RUNNWorkoutPrecise:'Precise location is used to measure the route and pace of your workout.'});
  run('/usr/bin/plutil',['-lint',p]);
}else{
  const path=join(root,'android','app','src','main','AndroidManifest.xml');
  let xml=readFileSync(path,'utf8');
  // Don't copy authentication or location journals into automated phone backups.
  xml=/android:allowBackup="/.test(xml)?xml.replace(/android:allowBackup="[^"]+"/,'android:allowBackup="false"'):xml.replace('<application','<application android:allowBackup="false"');
  writeFileSync(path,xml);
}
