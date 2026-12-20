package tech.holymoly.runn.location;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.BackoffPolicy;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/** Uploads only completed owner-private paths; never collects location. */
public final class RecordingUploadWorker extends Worker {
    private static final Set<String> IN_FLIGHT=ConcurrentHashMap.newKeySet();
    static boolean tryClaim(String id){return IN_FLIGHT.add(id);}
    static void release(String id){IN_FLIGHT.remove(id);}

    static void schedule(Context context,String owner){ enqueue(context,owner,ExistingWorkPolicy.APPEND_OR_REPLACE); }
    static void ensure(Context context,String owner){ enqueue(context,owner,ExistingWorkPolicy.KEEP); }
    private static void enqueue(Context context,String owner,ExistingWorkPolicy policy){
        if(owner==null||owner.isEmpty())return;
        try{
            OneTimeWorkRequest work=new OneTimeWorkRequest.Builder(RecordingUploadWorker.class)
                .setInputData(new Data.Builder().putString("owner",owner).build())
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build();
            WorkManager.getInstance(context).enqueueUniqueWork("runn.gps.sync:"+owner,policy,work);
        }catch(IllegalStateException unavailable){
            // The journal remains pending. Authenticated next launch can retry.
        }
    }

    public RecordingUploadWorker(@NonNull Context appContext,@NonNull WorkerParameters parameters){super(appContext,parameters);}

    @NonNull @Override public Result doWork(){
        Context app=getApplicationContext();
        String owner=getInputData().getString("owner");
        if(owner==null||!RunnApiPlugin.allowsRecordingOwner(app,owner))return Result.success();
        TrackingStore journal=TrackingStore.get(app);
        JSArray pending=journal.pending(owner);
        int tried=0;
        for(int i=0;i<pending.length()&&!isStopped();i++){
            JSONObject row=pending.optJSONObject(i);
            if(row==null||row.optInt("pointCount")<2)continue;
            String id=row.optString("id","");
            if(id.isEmpty()||!tryClaim(id))continue;
            try{
                TrackingStore.Session s=journal.find(owner,id);
                if(s==null||!"finished".equals(s.state()))continue;
                JSObject payload=journal.recording(owner,id);
                JSONArray track=payload==null?null:payload.optJSONArray("points");
                if(track==null||track.length()<2||payload.optLong("activeMs")<=0)continue;
                int response=RunnApiPlugin.postRecording(app,owner,payload);
                if(response>=200&&response<=299)journal.acknowledge(owner,id);
                else if(response==401||response==403)return Result.success();
                else if(response==408||response==429||response>=500)return Result.retry();
                // Invalid/over-limit/conflict: retain the original local activity.
                // Don't loop indefinitely or block younger activities.
                if(++tried>=8&&i+1<pending.length()){
                    if(getRunAttemptCount()<8)return Result.retry();
                    return Result.success();
                }
            }catch(java.io.IOException offline){
                return Result.retry();
            }catch(Exception invalid){
                // No coordinates, credential or request body written to logs.
                return Result.retry();
            }finally{release(id);}
        }
        return isStopped()?Result.retry():Result.success();
    }
}
