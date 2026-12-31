package com.bbk.duo;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import org.json.*;

public class Interop {
    public static void main(String[] ignored)throws Exception {
        LanBridge bridge=new LanBridge(Files.readAllBytes(Paths.get("out/Bridge/viewer.html")));
        BufferedReader stdin=new BufferedReader(new InputStreamReader(System.in,StandardCharsets.UTF_8));
        PrintWriter out=new PrintWriter(new OutputStreamWriter(System.out,StandardCharsets.UTF_8),true);
        String line;
        try{
            while((line=stdin.readLine())!=null){
                JSONObject reply=new JSONObject();
                try{
                    JSONObject msg=new JSONObject(line),args=msg.getJSONObject("args");
                    Object r;
                    switch(msg.getString("method")){
                        case "create":args.put("ip","127.0.0.1");
                            r=bridge.create(args,args.getString("name"),Base64.getDecoder().decode(args.getString("data")));break;
                        case "load":LanBridge.Received item=LanBridge.receive(args.getString("url"),args.getString("pin"));
                            r=new JSONObject().put("name",item.name).put("type",item.type).put("data",Base64.getEncoder().encodeToString(item.bytes));break;
                        case "list":r=bridge.list();break;
                        case "clear":bridge.clear();r=true;break;
                        case "revoke":bridge.revoke(args.getString("id"));r=true;break;
                        default:throw new IllegalArgumentException();
                    }
                    reply.put("result",r);
                }catch(Exception e){reply.put("error",e.toString());}
                out.println(reply);
            }
        }finally{bridge.close();}
    }
}
