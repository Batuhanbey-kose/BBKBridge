package com.bbk.duo;

import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.regex.*;
import javax.crypto.*;
import javax.crypto.spec.*;

final class LanBridge {
    static final int MAX=32*1024*1024;
    private static final long WEEK=604800000L;
    private static final Pattern REQ=Pattern.compile("POST /v1/get/([A-Za-z0-9_-]{43}) HTTP/1\\.[01]");
    private static final Pattern LINK=Pattern.compile("http://([0-9]{1,3}(?:\\.[0-9]{1,3}){3}):([1-9][0-9]{3,4})/#bbk1=([A-Za-z0-9_-]{43})(\\.p)?");
    private final SecureRandom random=new SecureRandom();
    private final List<Entry> history=new ArrayList<>();
    private final ExecutorService workers=Executors.newFixedThreadPool(6);
    private final Semaphore capacity=new Semaphore(8);
    private final Set<Socket> clients=Collections.newSetFromMap(new ConcurrentHashMap<Socket,Boolean>());
    private final ScheduledThreadPoolExecutor deadlines=new ScheduledThreadPoolExecutor(1);
    private final Map<String,Failures> attempts=new LinkedHashMap<>();
    private static final class Failures {long until;int count;}
    private final byte[] viewer;
    private ServerSocket listener;
    private boolean closed=false;
    LanBridge(byte[] viewer){this.viewer=viewer;deadlines.setRemoveOnCancelPolicy(true);}

    static final class Received {
        String type,name;
        byte[] bytes;
    }
    private static final class Entry {
        String id,lookup,url,type,name,status;
        byte[] data;
        int size,limit,used;
        long start,end;
        boolean pin;
        void finish(String reason){status=reason;url="";lookup="";data=null;}
        JSONObject describe() throws JSONException {
            return new JSONObject().put("id",id).put("name",name).put("type",type).put("size",size)
                .put("url",url).put("status",status).put("pin",pin).put("limit",limit).put("used",used)
                .put("start",start).put("end",end);
        }
    }
    static boolean local(InetAddress ip) {
        return ip instanceof Inet4Address && (ip.isSiteLocalAddress() || "127.0.0.1".equals(ip.getHostAddress()));
    }
    static Map<String,String> addresses(){
        Map<String,String> map=new LinkedHashMap<>();
        try {
            List<NetworkInterface> nics=Collections.list(NetworkInterface.getNetworkInterfaces());
            nics.sort(Comparator.comparingInt(n->n.getName().startsWith("wlan")?0:n.getName().startsWith("eth")?1:2));
            for(NetworkInterface n:nics){
                if(!n.isUp()||n.isLoopback()||n.getName().startsWith("rmnet"))continue;
                for(InetAddress a:Collections.list(n.getInetAddresses())) if(local(a))
                    map.put(a.getHostAddress(),n.getName().startsWith("wlan")?"Wi-Fi":n.getName());
            }
        }catch(Exception ignored){}
        map.put("127.0.0.1","Yalnızca bu cihaz");return map;
    }
    private byte[] bytes(int n){byte[] data=new byte[n]; random.nextBytes(data);return data;}
    private static String enc(byte[] bytes){return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);}
    private static String lookup(String secret,String pin) throws GeneralSecurityException {
        return enc(MessageDigest.getInstance("SHA-256").digest(("bbk1|"+secret+"|"+pin).getBytes(StandardCharsets.UTF_8)));
    }
    private byte[] seal(byte[] key,String type,String name,byte[] data)throws Exception {
        byte[] meta=new JSONObject().put("type",type).put("name",name).toString().getBytes(StandardCharsets.UTF_8);
        byte[] plain=ByteBuffer.allocate(data.length+4+meta.length).putInt(meta.length).put(meta).put(data).array();
        byte[] nonce=bytes(12);
        Cipher aes=Cipher.getInstance("AES/GCM/NoPadding");
        aes.init(Cipher.ENCRYPT_MODE,new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,nonce));
        byte[] result=new byte[28+plain.length];System.arraycopy(nonce,0,result,0,12);
        aes.doFinal(plain,0,plain.length,result,12);
        Arrays.fill(plain,(byte)0);
        return result;
    }
    private void refresh(){
        long now=System.currentTimeMillis();
        for(Entry e:history)if(e.data!=null){
            if(now>=e.end)e.finish("expired");
            else e.status=now<e.start?"pending":"open";
        }
        for(int i=history.size()-1;i>=0&&history.size()>40;i--)if(history.get(i).data==null)history.remove(i);
    }
    synchronized JSONArray list()throws JSONException{refresh();JSONArray out=new JSONArray();for(Entry e:history)out.put(e.describe());return out;}
    synchronized boolean active(){refresh();for(Entry e:history)if(e.data!=null)return true;return false;}
    synchronized void clear(){refresh();history.removeIf(e->e.data==null);}
    synchronized void revoke(String id){refresh();for(Entry e:history)if(e.id.equals(id)&&e.data!=null)e.finish("revoked");}
    JSONObject create(JSONObject args,String name,byte[] data)throws Exception {
        String ip=args.getString("ip"),type=args.getString("type"),pin=args.getString("pin");
        long now=System.currentTimeMillis();long start=Math.max(now,args.getLong("start"));long end=args.getLong("until");
        if(end==0)end=start+args.getInt("ttl")*60000L;
        int limit=args.getInt("limit");
        if(start>now+WEEK || end<=start || end>start+WEEK || limit<0 || limit>100 || data.length==0 ||
           data.length>MAX || name.length()>255 || !(type.equals("file")||type.equals("text")) || !pin.matches("(?:[0-9]{4,8})?"))
            throw new IllegalArgumentException("Tarih, PIN, dosya boyutu veya açılış sınırı geçersiz.");
        if(!addresses().containsKey(ip))throw new IllegalArgumentException("Ağ değişti. Ağ listesini yenile.");
        byte[] key=bytes(32);String secret=enc(key);
        Entry e=new Entry(); e.name=name;e.type=type;e.size=data.length;e.start=start;e.end=end;e.limit=limit;
        e.id=enc(bytes(12));e.pin=!pin.isEmpty();e.lookup=lookup(secret,pin);
        synchronized(this){
            refresh();
            long total=data.length;int active=0;
            for(Entry f:history)if(f.data!=null){active++;total+=f.size;}
            if(active>=12||total>MAX*2)throw new IllegalArgumentException("En çok 12 açık bağlantı ve toplam 64 MB. Eski bir bağlantıyı kapat.");
        }
        e.data=seal(key,type,name,data);
        synchronized(this){
            if(closed)throw new IOException();
            if(listener!=null && !listener.getInetAddress().getHostAddress().equals(ip)){
                if(active())throw new IllegalArgumentException("Ağ değiştirmek için etkin bağlantıları kapat.");
                listener.close();listener=null;
            }
            if(listener==null){
                ServerSocket srv=new ServerSocket(0,16,InetAddress.getByName(ip));
                listener=srv;
                new Thread(()->accept(srv),"Bridge-LAN").start();
            }
            e.url="http://"+ip+":"+listener.getLocalPort()+"/#bbk1="+secret+(e.pin?".p":"");
            e.status=start>System.currentTimeMillis()?"pending":"open";
            history.add(0,e);return e.describe();
        }
    }
    private static class Response {
        int code;byte[] data;
        Response(int c,byte[] b){code=c;data=b;}
    }
    private synchronized Response take(String id,String peer) throws JSONException {
        refresh();
        long now=System.nanoTime();
        attempts.values().removeIf(v->v.until<=now);
        Failures missed=attempts.get(peer);
        if(missed!=null&&missed.count>=16)return new Response(429,new byte[0]);
        for(Entry e:history)if(e.data!=null && e.lookup.equals(id)){
            if(System.currentTimeMillis()<e.start)
                return new Response(425,new JSONObject().put("start",e.start).toString().getBytes(StandardCharsets.UTF_8));
            Response response=new Response(200,e.data);
            if(++e.used>=e.limit && e.limit!=0)e.finish("used");
            return response;
        }
        if(missed==null && attempts.size()<256){
            missed=new Failures();missed.until=now+60000000000L;attempts.put(peer,missed);
        }
        if(missed!=null)missed.count++;
        return new Response(410,new byte[0]);
    }
    private void accept(ServerSocket server) {
        while(!server.isClosed())try{
            Socket client=server.accept();
            if(!capacity.tryAcquire()){client.close();continue;}
            clients.add(client);
            try {workers.execute(()->{
                ScheduledFuture<?> timeout=null;
                try{
                    timeout=deadlines.schedule(()->{try{client.close();}catch(IOException ignored){}},2,TimeUnit.MINUTES);
                    serve(client);
                }catch(RejectedExecutionException stopped){try{client.close();}catch(IOException ignored){}}
                finally{if(timeout!=null)timeout.cancel(false);clients.remove(client);capacity.release();}
            });}
            catch(RejectedExecutionException stopped){clients.remove(client);capacity.release();client.close();break;}
        }catch(IOException disconnected){break;}
    }
    private void serve(Socket conn) {
        try(Socket s=conn){
            if(!local(s.getInetAddress()))return;
            s.setSoTimeout(5000);
            InputStream io=new BufferedInputStream(s.getInputStream());
            StringBuilder header=new StringBuilder();
            long end=System.nanoTime()+5000000000L;
            while(header.length()<8192 && System.nanoTime()<end){
                int c=io.read();if(c<0)return;
                header.append((char)c);
                if(c==10 && header.length()>=4 && header.substring(header.length()-4).equals("\r\n\r\n"))break;
            }
            if(!header.toString().endsWith("\r\n\r\n"))return;
            String[] lines=header.toString().split("\r\n");
            int hostCount=0;boolean flag=false;
            String local=s.getLocalAddress().getHostAddress()+":"+s.getLocalPort();
            for(String line:lines){
                if(line.regionMatches(true,0,"Host:",0,5)){
                    if(!local.equals(line.substring(5).trim()))return;
                    hostCount++;
                }
                if(line.equalsIgnoreCase("X-BBK: 1"))flag=true;
            }
            if(hostCount!=1)return;
            Response r=new Response(404,new byte[0]);String mime="application/json";
            Matcher match=REQ.matcher(lines[0]);
            if("GET / HTTP/1.1".equals(lines[0])||"GET / HTTP/1.0".equals(lines[0])){
                r=new Response(200,viewer);mime="text/html; charset=utf-8";
            }else if(flag && match.matches()){
                r=take(match.group(1),s.getInetAddress().getHostAddress());if(r.code==200)mime="application/octet-stream";
            }
            String head="HTTP/1.1 "+r.code+(r.code==200?" OK":" Unavailable")+"\r\nContent-Type: "+mime+
                "\r\nContent-Length: "+r.data.length+"\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n"+
                "X-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n";
            OutputStream out=s.getOutputStream();out.write(head.getBytes(StandardCharsets.US_ASCII));out.write(r.data);out.flush();
        }catch(Exception ignored){}
    }
    static byte[] read(InputStream input,int max,int expected)throws IOException{
        try(InputStream in=input;ByteArrayOutputStream output=new ByteArrayOutputStream()){
            if(in==null)throw new IOException();
            if(expected>max)throw new IllegalArgumentException("Dosya 32 MB sınırını aşıyor.");
            if(expected>=0){
                byte[] data=new byte[expected];
                new DataInputStream(in).readFully(data);
                if(in.read()!=-1)throw new IllegalArgumentException("Dosya boyutu değişti. Yeniden seç.");
                return data;
            }
            byte[] block=new byte[32768];int n;
            while((n=in.read(block))!=-1){
                if(n>max-output.size())throw new IllegalArgumentException("Dosya 32 MB sınırını aşıyor.");
                output.write(block,0,n);
            }
            return output.toByteArray();
        }
    }
    static Received receive(String url,String pin)throws Exception {
        Matcher m=LINK.matcher(url);
        if(!m.matches())throw new IllegalArgumentException("Geçersiz BBK bağlantısı.");
        String host=m.group(1);int port=Integer.parseInt(m.group(2));
        for(String segment:host.split("\\."))if(Integer.parseInt(segment)>255)throw new IllegalArgumentException("Geçersiz adres.");
        InetAddress ip=InetAddress.getByName(host);
        if(!local(ip)||!host.equals(ip.getHostAddress())||port<1024||port>65535)throw new IllegalArgumentException("Yerel ağ adresi gerekli.");
        String secret=m.group(3);
        URL target=new URL("http",host,port,"/v1/get/"+lookup(secret,pin));
        HttpURLConnection h=(HttpURLConnection)target.openConnection(Proxy.NO_PROXY);
        byte[] wire;
        try{
            h.setInstanceFollowRedirects(false);h.setUseCaches(false);h.setConnectTimeout(8000);h.setReadTimeout(90000);
            h.setRequestMethod("POST");h.setRequestProperty("X-BBK","1");h.setDoOutput(true);h.setFixedLengthStreamingMode(0);
            h.getOutputStream().close();
            int code=h.getResponseCode();
            if(code==425)throw new IllegalArgumentException("Bu bağlantının başlangıç saati henüz gelmedi.");
            if(code==429)throw new IllegalArgumentException("Çok fazla hatalı deneme. Bir dakika sonra tekrar dene.");
            if(code!=200)throw new IllegalArgumentException("PIN hatalı veya bağlantı artık geçerli değil.");
            long size=h.getContentLengthLong();
            if(size<34||size>MAX+4096)throw new IOException();
            wire=read(h.getInputStream(),MAX+4096,(int)size);
        }catch(IOException err){throw new IllegalArgumentException("Göndericiye ulaşılamadı. Aynı ağa bağlı olduğunuzu ve Bridge’in açık olduğunu kontrol et.");}
        finally{h.disconnect();}
        try{
            Cipher aes=Cipher.getInstance("AES/GCM/NoPadding");
            aes.init(Cipher.DECRYPT_MODE,new SecretKeySpec(Base64.getUrlDecoder().decode(secret),"AES"),new GCMParameterSpec(128,wire,0,12));
            byte[] plain=aes.doFinal(wire,12,wire.length-12);
            int n=ByteBuffer.wrap(plain).getInt();
            if(n<1||n>3072||n+4>plain.length)throw new IOException();
            JSONObject meta=new JSONObject(new String(plain,4,n,StandardCharsets.UTF_8));
            Received item=new Received();item.type=meta.getString("type");item.name=meta.getString("name");
            if(!("file".equals(item.type)||("text".equals(item.type)&&plain.length<270000)))throw new IOException();
            item.bytes=Arrays.copyOfRange(plain,4+n,plain.length);
            return item;
        }catch(Exception e){throw new IllegalArgumentException("İçerik doğrulanamadı. Dosya kaydedilmedi.");}
    }
    synchronized void close(){
        closed=true;history.clear();
        try{if(listener!=null)listener.close();}catch(IOException ignored){}
        for(Socket s:clients)try{s.close();}catch(IOException ignored){}
        workers.shutdownNow();deadlines.shutdownNow();
    }
}
