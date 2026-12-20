package tech.holymoly.runn.location;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.Locale;
import java.util.regex.Pattern;

@CapacitorPlugin(name="RunnLocation", permissions={
    @Permission(alias="precise",strings={Manifest.permission.ACCESS_COARSE_LOCATION,Manifest.permission.ACCESS_FINE_LOCATION}),
    @Permission(alias="notification",strings={Manifest.permission.POST_NOTIFICATIONS})
})
public final class RunnLocationPlugin extends Plugin {
    private static final String NOTIFICATION_PROMPT_SHOWN="notification_prompt_shown";
    private static final Pattern UUID=Pattern.compile("[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}");
    private TrackingStore db(){return TrackingStore.get(getContext());}

    private String owner(PluginCall c){
        String s=c.getString("ownerId");
        if(s==null||s.isEmpty()||s.length()>128||!s.equals(s.trim())){c.reject("An owner is required","OWNER");return null;}
        if(!RunnApiPlugin.allowsRecordingOwner(getContext(),s)){c.reject("Sign in as the recording owner","OWNER");return null;}
        return s;
    }
    private String id(PluginCall c,boolean optional){
        String s=c.getString("id");
        if(s==null&&optional)return null;
        if(s==null||!UUID.matcher(s.toLowerCase(Locale.ROOT)).matches()){
            c.reject("Invalid activity identifier","INVALID_ID");return null;
        }
        return s.toLowerCase(Locale.ROOT);
    }
    private JSObject state(String owner,String id){
        JSObject v=RunnTrackingService.liveStatus(owner,id);if(v!=null)return v;
        TrackingStore.Session s=db().find(owner,id);
        return RunnTrackingService.statusFrom(s,s==null?"idle":"recording".equals(s.state())?"paused":"uploaded".equals(s.state())?"finished":s.state(),
            s==null?null:db().lastPoint(s.id()),"searching");
    }

    @PluginMethod public void status(PluginCall call){
        String owner=owner(call);if(owner==null)return;
        String id=id(call,true);if(id==null&&call.getString("id")!=null)return;
        call.resolve(state(owner,id));
    }

    @PluginMethod public void start(PluginCall call){
        String owner=owner(call),id=id(call,false);if(owner==null||id==null)return;
        String sport=call.getString("sport");
        if(!"run".equals(sport)&&!"walk".equals(sport)){call.reject("Choose run or walk","SPORT");return;}
        TrackingStore.Session s=db().active();
        if(s!=null){call.reject("Finish or resume the active recording first","ACTIVE");return;}
        if(!RunnTrackingService.hasPrecise(getContext())) {
            requestPermissionForAlias("precise",call,"preciseResult");return;
        }
        allowNotification(call);
    }

    @PermissionCallback private void preciseResult(PluginCall call){
        if(!RunnTrackingService.hasPrecise(getContext())){call.reject("Precise location is required","LOCATION");return;}
        allowNotification(call);
    }
    private void allowNotification(PluginCall call){
        // Notifications expose optional controls in the drawer/lock screen.
        // Android does not require this runtime permission to start a location FGS.
        if(Build.VERSION.SDK_INT>=33&&getPermissionState("notification")!=PermissionState.GRANTED){
            var preferences=getContext().getSharedPreferences("runn_recording_ui",Context.MODE_PRIVATE);
            if(!preferences.getBoolean(NOTIFICATION_PROMPT_SHOWN,false)){
                preferences.edit().putBoolean(NOTIFICATION_PROMPT_SHOWN,true).apply();
                requestPermissionForAlias("notification",call,"notificationResult");return;
            }
        }
        notificationResult(call);
    }
    @PermissionCallback private void notificationResult(PluginCall call){
        if(!RunnTrackingService.hasPrecise(getContext())){
            call.reject("Precise location is required","LOCATION");return;
        }
        String owner=owner(call),id=id(call,false);if(owner==null||id==null)return;
        if(db().active()!=null){call.reject("Finish or resume the active recording first","ACTIVE");return;}
        Intent service=intent(RunnTrackingService.BEGIN,owner,id).putExtra("sport",call.getString("sport"))
            .putExtra("autoPause",Boolean.TRUE.equals(call.getBoolean("autoPause",false)));
        issue(call,service,true);
    }

    private Intent intent(String action,String owner,String id){
        return new Intent(getContext(),RunnTrackingService.class).setAction(action)
            .putExtra("owner",owner).putExtra("id",id);
    }
    private void issue(PluginCall call,Intent i,boolean foreground){
        try {
            Context c=getContext();
            if(foreground)ContextCompat.startForegroundService(c,i);
            else c.startService(i);
            call.resolve();
        }catch(RuntimeException ignored){
            call.reject("Open RUNN and enable precise location before resuming","FOREGROUND");
        }
    }

    private void change(PluginCall c,String action){
        String owner=owner(c);if(owner==null)return;
        String id=id(c,true);if(id==null&&c.getString("id")!=null)return;
        TrackingStore.Session s=db().active();
        if(s==null||!s.matches(owner,id)){c.reject("No active activity","NOT_FOUND");return;}
        boolean isResume=RunnTrackingService.RESUME.equals(action);
        if(isResume&&!RunnTrackingService.hasPrecise(getContext())){
            c.reject("Enable precise location before resuming","LOCATION");return;
        }
        if(!isResume&&RunnTrackingService.liveStatus(owner,s.id())==null) {
            // The process may have been killed; commit the already journaled
            // values, not the unobserved wall-clock interval.
            boolean finish=RunnTrackingService.FINISH.equals(action);
            db().checkpoint(s,s.active(),s.moving(),s.metres(),s.ascent(),s.elevations(),finish?"finished":"paused",
                finish?System.currentTimeMillis():0);
            if(finish)RecordingUploadWorker.schedule(getContext(),owner);
            c.resolve();return;
        }
        issue(c,intent(action,owner,s.id()),isResume);
    }
    @PluginMethod public void pause(PluginCall c){change(c,RunnTrackingService.PAUSE);}
    @PluginMethod public void resume(PluginCall c){change(c,RunnTrackingService.RESUME);}
    @PluginMethod public void finish(PluginCall c){change(c,RunnTrackingService.FINISH);}

    @PluginMethod public void pending(PluginCall call){
        String owner=owner(call);if(owner==null)return;
        JSObject ret=new JSObject();ret.put("recordings",db().pending(owner));call.resolve(ret);
    }

    @PluginMethod public void read(PluginCall call){
        String owner=owner(call),id=id(call,false);if(owner==null||id==null)return;
        JSObject payload=db().recording(owner,id);
        if(payload==null){call.reject("Activity not found","NOT_FOUND");return;}
        JSObject ret=new JSObject();ret.put("recording",payload);call.resolve(ret);
    }

    @PluginMethod public void sync(PluginCall call){
        String owner=owner(call);if(owner==null)return;
        RecordingUploadWorker.ensure(getContext(),owner);call.resolve();
    }

    @PluginMethod public void acknowledge(PluginCall call){
        String owner=owner(call),id=id(call,false);if(owner==null||id==null)return;
        db().acknowledge(owner,id);call.resolve();
    }

    @PluginMethod public void discard(PluginCall call){
        String owner=owner(call),id=id(call,false);if(owner==null||id==null)return;
        if(RunnTrackingService.liveStatus(owner,id)!=null){
            issue(call,intent(RunnTrackingService.DISCARD,owner,id),false);
            return;
        }
        if(!RecordingUploadWorker.tryClaim(id)){call.reject("Recording is syncing","SYNCING");return;}
        try{
            db().discard(owner,id);call.resolve();
        }finally{RecordingUploadWorker.release(id);}
    }
}
