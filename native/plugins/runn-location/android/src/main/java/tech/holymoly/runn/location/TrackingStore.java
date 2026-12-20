package tech.holymoly.runn.location;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.io.File;
import java.util.ArrayList;
import java.util.List;

/** Device-local journal. Raw fixes never cross the WebView boundary or enter a backup. */
final class TrackingStore extends SQLiteOpenHelper {
    private static volatile TrackingStore instance;
    static final int EXPORT_LIMIT = 12_000;
    static TrackingStore get(Context c) {
        TrackingStore found=instance;
        if(found!=null)return found;
        synchronized(TrackingStore.class) {
            if(instance==null)instance=new TrackingStore(c.getApplicationContext());
            return instance;
        }
    }

    private TrackingStore(Context c) {
        super(c,new File(c.getNoBackupFilesDir(),"runn-tracking.sqlite").getAbsolutePath(),null,1);
        setWriteAheadLoggingEnabled(true);
    }

    @Override public void onConfigure(SQLiteDatabase db){db.setForeignKeyConstraintsEnabled(true);}
    @Override public void onCreate(SQLiteDatabase db){
        db.execSQL("CREATE TABLE sessions (id TEXT PRIMARY KEY, owner TEXT NOT NULL, sport TEXT NOT NULL, state TEXT NOT NULL, started INTEGER NOT NULL, finished INTEGER, auto_pause INTEGER NOT NULL, active_ms INTEGER DEFAULT 0, moving_ms INTEGER DEFAULT 0, metres REAL DEFAULT 0, ascent REAL DEFAULT 0, elevations INTEGER DEFAULT 0)");
        db.execSQL("CREATE INDEX sessions_owner_started ON sessions(owner, started DESC)");
        db.execSQL("CREATE TABLE raw (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, t INTEGER NOT NULL, device_time INTEGER NOT NULL, mono INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, accuracy REAL, altitude REAL, vertical_accuracy REAL, speed REAL, speed_accuracy REAL, accepted INTEGER NOT NULL)");
        db.execSQL("CREATE TABLE points (n INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, t INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, accuracy REAL NOT NULL, altitude REAL, discontinuity INTEGER NOT NULL, UNIQUE(id,t))");
        db.execSQL("CREATE INDEX raw_session ON raw(id,n)");
        db.execSQL("CREATE INDEX point_session ON points(id,n)");
    }
    @Override public void onUpgrade(SQLiteDatabase db,int before,int after){throw new IllegalStateException("Unsupported journal upgrade");}
    record Session(String id,String owner,String sport,String state,long started,long finished,boolean autoPause,
                   long active,long moving,double metres,double ascent,int elevations) {
        boolean matches(String o,String key){return owner.equals(o)&&(key==null||id.equals(key));}
    }

    private Session session(Cursor c){
        return new Session(c.getString(0),c.getString(1),c.getString(2),c.getString(3),c.getLong(4),c.getLong(5),
            c.getInt(6)!=0,c.getLong(7),c.getLong(8),c.getDouble(9),c.getDouble(10),c.getInt(11));
    }
    private static final String COLS="id,owner,sport,state,started,finished,auto_pause,active_ms,moving_ms,metres,ascent,elevations";
    private Session one(String suffix,String[] args){
        try(Cursor c=getReadableDatabase().rawQuery("SELECT "+COLS+" FROM sessions "+suffix,args)){
            return c.moveToFirst()?session(c):null;
        }
    }
    synchronized Session active(){return one("WHERE state IN ('recording','paused') LIMIT 1",null);}
    synchronized Session find(String owner,String id){
        return id==null?one("WHERE owner=? ORDER BY CASE WHEN state IN ('finished','uploaded') THEN 1 ELSE 0 END, started DESC LIMIT 1",new String[]{owner})
            :one("WHERE owner=? AND id=? LIMIT 1",new String[]{owner,id});
    }
    synchronized Session create(String owner,String id,String sport,boolean auto,long started){
        SQLiteDatabase db=getWritableDatabase();db.beginTransaction();
        try {
            if(active()!=null)return null;
            try(Cursor c=db.rawQuery("SELECT COUNT(*) FROM sessions",null)){
                if(c.moveToFirst()&&c.getInt(0)>=64){
                    // Keep the entire unsynced queue. Only prune an oldest cache
                    // entry when its immutable completed activity is on the server.
                    int freed=db.delete("sessions","id=(SELECT id FROM sessions WHERE state='uploaded' ORDER BY started ASC LIMIT 1)",null);
                    if(freed==0)return null;
                }
            }
            ContentValues v=new ContentValues();
            v.put("owner",owner);v.put("id",id);v.put("sport",sport);v.put("state","recording");
            v.put("started",started);v.put("auto_pause",auto?1:0);
            if(db.insertWithOnConflict("sessions",null,v,SQLiteDatabase.CONFLICT_IGNORE)<0)return null;
            Session s=find(owner,id);db.setTransactionSuccessful();return s;
        }finally{db.endTransaction();}
    }

    private static ContentValues totals(long active,long moving,double metres,double ascent,int elevations){
        ContentValues v=new ContentValues();
        v.put("active_ms",active);v.put("moving_ms",moving);v.put("metres",metres);v.put("ascent",ascent);v.put("elevations",elevations);
        return v;
    }

    synchronized boolean checkpoint(Session s,long active,long moving,double metres,double ascent,int elevations,String nextState,long finish){
        ContentValues v=totals(active,moving,metres,ascent,elevations);
        if(nextState!=null)v.put("state",nextState);
        if(finish>0)v.put("finished",finish);
        return getWritableDatabase().update("sessions",v,"id=? AND owner=? AND state IN ('recording','paused')",new String[]{s.id,s.owner})==1;
    }

    synchronized boolean append(Session s,GpsFilter.Point raw,long rawClock,long mono,Float speed,Float speedAccuracy,GpsFilter.Point accepted,
                                long active,long moving,double metres,double ascent,int elevations){
        SQLiteDatabase db=getWritableDatabase();db.beginTransaction();
        try{
            if(!checkpoint(s,active,moving,metres,ascent,elevations,null,0))return false;
            ContentValues v=new ContentValues();
            v.put("id",s.id);v.put("t",raw.t());v.put("device_time",rawClock);v.put("mono",mono);v.put("lat",raw.lat());v.put("lon",raw.lon());
            if(Double.isFinite(raw.accuracy()))v.put("accuracy",raw.accuracy());
            if(raw.altitude()!=null&&Double.isFinite(raw.altitude()))v.put("altitude",raw.altitude());
            if(raw.verticalAccuracy()!=null&&Float.isFinite(raw.verticalAccuracy()))v.put("vertical_accuracy",raw.verticalAccuracy());
            if(speed!=null&&Float.isFinite(speed))v.put("speed",speed);
            if(speedAccuracy!=null&&Float.isFinite(speedAccuracy))v.put("speed_accuracy",speedAccuracy);
            v.put("accepted",accepted!=null?1:0);
            db.insertOrThrow("raw",null,v);
            if(accepted!=null){
                ContentValues p=new ContentValues();
                p.put("id",s.id);p.put("t",accepted.t());p.put("lat",accepted.lat());p.put("lon",accepted.lon());
                p.put("accuracy",accepted.accuracy());p.put("altitude",accepted.altitude());p.put("discontinuity",accepted.isBreak()?1:0);
                db.insertOrThrow("points",null,p);
            }
            db.setTransactionSuccessful();return true;
        }finally{db.endTransaction();}
    }

    private static GpsFilter.Point point(Cursor c) {
        return new GpsFilter.Point(c.getDouble(0),c.getDouble(1),c.getLong(2),c.getDouble(3),c.isNull(4)?null:c.getDouble(4),null,c.getInt(5)!=0);
    }
    synchronized GpsFilter.Point lastPoint(String id){
        try(Cursor c=getReadableDatabase().rawQuery("SELECT lat,lon,t,accuracy,altitude,discontinuity FROM points WHERE id=? ORDER BY n DESC LIMIT 1",new String[]{id})){
            return c.moveToFirst()?point(c):null;
        }
    }
    static JSObject jsonPoint(GpsFilter.Point p) {
        JSObject v=new JSObject();
        v.put("lat",Math.round(p.lat()*1e7)/1e7);v.put("lon",Math.round(p.lon()*1e7)/1e7);
        v.put("t",p.t());v.put("accuracy",Math.max(.01,Math.round(p.accuracy()*100)/100d));
        if(p.altitude()!=null)v.put("altitude",Math.round(p.altitude()*100)/100d);
        if(p.isBreak())v.put("breakBefore",true);
        return v;
    }
    private static JSObject payload(Session s){
        JSObject o=new JSObject();
        o.put("id",s.id);o.put("sport",s.sport);o.put("startedAt",s.started);o.put("activeMs",s.active);
        return o;
    }
    synchronized JSArray pending(String owner){
        JSArray out=new JSArray();
        try(Cursor c=getReadableDatabase().rawQuery("SELECT "+COLS+",(SELECT COUNT(*) FROM points WHERE points.id=sessions.id) FROM sessions WHERE owner=? AND state='finished' ORDER BY started ASC",new String[]{owner})){
            while(c.moveToNext()){
                JSObject p=payload(session(c));p.put("pointCount",c.getInt(12));out.put(p);
            }
        }
        return out;
    }
    synchronized JSObject recording(String owner,String id){
        Session s=find(owner,id);
        if(s==null)return null;
        JSObject out=payload(s);JSArray track=new JSArray();
        List<GpsFilter.Point> all=new ArrayList<>();
        try(Cursor c=getReadableDatabase().rawQuery("SELECT lat,lon,t,accuracy,altitude,discontinuity FROM points WHERE id=? ORDER BY n",new String[]{id})){
            while(c.moveToNext())all.add(point(c));
        }
        // Keep full-resolution data in SQLite; for very long activities only the transport
        // is simplified. Retain the endpoints of every interrupted slice.
        int stride=Math.max(1,(all.size()+EXPORT_LIMIT-1)/EXPORT_LIMIT);
        for(int i=0;i<all.size();i++){
            GpsFilter.Point q=all.get(i);
            if(i%stride==0||q.isBreak()||i==all.size()-1||all.get(i+1).isBreak())track.put(jsonPoint(q));
        }
        out.put("points",track);return out;
    }
    synchronized boolean acknowledge(String owner,String id){
        ContentValues values=new ContentValues();values.put("state","uploaded");
        return getWritableDatabase().update("sessions",values,"owner=? AND id=? AND state='finished'",new String[]{owner,id})==1;
    }
    synchronized boolean discard(String owner,String id){return getWritableDatabase().delete("sessions","owner=? AND id=?",new String[]{owner,id})==1;}
}
