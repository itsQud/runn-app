package tech.holymoly.runn.location;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpCookie;
import java.net.URI;
import java.util.concurrent.TimeUnit;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import okhttp3.CookieJar;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;
import org.json.JSONObject;

/** First-party-only transport. The server session cookie is never bridged to JavaScript. */
@CapacitorPlugin(name = "RunnApi")
public class RunnApiPlugin extends Plugin {
    private static final String ORIGIN="https://runn.holymoly.tech";
    private static final String NAME="runn_session";
    private static final String KEY="runn.api.session.v1";
    private static final String VALUE="session";
    private static final int CAP=4*1024*1024;
    private static final ExecutorService queue=Executors.newSingleThreadExecutor();
    private static final class Session {
        final String token,owner; final long expires;
        Session(String token,String owner,long expires){this.token=token;this.owner=owner;this.expires=expires;}
    }
    private static final String[] HEADERS={"content-type","x-runn-lang","x-runn-recording-owner"};
    private static final MediaType JSON=MediaType.get("application/json; charset=utf-8");
    // Never use the platform-global CookieHandler (Capacitor may configure it to
    // use the WebView cookie store). Explicitly use only the private token below.
    private static final OkHttpClient http=new OkHttpClient.Builder().cookieJar(CookieJar.NO_COOKIES)
        .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
        .connectTimeout(12,TimeUnit.SECONDS).readTimeout(20,TimeUnit.SECONDS).callTimeout(50,TimeUnit.SECONDS).build();

    @PluginMethod public void request(PluginCall call) {
        final String path=call.getString("path","");
        final String method=call.getString("method", "GET");
        final String data=call.getString("body");
        final JSObject headers=call.getObject("headers",new JSObject());
        queue.execute(()-> {
            try {
                URI destination=apiUri(path,method);
                Session session=readSession(getContext());
                Request.Builder builder=request(destination,method,data,headers,session==null?null:session.token);
                try (Response response=http.newCall(builder.build()).execute()) {
                    int status=response.code();
                    String body="";
                    ResponseBody responseBody=response.body();
                    if ((status<300||status>=400)&&responseBody!=null) {
                        if(responseBody.contentLength()>CAP)throw new IllegalStateException();
                        body=readBounded(responseBody.byteStream());
                    }
                    boolean ok=response.isSuccessful();
                    String endpoint=destination.getPath();
                    boolean logout=(method.equals("POST")&&endpoint.equals("/api/auth/logout"))||(method.equals("DELETE")&&endpoint.equals("/api/me"));
                    boolean me=method.equals("GET")&&endpoint.equals("/api/me");
                    if((ok&&logout)||(me&&status==401)) clearSession(getContext());
                    else if(ok&&method.equals("POST")&&(endpoint.equals("/api/auth/signup")||endpoint.equals("/api/auth/login"))) {
                        HttpCookie cookie=findSession(response.headers("Set-Cookie"));
                        if(cookie==null) throw new IllegalStateException();
                        saveSession(getContext(),new Session(cookie.getValue(),verifiedOwner(body),
                            System.currentTimeMillis()+1000L*Math.min(cookie.getMaxAge(), 2_592_000L)));
                    } else if(ok&&me&&session!=null) {
                        String owner=verifiedOwner(body);
                        if (!owner.equals(session.owner)) saveSession(getContext(),new Session(session.token,owner,session.expires));
                    }
                    JSObject result=new JSObject(); result.put("status",status); result.put("body",body); call.resolve(result);
                }
            } catch (Exception ignored) {
                call.reject("Cannot reach RUNN securely");
            }
        });
    }

    private static URI apiUri(String path,String method) {
        if (!path.startsWith("/api/") || path.indexOf(92)>=0 || path.indexOf('#')>=0 || !method.matches("GET|HEAD|POST|PUT|PATCH|DELETE")) throw new IllegalArgumentException();
        URI destination=URI.create(ORIGIN+path).normalize();
        if (!"https".equals(destination.getScheme()) || !"runn.holymoly.tech".equals(destination.getHost()) || destination.getPort()!=-1 || destination.getRawUserInfo()!=null || !destination.getPath().startsWith("/api/") || Arrays.asList(destination.getPath().split("/")).contains("..") || destination.getRawPath().matches("(?i).*(%2f|%5c).*")) throw new IllegalArgumentException();
        return destination;
    }
    private static Request.Builder request(URI url,String method,String data,JSObject headers,String token) {
        byte[] bytes=data==null?null:data.getBytes(StandardCharsets.UTF_8);
        if (bytes!=null&&(bytes.length>CAP||method.equals("GET")||method.equals("HEAD"))) throw new IllegalArgumentException();
        boolean required=method.equals("POST")||method.equals("PUT")||method.equals("PATCH");
        RequestBody body=bytes!=null?RequestBody.create(bytes,JSON):required?RequestBody.create(new byte[0],null):null;
        Request.Builder request=new Request.Builder().url(url.toASCIIString()).method(method,body).header("Accept","application/json");
        for (String name : HEADERS) {
            String value=headers.optString(name,"");
            if (!value.isEmpty()&&value.length()<=300&&value.indexOf(13)<0&&value.indexOf(10)<0) request.header(name,value);
        }
        if (token!=null) request.header("Cookie",NAME+"="+token);
        return request;
    }
    /** First-party scheduled upload. Server matches the owner to this native session. */
    static int postRecording(Context context,String owner,JSObject recording) throws Exception {
        if(owner==null||owner.isEmpty()||owner.length()>300||owner.indexOf(13)>=0||owner.indexOf(10)>=0)throw new IllegalArgumentException();
        Session session=readSession(context);
        if(session==null)return 401;
        if(!owner.equals(session.owner))return 403;
        JSObject headers=new JSObject();headers.put("x-runn-recording-owner",owner);
        Request.Builder request=request(apiUri("/api/recordings","POST"),"POST",recording.toString(),headers,session.token);
        try(Response response=http.newCall(request.build()).execute()){
            if(!response.isSuccessful())return response.code();
            final String payload=readBounded(response.body()==null?null:response.body().byteStream());
            try {
                String saved=new JSONObject(payload).optString("id","");
                if(saved.isEmpty()||!saved.equals(recording.optString("id","")))return 502;
            }catch(org.json.JSONException invalid){return 502;}
            return response.code();
        }
    }

    private static String readBounded(InputStream stream) throws Exception {
        if(stream==null)return "";
        try (InputStream input=stream; ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buf=new byte[16384]; int read;
            while((read=input.read(buf))!=-1) {
                if(out.size()+read>CAP)throw new IllegalStateException();
                out.write(buf,0,read);
            }
            return out.toString(StandardCharsets.UTF_8.name());
        }
    }
    private static HttpCookie findSession(List<String> values) {
        List<HttpCookie> found=new ArrayList<>();
        for (String value:values) try {found.addAll(HttpCookie.parse(value));} catch(IllegalArgumentException ignored){}
        for(HttpCookie c:found) if(NAME.equals(c.getName())&&valid(c.getValue())&&c.getSecure()&&c.isHttpOnly()&&c.getDomain()==null&&"/".equals(c.getPath())&&c.getMaxAge()>0) return c;
        return null;
    }
    private static boolean valid(String token) { return token!=null&&token.matches("[A-Za-z0-9_-]{43}"); }
    private static String verifiedOwner(String body) throws Exception {
        JSONObject user=new JSONObject(body).getJSONObject("user");
        String id=user.getString("id");
        return "runner".equals(user.getString("role")) && id.matches("[A-Za-z0-9._-]{1,128}") ? id : "";
    }
    static boolean allowsRecordingOwner(Context context,String owner) {
        Session session=readSession(context);
        return owner!=null&&!owner.isEmpty()&&session!=null&&owner.equals(session.owner);
    }
    private static SharedPreferences prefs(Context context) { return context.getSharedPreferences(KEY,Context.MODE_PRIVATE); }
    private static void clearSession(Context context) { prefs(context).edit().remove(VALUE).commit(); }
    private static synchronized SecretKey key() throws Exception {
        KeyStore store=KeyStore.getInstance("AndroidKeyStore"); store.load(null);
        if(store.containsAlias(KEY))return (SecretKey)store.getKey(KEY,null);
        KeyGenerator g=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(KEY,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }
    private static void saveSession(Context context,Session session) throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding"); cipher.init(Cipher.ENCRYPT_MODE,key());
        byte[] iv=cipher.getIV(), encrypted=cipher.doFinal((session.expires+":"+session.token+":"+session.owner).getBytes(StandardCharsets.UTF_8));
        if(iv.length!=12)throw new IllegalStateException();
        byte[] blob=Arrays.copyOf(iv,iv.length+encrypted.length); System.arraycopy(encrypted,0,blob,12,encrypted.length);
        if(!prefs(context).edit().putString(VALUE,Base64.encodeToString(blob,Base64.NO_WRAP)).commit()) throw new IllegalStateException();
    }
    private static Session readSession(Context context) {
        String saved=prefs(context).getString(VALUE,null); if(saved==null)return null;
        try {
            byte[] blob=Base64.decode(saved,Base64.NO_WRAP); if(blob.length<29)throw new IllegalStateException();
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Arrays.copyOf(blob,12)));
            String raw=new String(cipher.doFinal(blob,12,blob.length-12),StandardCharsets.UTF_8);
            String[] parts=raw.split(":",-1);
            if(parts.length!=3||!valid(parts[1])||!parts[2].matches("[A-Za-z0-9._-]{0,128}"))return null;
            long expires=Long.parseLong(parts[0]);
            if(expires>System.currentTimeMillis()) return new Session(parts[1],parts[2],expires);
        } catch(Exception ignored){}
        // Do not delete from this read path; a later successful login atomically replaces it.
        return null;
    }
}
