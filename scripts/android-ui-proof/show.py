from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import mimetypes,os,zipfile
from pathlib import Path
from urllib.parse import urlsplit
root=Path(os.environ['RUNN_PREVIEW_ROOT']).resolve()
def read(path):
 src=(root/path.lstrip('/')).resolve()
 if not src.is_relative_to(root): raise ValueError('invalid asset')
 return src.read_bytes()
idx=read('index.html').decode()
sample="""
<script>
const example=new URLSearchParams(location.search).has('example');
const user={id:'preview-only',name:'',email:'',role:'runner',units:'km',language:'lt',isDemo:false,coachId:null,lastSyncAt:null,adaptiveCoachPilot:true,profile:{completed:true},runnTrainer:null,hiddenSections:[]};
const now=Date.now();
const history=Array.from({length:48},(_,i)=>({lat:30+Math.sin(i/15)*.003+i*.00006,lon:20+i*.00010+Math.cos(i/11)*.002,t:now-(47-i)*7000,accuracy:5,breakBefore:i===0}));
let status={state:'idle'};
if(example)status={state:'recording',id:'local-ui-sample',sport:'run',startedAt:now-356000,activeMs:356000,elapsedMs:356000,movingMs:343000,distanceM:968,quality:'good',lastPoint:history.at(-1),currentPaceSecondsPerKm:351};
window.Capacitor={getPlatform:()=> 'android',isNativePlatform:()=>true,nativePromise:async(plugin,method,args)=>{
 if(plugin==='RunnApi'){
  const p=args.path.split('?')[0]; const body=p==='/api/me'?{user,coach:null}:p==='/api/recordings'?{recordings:[]}:p.includes('status')?{connected:false}:p.includes('activities')?[]:{};
  return {status:200,body:JSON.stringify(body)};
 }
 if(plugin!=='RunnLocation')return {};
 if(method==='status')return status;
 if(method==='pending')return {recordings:[]};
 if(method==='read')return {recording:{id:status.id,sport:'run',startedAt:status.startedAt,activeMs:status.activeMs,points:history}};
 if(method==='sync')return {};
 if(method==='pause')status={...status,state:'paused'};
 if(method==='resume')status={...status,state:'recording'};
 return {};
}};
</script>
"""
class Preview(BaseHTTPRequestHandler):
 def do_GET(self):
  p=urlsplit(self.path).path
  if p=="/":
   self.emit(b"""<!doctype html><meta charset=utf-8><title>RUNN Android UI</title><style>*{box-sizing:border-box}body{margin:0;background:#0a110e;display:flex;justify-content:center;align-items:flex-start;gap:18px;padding:8px}article{width:391px}header{font:650 13px system-ui;color:#d4dfd4;padding:6px 6px 8px}iframe{display:block;width:391px;height:754px;border:0;border-radius:20px;outline:1px solid #536359;background:#101712}</style><article><header>PRIE\xc5\xa0 START\xc4\x84</header><iframe title="RUNN prie\xc5\xa1 start\xc4\x85" src="/app#/record"></iframe></article><article><header>VAIZDO PAVYZDYS \xc2\xb7 NE TIKRAS GPS \xc4\xaeRA\xc5\xa0AS</header><iframe title="RUNN pavyzdys" src="/app?example=1#/record"></iframe></article>""","text/html; charset=utf-8");return
  if p=="/app": self.emit(idx.replace("</head>",sample+"</head>").encode(),"text/html; charset=utf-8");return
  try: data=read(p)
  except (OSError,ValueError): self.send_error(404);return
  self.emit(data,mimetypes.guess_type(p)[0] or 'application/octet-stream')
 def emit(self,data,kind):
  self.send_response(200);self.send_header("Content-Type",kind);self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
 def log_message(self,*args): pass
ThreadingHTTPServer(('127.0.0.1',48237),Preview).serve_forever()
