package com.bbk.duo;

import android.app.Activity;
import android.os.Build;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;

final class Product {
    static final Object PENDING=new Object();
    static final boolean BRIDGE=true;
    private final MainActivity a;
    private final LanBridge server;
    private Uri selection;
    private int selectedSize=-1;
    private String name;
    private volatile LanBridge.Received last;
    private int pickerId,saveId;
    private static final int PICK=201,SAVE=202;
    Product(MainActivity activity){
        a=activity;
        try{server=new LanBridge(a.asset("viewer.html"));}
        catch(IOException e){throw new IllegalStateException(e);}
    }
    private String safe(String name){
        String result=name.replaceAll("[\\\\/<>:\"|?*\\x00-\\x1f\\u202a-\\u202e\\u2066-\\u2069]","_").trim();
        if(result.isEmpty() || result.equals(".") || result.equals("..")||result.length()>200)return "BBK-dosya.bin";
        if(result.toLowerCase(java.util.Locale.ROOT).endsWith(".apk"))result+=".bin";
        return result;
    }
    Object handle(int id,String method,JSONObject args)throws Exception {
        switch(method){
            case "init":return new JSONObject().put("platform","android").put("label",Build.MODEL).put("addresses",new JSONObject(LanBridge.addresses()));
            case "unpick":selection=null;return true;
            case "wake":
                a.ui(id,()->{a.web.setKeepScreenOn(args.getBoolean("keep") && server.active());return true;});
                return PENDING;
            case "pick":a.ui(id,()->{pickerId=id;a.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),PICK);return PENDING;});return PENDING;
            case "create":
                boolean file=args.getString("type").equals("file");
                if(file && selection==null)throw new IllegalArgumentException("Önce bir dosya seç.");
                byte[] data=file?LanBridge.read(a.getContentResolver().openInputStream(selection),LanBridge.MAX,selectedSize):
                    args.getString("text").getBytes(StandardCharsets.UTF_8);
                JSONObject result=server.create(args,file?name:"Metin",data);
                selection=null;
                return result;
            case "list":return server.list();
            case "revoke":server.revoke(args.getString("id"));return true;
            case "clear":server.clear();return true;
            case "load":
                last=LanBridge.receive(args.getString("url"),args.getString("pin"));
                return new JSONObject().put("type",last.type).put("size",last.bytes.length).put("name",safe(last.name))
                    .put("text","text".equals(last.type)?new String(last.bytes,StandardCharsets.UTF_8):"");
            case "forget":last=null;return true;
            case "save":
                if(last==null || !"file".equals(last.type))throw new IllegalArgumentException("Alınmış dosya yok.");
                a.ui(id,()->{
                    saveId=id;
                    a.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/octet-stream")
                        .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,safe(last.name)),SAVE);
                    return PENDING;
                });
                return PENDING;
            case "copy":case "paste":case "share":
                a.ui(id,()->{
                    ClipboardManager cm=(ClipboardManager)a.getSystemService(Context.CLIPBOARD_SERVICE);
                    if("paste".equals(method)){
                        ClipData clip=cm.getPrimaryClip();if(clip==null||clip.getItemCount()==0)return "";
                        CharSequence txt=clip.getItemAt(0).getText();
                        if(txt!=null && txt.length()>60000)throw new IllegalArgumentException("Panodaki metin çok uzun.");
                        return txt==null?"":txt.toString();
                    }
                    String message=args.getString("text");
                    if("copy".equals(method)) {
                        ClipData clip=ClipData.newPlainText("BBK Bridge",message);
                        if(Build.VERSION.SDK_INT>=33){
                            android.os.PersistableBundle extra=new android.os.PersistableBundle();
                            extra.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE,true);
                            clip.getDescription().setExtras(extra);
                        }
                        cm.setPrimaryClip(clip);
                    }else a.startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_TEXT,message),"Bağlantıyı paylaş"));
                    return true;
                });return PENDING;
            default:throw new IllegalArgumentException("Geçersiz işlem.");
        }
    }
    void activityResult(int req,int code,Intent data) {
        if(req!=PICK && req!=SAVE)return;
        int id=req==PICK?pickerId:saveId;
        if(code!=Activity.RESULT_OK || data==null || data.getData()==null){a.reply(id,null,null);return;}
        Uri uri=data.getData();
        if(!"content".equals(uri.getScheme())){a.reply(id,null,"Geçersiz dosya seçimi.");return;}
        a.worker.execute(()->{
            try{
                if(req==PICK){
                    String title="Dosya";long size=-1;
                    try(Cursor c=a.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){
                        if(c!=null && c.moveToFirst()){if(!c.isNull(0))title=c.getString(0);if(!c.isNull(1))size=c.getLong(1);}
                    }
                    if(size==0 || size>LanBridge.MAX)throw new IllegalArgumentException("Boş olmayan, en fazla 32 MB bir dosya seç.");
                    selection=uri;name=title;selectedSize=size<0?-1:(int)size;
                    a.reply(id,new JSONObject().put("name",name).put("size",size),null);
                }else{
                    try(OutputStream out=a.getContentResolver().openOutputStream(uri,"w")){out.write(last.bytes);}
                    a.reply(id,true,null);
                }
            }catch(Exception e){a.fail(id,e);}
        });
    }
    boolean hasShares(){return server.active();}
    void close(){server.close();last=null;}
}
