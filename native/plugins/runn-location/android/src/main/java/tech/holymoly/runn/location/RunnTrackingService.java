package tech.holymoly.runn.location;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.GnssStatus;
import android.location.Location;
import android.location.LocationManager;
import android.location.LocationListener;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/** Owns the system recording independently of the Activity and WebView. */
public final class RunnTrackingService extends Service {
    static final String BEGIN="tech.holymoly.runn.location.BEGIN", PAUSE="tech.holymoly.runn.location.PAUSE",
        RESUME="tech.holymoly.runn.location.RESUME", FINISH="tech.holymoly.runn.location.FINISH",
        DISCARD="tech.holymoly.runn.location.DISCARD";
    private static final String CHANNEL="runn.recording.v1";
    private static final int NOTICE=5441;
    private static final long HARD_LIMIT=86_400_000L;
    private final Handler main=new Handler(Looper.getMainLooper());
    private TrackingStore db;
    private TrackingStore.Session session;
    private FusedLocationProviderClient fused;
    private LocationManager gnss;
    private LocationCallback callback;
    private LocationListener platformGps;
    private boolean registered;
    private GpsFilter.Point last;
    private long active,moving,begun,nowMonoBase,nowWallBase,lastGoodMono,lastObservedMono,lastInputMono,sinceSlow,sinceFast;
    private double distance,ascent;
    private Double elevAnchor;
    private int elevations;
    private boolean breakBefore,autoHeld,startedForeground;
    private JSArray frequencies=new JSArray();
    private double qualityMetres=Double.NaN;
    private final ArrayDeque<Leg> recent=new ArrayDeque<>();
    private record Leg(long now,double metres,long ms) {}
    private record Live(String owner,String id,JSObject data) {}
    private static volatile Live live;

    static JSObject liveStatus(String owner,String id){
        Live s=live;return s!=null&&s.owner.equals(owner)&&(id==null||s.id.equals(id))?s.data:null;
    }

    static boolean hasPrecise(Context c){
        return ContextCompat.checkSelfPermission(c,Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED;
    }

    @Override public void onCreate(){
        super.onCreate();
        db=TrackingStore.get(this);
        fused=LocationServices.getFusedLocationProviderClient(this);
        gnss=getSystemService(LocationManager.class);
        NotificationManager nm=getSystemService(NotificationManager.class);
        if(nm!=null&&Build.VERSION.SDK_INT>=26){
            NotificationChannel ch=new NotificationChannel(CHANNEL,title("Treniruotės GPS","Workout GPS"),NotificationManager.IMPORTANCE_LOW);
            ch.setShowBadge(false);ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            nm.createNotificationChannel(ch);
        }
    }

    @Override public int onStartCommand(Intent intent,int flags,int startId){
        String action=intent==null?null:intent.getAction(),owner=intent==null?null:intent.getStringExtra("owner"),id=intent==null?null:intent.getStringExtra("id");
        try{
            if(session==null) {
                if(action==null||RESUME.equals(action)){
                    // Restart only where Android permits a user-started sticky FGS, or
                    // after an explicit Resume from the foreground. Never request always-on location.
                    session=db.active();
                    if(session!=null&&action!=null&&!session.matches(owner,id))session=null;
                    if(session==null){stopSelf();return START_NOT_STICKY;}
                    restore(session);
                } else if(BEGIN.equals(action)&&id!=null&&owner!=null){
                    if(!hasPrecise(this)){stopSelf();return START_NOT_STICKY;}
                    session=db.create(owner,id,intent.getStringExtra("sport"),intent.getBooleanExtra("autoPause",false),System.currentTimeMillis());
                    if(session==null){stopSelf();return START_NOT_STICKY;}
                    restore(session);
                } else {
                    // A notification action after process death is still owner/session scoped.
                    TrackingStore.Session retained=db.active();
                    if(retained==null||!retained.matches(owner,id)){stopSelf();return START_NOT_STICKY;}
                    session=retained;restore(retained);
                }
            }
            if(action!=null&&!session.matches(owner,id))return startedForeground?START_STICKY:START_NOT_STICKY;
            if(FINISH.equals(action)||DISCARD.equals(action)){
                end(DISCARD.equals(action));return START_NOT_STICKY;
            }
            if(PAUSE.equals(action)) pause();
            if(!hasPrecise(this)){
                pause();shutdown();return START_NOT_STICKY;
            }
            if(!startedForeground){
                ServiceCompat.startForeground(this,NOTICE,notice(),Build.VERSION.SDK_INT>=29?ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION:0);
                startedForeground=true;
            }
            if(RESUME.equals(action)||(!"paused".equals(session.state())&&callback==null&&!PAUSE.equals(action)))resume();
            else {publish();refreshNotice();}
            main.removeCallbacks(heartbeat);main.postDelayed(heartbeat,1_000);
            return START_STICKY;
        }catch(RuntimeException failure){
            // Permission may be revoked while the app is backgrounded; do not loop
            // an illegal foreground-service restart or leak coordinates into logs.
            preserveAndStop();
            return START_NOT_STICKY;
        }
    }

    private void restore(TrackingStore.Session s){
        active=s.active();moving=s.moving();distance=s.metres();ascent=s.ascent();elevations=s.elevations();
        last=db.lastPoint(s.id());begun=0;breakBefore=true;autoHeld=false;sinceSlow=sinceFast=0;
        nowMonoBase=SystemClock.elapsedRealtime();nowWallBase=System.currentTimeMillis();
    }

    private long activeNow(long now){return Math.min(HARD_LIMIT, active+(begun>0?Math.max(0,now-begun):0));}
    private void flushClock(long now){active=activeNow(now);begun=0;}
    private void resume(){
        if(session==null||callback!=null)return;
        if(!hasPrecise(this))throw new SecurityException("Precise location not granted");
        long mono=SystemClock.elapsedRealtime();
        nowMonoBase=mono;nowWallBase=System.currentTimeMillis();begun=mono;lastInputMono=0;lastGoodMono=0;lastObservedMono=0;
        qualityMetres=Double.NaN;breakBefore=true;autoHeld=false;sinceSlow=sinceFast=0;recent.clear();elevAnchor=null;
        if(!db.checkpoint(session,active,moving,distance,ascent,elevations,"recording",0)){shutdown();return;}
        session=db.find(session.owner(),session.id());
        final LocationCallback next=new LocationCallback(){
            @Override public void onLocationResult(LocationResult result){
                if(callback!=this||session==null)return;
                ArrayList<Location> updates=new ArrayList<>(result.getLocations());
                updates.sort(Comparator.comparingLong(Location::getElapsedRealtimeNanos));
                try{for(Location p:updates){if(callback!=this||session==null)break;observe(p);}}
                catch(RuntimeException failure){preserveAndStop();}
            }
        };
        callback=next;
        LocationRequest req=new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY,1_000)
            .setMinUpdateIntervalMillis(950).setMaxUpdateAgeMillis(0).setMaxUpdateDelayMillis(0)
            .setWaitForAccurateLocation(true).build();
        fused.requestLocationUpdates(req,next,Looper.getMainLooper()).addOnSuccessListener(ignored->{
            if(callback!=next)fused.removeLocationUpdates(next);
        }).addOnFailureListener(failure->{if(callback==next)startPlatformGps();});
        if(gnss!=null){
            try{registered=gnss.registerGnssStatusCallback(satellites,main);}catch(RuntimeException ignored){registered=false;}
        }
        publish();refreshNotice();
    }

    private void startPlatformGps(){
        if(gnss==null){preserveAndStop();return;}
        try{
            if(!gnss.isProviderEnabled(LocationManager.GPS_PROVIDER)){preserveAndStop();return;}
            platformGps=new LocationListener(){
                @Override public void onLocationChanged(Location location){
                    if(platformGps!=this||callback==null||session==null)return;
                    try{observe(location);}catch(RuntimeException ignored){preserveAndStop();}
                }
                @Override public void onProviderDisabled(String provider){ qualityMetres=Double.NaN;lastGoodMono=0; }
                @Override public void onProviderEnabled(String provider){}
                @Override public void onStatusChanged(String provider,int status,android.os.Bundle extras){}
            };
            gnss.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000,0,platformGps,Looper.getMainLooper());
        }catch(RuntimeException failure){preserveAndStop();}
    }

    private void stopSensors(){
        LocationCallback old=callback;callback=null;
        if(old!=null)try{fused.removeLocationUpdates(old);}catch(RuntimeException ignored){}
        if(platformGps!=null&&gnss!=null){try{gnss.removeUpdates(platformGps);}catch(RuntimeException ignored){}}
        platformGps=null;
        if(registered&&gnss!=null){registered=false;try{gnss.unregisterGnssStatusCallback(satellites);}catch(RuntimeException ignored){}}
        frequencies=new JSArray();lastGoodMono=0;qualityMetres=Double.NaN;
    }

    private void pause(){
        if(session==null)return;
        flushClock(SystemClock.elapsedRealtime());stopSensors();breakBefore=true;autoHeld=false;
        if(db.checkpoint(session,active,moving,distance,ascent,elevations,"paused",0))session=db.find(session.owner(),session.id());
        publish();refreshNotice();
    }

    private void end(boolean discard) {
        if(session!=null){
            flushClock(SystemClock.elapsedRealtime());stopSensors();
            if(discard)db.discard(session.owner(),session.id());
            else if(db.checkpoint(session,active,moving,distance,ascent,elevations,"finished",System.currentTimeMillis())){
                RecordingUploadWorker.schedule(this,session.owner());
            }
        }
        shutdown();
    }

    private void preserveAndStop(){
        try{
            if(session!=null)pause();
        }catch(RuntimeException ignored){}
        shutdown();
    }

    private void shutdown(){
        main.removeCallbacks(heartbeat);stopSensors();
        session=null;live=null;startedForeground=false;
        ServiceCompat.stopForeground(this,ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override public void onDestroy(){
        main.removeCallbacks(heartbeat);stopSensors();live=null;
        super.onDestroy();
    }
    @Override public IBinder onBind(Intent intent){return null;}

    private void observe(Location fix){
        long mono=fix.getElapsedRealtimeNanos()/1_000_000L, now=SystemClock.elapsedRealtime();
        if(mono<nowMonoBase||mono<=lastInputMono||now-mono>15_000||mono>now+5_000)return;
        lastInputMono=mono;
        long age=Math.max(0,now-mono);
        long intended=nowWallBase+mono-nowMonoBase;
        long t=Math.min(System.currentTimeMillis(),intended); // stable across each monotonic segment
        if(t<session.started()||t-session.started()>HARD_LIMIT)return;
        double lat=fix.getLatitude(),lon=fix.getLongitude();
        if(!Double.isFinite(lat)||Math.abs(lat)>90||!Double.isFinite(lon)||Math.abs(lon)>180)return;
        Float zAcc=Build.VERSION.SDK_INT>=26&&fix.hasVerticalAccuracy()?fix.getVerticalAccuracyMeters():null;
        Float speedAcc=Build.VERSION.SDK_INT>=26&&fix.hasSpeedAccuracy()?fix.getSpeedAccuracyMetersPerSecond():null;
        Float speed=fix.hasSpeed()?fix.getSpeed():null;
        double accuracy=fix.hasAccuracy()?fix.getAccuracy():Double.NaN;
        GpsFilter.Point raw=new GpsFilter.Point(lat,lon,t,accuracy,fix.hasAltitude()?fix.getAltitude():null,zAcc,false);
        qualityMetres=accuracy;
        if(raw.valid()&&age<5_000){lastGoodMono=now;}
        if(lastObservedMono!=0&&mono-lastObservedMono>=GpsFilter.GAP_MS)breakBefore=true;
        lastObservedMono=mono;
        final boolean walk="walk".equals(session.sport());
        // Optional auto-pause needs a sustained trustworthy speed and hysteresis.
        // Lack of fixes is not evidence that the athlete stopped.
        if(session.autoPause()&&raw.valid()&&age<5000&&speed!=null&&Float.isFinite(speed)&&speed>=0
            &&speedAcc!=null&&speedAcc>=0&&speedAcc<=.45f){
            if(speed<(walk?.4:.65)){
                sinceFast=0;if(sinceSlow==0)sinceSlow=mono;
                if(!autoHeld&&mono-sinceSlow>=12_000){flushClock(mono);autoHeld=true;breakBefore=true;recent.clear();}
            }else if(speed>(walk?.85:1.15)){
                sinceSlow=0;if(sinceFast==0)sinceFast=mono;
                if(autoHeld&&mono-sinceFast>=2_000){begun=mono;autoHeld=false;breakBefore=true;}
            }else{sinceSlow=sinceFast=0;}
        }else{sinceSlow=sinceFast=0;}
        GpsFilter.Point accepted=autoHeld?null:GpsFilter.accept(last,raw,breakBefore,walk);
        if(accepted!=null){
            if(last!=null&&!accepted.isBreak()){
                double travelled=GpsFilter.distance(last,accepted);
                long span=accepted.t()-last.t();
                distance+=travelled;
                // Don't promote long slow dwell time into verified moving time.
                if(travelled*1_000/span>=(walk?.45:.7)){moving+=span;recent.addLast(new Leg(now,travelled,span));}
                if(accepted.altitude()!=null){
                    if(elevAnchor==null)elevAnchor=accepted.altitude();
                    else {
                        double dz=accepted.altitude()-elevAnchor;
                        if(Math.abs(dz)>=4){if(dz>0)ascent+=dz;elevAnchor=accepted.altitude();}
                    }
                    elevations++;
                }
            } else {elevAnchor=accepted.altitude();recent.clear();}
            last=accepted;breakBefore=false;
        }
        if(!db.append(session,raw,fix.getTime(),mono,speed,speedAcc,accepted,activeNow(now),moving,distance,ascent,elevations))shutdown();
        else publish();
    }

    private final Runnable heartbeat=new Runnable(){
        long lastWrite=0;
        @Override public void run(){
            if(session==null)return;
            try{
                long now=SystemClock.elapsedRealtime(),wall=System.currentTimeMillis();
                if(wall-session.started()>=HARD_LIMIT||activeNow(now)>=HARD_LIMIT){end(false);return;}
                if(!hasPrecise(RunnTrackingService.this)){preserveAndStop();return;}
                if(lastGoodMono>0&&now-lastGoodMono>=GpsFilter.GAP_MS){
                    breakBefore=true;
                    sinceFast=sinceSlow=0;
                }
                if(now-lastWrite>=5_000){
                    lastWrite=now;
                    if(!db.checkpoint(session,activeNow(now),moving,distance,ascent,elevations,null,0)){shutdown();return;}
                }
                publish();main.postDelayed(this,1_000);
            }catch(RuntimeException error){preserveAndStop();}
        }
    };

    private void publish(){
        if(session==null)return;
        long now=SystemClock.elapsedRealtime();
        String state=callback==null?"paused":"recording";
        JSObject v=statusFrom(session,state,last,now-nowMonoBase>=20_000&&lastGoodMono==0?"lost":
            lastGoodMono==0?"searching":now-lastGoodMono>=20_000?"lost":qualityMetres>GpsFilter.MAX_ACCURACY?"weak":"good");
        v.put("activeMs",activeNow(now));v.put("movingMs",Math.min(moving,activeNow(now)));
        v.put("distanceM",distance);v.put("autoPaused",autoHeld);
        if(elevations>=3)v.put("elevationGainM",ascent);
        if(Double.isFinite(qualityMetres))v.put("accuracy",qualityMetres);
        v.put("frequencies",frequencies);
        while(!recent.isEmpty()&&now-recent.peekFirst().now>20_000)recent.removeFirst();
        double m=0;long d=0;for(Leg leg:recent){m+=leg.metres;d+=leg.ms;}
        if(m>=20&&now-lastGoodMono<5_000)v.put("currentPaceSecondsPerKm",d/m); // ms/m = seconds/km
        live=new Live(session.owner(),session.id(),v);
    }

    static JSObject statusFrom(TrackingStore.Session s,String state,GpsFilter.Point last,String quality){
        JSObject v=new JSObject();v.put("state",state);
        if(s==null)return v;
        v.put("id",s.id());v.put("sport",s.sport());v.put("startedAt",s.started());v.put("activeMs",s.active());
        v.put("elapsedMs",Math.max(0,(s.finished()>0?s.finished():System.currentTimeMillis())-s.started()));
        v.put("movingMs",Math.min(s.moving(),s.active()));v.put("distanceM",s.metres());v.put("quality",quality);
        if("uploaded".equals(s.state()))v.put("synced",true);
        if(s.elevations()>=3)v.put("elevationGainM",s.ascent());
        if(last!=null)v.put("lastPoint",TrackingStore.jsonPoint(last));
        return v;
    }

    private static String constellation(int type){
        return switch(type){
            case GnssStatus.CONSTELLATION_GPS -> "GPS";
            case GnssStatus.CONSTELLATION_GLONASS -> "GLONASS";
            case GnssStatus.CONSTELLATION_GALILEO -> "Galileo";
            case GnssStatus.CONSTELLATION_BEIDOU -> "BeiDou";
            case GnssStatus.CONSTELLATION_QZSS -> "QZSS";
            case GnssStatus.CONSTELLATION_IRNSS -> "NavIC";
            case GnssStatus.CONSTELLATION_SBAS -> "SBAS";
            default -> "Unknown";
        };
    }

    private final GnssStatus.Callback satellites=new GnssStatus.Callback(){
        @Override public void onStopped(){frequencies=new JSArray();}
        @Override public void onSatelliteStatusChanged(GnssStatus status){
            // Exposed measurement metadata, not proof the fused position used multiple bands.
            Map<String,JSObject> groups=new TreeMap<>();
            for(int i=0;i<status.getSatelliteCount();i++){
                String name=constellation(status.getConstellationType(i));
                double hz=Build.VERSION.SDK_INT>=26&&status.hasCarrierFrequencyHz(i)?status.getCarrierFrequencyHz(i):0;
                long step=Math.round(hz/100_000)*100_000;
                String key=name+":"+step;
                JSObject row=groups.get(key);
                if(row==null){row=new JSObject();groups.put(key,row);row.put("constellation",name);if(step>0)row.put("carrierHz",step);}
                row.put("satellites",row.optInt("satellites")+1);
                row.put("usedInFix",row.optInt("usedInFix")+(status.usedInFix(i)?1:0));
            }
            JSArray p=new JSArray();for(JSObject row:groups.values())p.put(row);frequencies=p;
        }
    };

    private static String title(String lt,String en){return "lt".equals(Locale.getDefault().getLanguage())?lt:en;}
    private PendingIntent action(String action,int request){
        Intent i=new Intent(this,RunnTrackingService.class).setAction(action)
            .putExtra("owner",session.owner()).putExtra("id",session.id());
        return PendingIntent.getService(this,request,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification notice(){
        boolean playing=begun>0||callback!=null||"recording".equals(session.state());
        Intent launch=getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent open=launch==null?null:PendingIntent.getActivity(this,500,launch,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b=new NotificationCompat.Builder(this,CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setContentTitle("walk".equals(session.sport())?title("RUNN • Ėjimas","RUNN • Walk"):title("RUNN • Bėgimas","RUNN • Run"))
            .setContentText(playing?title("Įrašoma","Recording"):title("Pristabdyta","Paused"))
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setCategory(NotificationCompat.CATEGORY_SERVICE).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setOngoing(true).setOnlyAlertOnce(true)
            .addAction(playing?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play,
                playing?title("Pristabdyti","Pause"):title("Tęsti","Resume"),action(playing?PAUSE:RESUME,501))
            .addAction(android.R.drawable.ic_menu_save,title("Baigti","Finish"),action(FINISH,502));
        if(open!=null)b.setContentIntent(open);
        return b.build();
    }
    private void refreshNotice(){
        NotificationManager nm=getSystemService(NotificationManager.class);
        if(nm!=null&&startedForeground&&session!=null&&NotificationManagerCompat.from(this).areNotificationsEnabled()){
            nm.notify(NOTICE,notice());
        }
    }
}
