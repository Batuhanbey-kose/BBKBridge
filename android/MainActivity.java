package com.bbk.duo;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import org.json.*;

public class MainActivity extends Activity {
    static final String ORIGIN="https://app.bbk.invalid/";
    WebView web;
    Product product;
    final ExecutorService worker=Executors.newSingleThreadExecutor();
    PermissionRequest camera;
    volatile boolean closed;

    byte[] asset(String name) throws IOException {
        try (InputStream in=getAssets().open(name); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] b=new byte[16384];
            int n;
            while((n=in.read(b))!=-1)out.write(b,0,n);
            return out.toByteArray();
        }
    }
    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(14,20,31));
        if(Build.VERSION.SDK_INT>=30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,i)->{
                android.graphics.Insets in=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                v.setPadding(in.left,in.top,in.right,in.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        web=new WebView(this);
        root.addView(web,new FrameLayout.LayoutParams(-1,-1));
        setContentView(root);
        product=new Product(this);
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setSupportMultipleWindows(false);
        web.setBackgroundColor(Color.rgb(14,20,31));
        web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r){return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r) {
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(PermissionRequest req){
                String[] resources=req.getResources();
                if(!Product.BRIDGE || !"https".equals(req.getOrigin().getScheme()) ||
                   !"app.bbk.invalid".equals(req.getOrigin().getAuthority()) || resources.length!=1 ||
                   !PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0]) || camera!=null){req.deny();return;}
                if(checkSelfPermission(android.Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)req.grant(resources);
                else {camera=req;requestPermissions(new String[]{android.Manifest.permission.CAMERA},71);}
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest req){if(req==camera) camera=null;}
        });
        web.addJavascriptInterface(new Messenger(),"BBKNative");
        try {
            // Shield has no INTERNET permission. Both apps use a packaged document.
            web.loadDataWithBaseURL(ORIGIN,new String(asset("app.html"),StandardCharsets.UTF_8),"text/html","UTF-8",ORIGIN);
        } catch(IOException e) {finish();}
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants){
        super.onRequestPermissionsResult(code,names,grants);
        if(code==71 && camera!=null){
            PermissionRequest p=camera;camera=null;
            if(grants.length==1 && grants[0]==PackageManager.PERMISSION_GRANTED)p.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else p.deny();
        }
    }
    final class Messenger {
        @JavascriptInterface public void postMessage(String message){
            if(message==null || message.length()>400000 || closed)return;
            worker.execute(()->{
                int id=0;
                try {
                    JSONObject msg=new JSONObject(message);
                    id=msg.getInt("id");
                    Object result=product.handle(id,msg.getString("method"),msg.getJSONObject("args"));
                    if(result!=Product.PENDING) reply(id,result,null);
                }catch(OutOfMemoryError err){reply(id,null,"Bellek yetersiz. Daha küçük bir dosya seç veya açık bağlantıları kapat.");}
                catch(Exception err){fail(id,err);}
            });
        }
    }
    void ui(int id,Callable<Object> action){
        runOnUiThread(()->{
            if(closed)return;
            try{Object result=action.call();if(result!=Product.PENDING) reply(id,result,null);}
            catch(Exception e){fail(id,e);}
        });
    }
    void fail(int id,Exception e) {
        reply(id,null,e instanceof IllegalArgumentException?e.getMessage():"İşlem tamamlanamadı. İzinleri ve bağlantını kontrol et.");
    }
    void reply(int id,Object value,String error) {
        try{
            JSONObject r=new JSONObject().put("id",id);
            if(error==null)r.put("result",value==null?JSONObject.NULL:value);
            else r.put("error",error);
            String packed=JSONObject.quote(r.toString()).replace("\u2028","\\u2028").replace("\u2029","\\u2029");
            runOnUiThread(()->{if(!closed)web.evaluateJavascript("window.nativeReply(JSON.parse("+packed+"))",null);});
        }catch(JSONException ignored){}
    }
    @Override public void onBackPressed(){
        if(closed)return;
        web.evaluateJavascript("window.handleBack && window.handleBack()",handled->{
            if(closed || "true".equals(handled))return;
            if(product.hasShares())new AlertDialog.Builder(this).setTitle("Bridge kapatılsın mı?")
                .setMessage("Açık ve planlı bağlantılar geçersiz olacak.").setNegativeButton("Vazgeç",null)
                .setPositiveButton("Kapat",(d,i)->finish()).show();
            else finish();
        });
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        product.activityResult(request,result,data);
    }
    @Override protected void onDestroy(){
        closed=true;worker.shutdownNow();product.close();
        web.removeJavascriptInterface("BBKNative");web.destroy();
        super.onDestroy();
    }
}
