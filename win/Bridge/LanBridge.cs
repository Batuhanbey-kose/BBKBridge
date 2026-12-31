using System.Buffers.Binary;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace BBK;

internal sealed record Received(string Type, string Name, byte[] Data);
internal sealed record ShareInfo(string id, string type, string name, int size, string url, bool pin,
    long start, long end, int limit, int used, string status);

internal sealed class LanBridge(byte[] viewer) : IDisposable
{
    internal const int Max = 32 * 1024 * 1024;
    private const long Week = 604800000;
    private readonly object gate = new();
    private readonly List<Entry> history = [];
    private readonly Dictionary<IPAddress,(long until,int count)> attempts = new();
    private readonly CancellationTokenSource shutdown = new();
    private readonly SemaphoreSlim capacity = new(10);
    private TcpListener? listener;
    private bool closed;
    private sealed class Entry(string lookup, ShareInfo info, byte[] body)
    {
        internal string Lookup = lookup;
        internal ShareInfo Info = info;
        internal byte[]? Body = body;
        internal void Finish(string reason) { Body = null; Lookup = ""; Info = Info with { status = reason, url = "" }; }
    }

    internal static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
    private static bool Private(IPAddress address)
    {
        var b = address.GetAddressBytes();
        return b.Length == 4 && (b[0] == 10 || b[0] == 172 && b[1] is >=16 and <32 ||
            b[0] == 192 && b[1] == 168 || address.Equals(IPAddress.Loopback));
    }

    internal static Dictionary<string,string> Addresses()
    {
        var map = new Dictionary<string,string>();
        foreach (var adapter in NetworkInterface.GetAllNetworkInterfaces()
            .Where(x => x.OperationalStatus == OperationalStatus.Up && x.NetworkInterfaceType != NetworkInterfaceType.Loopback)
            .OrderBy(x => x.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ? 0 : x.GetIPProperties().GatewayAddresses.Count > 0 ? 1 : 2)) {
            foreach (var u in adapter.GetIPProperties().UnicastAddresses)
                if (Private(u.Address)) map.TryAdd(u.Address.ToString(),adapter.Name);
        }
        map["127.0.0.1"] = "Yalnızca bu cihaz";
        return map;
    }
    private static string Enc(byte[] data) => Convert.ToBase64String(data).TrimEnd('=').Replace('+','-').Replace('/','_');
    private static string Lookup(string secret, string pin) =>
        Enc(SHA256.HashData(Encoding.UTF8.GetBytes($"bbk1|{secret}|{pin}")));

    private static byte[] Seal(byte[] key, string type, string name, byte[] data)
    {
        var header = JsonSerializer.SerializeToUtf8Bytes(new { type, name });
        byte[] input = new byte[4 + header.Length + data.Length];
        BinaryPrimitives.WriteInt32BigEndian(input, header.Length);
        header.CopyTo(input,4); data.CopyTo(input,4+header.Length);
        byte[] wire = new byte[input.Length + 28];
        RandomNumberGenerator.Fill(wire.AsSpan(0,12));
        using var cipher = new AesGcm(key,16);
        cipher.Encrypt(wire.AsSpan(0,12),input,wire.AsSpan(12,input.Length),wire.AsSpan(12+input.Length));
        CryptographicOperations.ZeroMemory(input);
        return wire;
    }

    private void Refresh()
    {
        long now = Now;
        foreach (Entry item in history) {
            if (item.Body == null) continue;
            if (now >= item.Info.end) item.Finish("expired");
            else if (now >= item.Info.start && item.Info.status == "pending") item.Info = item.Info with {status="open"};
        }
        for (int i = history.Count - 1; i >= 0 && history.Count > 40; i--)
            if (history[i].Body == null) history.RemoveAt(i);
    }
    internal ShareInfo[] List()
    {
        lock(gate) {Refresh(); return history.Select(e => e.Info).ToArray();}
    }
    internal bool HasShares {get {lock(gate) {Refresh(); return history.Any(x=>x.Body!=null);}}}
    internal void Revoke(string id)
    {
        lock(gate) {
            Refresh();
            var item=history.Find(e=>e.Info.id==id);
            if (item?.Body!=null) item.Finish("revoked");
        }
    }
    internal void Clear()
    {
        lock(gate) {Refresh(); history.RemoveAll(x=>x.Body==null);}
    }

    internal ShareInfo Create(string ip, string type, string name, byte[] body, string pin, long start, int ttl, long until, int limit)
    {
        var now=Now;
        start = Math.Max(now,start);
        long end=until>0?until:start + ttl * 60000L;
        if (start>now+Week || end<=start || end>start+Week || limit is <0 or >100 ||
            body.Length is <1 or >Max || type is not ("file" or "text") || name.Length > 255 ||
            !Regex.IsMatch(pin,@"\A(?:[0-9]{4,8})?\z"))
            throw new InvalidOperationException("Tarih, PIN, dosya boyutu veya açılış sınırı geçersiz.");
        if (!Addresses().ContainsKey(ip)) throw new InvalidOperationException("Seçilen bağlantı artık yok. Ağ listesini yenile.");
        var key=RandomNumberGenerator.GetBytes(32);
        var secret=Enc(key);
        var wire=Seal(key,type,name,body);
        lock(gate) {
            if (closed) throw new InvalidOperationException("Uygulama kapatıldı.");
            Refresh();
            var live=history.Where(e=>e.Body!=null).ToArray();
            if (live.Length>=12 || live.Sum(e=>e.Info.size)+body.Length>2*Max)
                throw new InvalidOperationException("En çok 12 açık bağlantı ve toplam 64 MB. Eski bir bağlantıyı kapat.");
            if (listener!=null && ((IPEndPoint)listener.LocalEndpoint).Address.ToString()!=ip) {
                if (live.Length>0) throw new InvalidOperationException("Ağ değiştirmek için önce etkin bağlantıları kapat.");
                listener.Stop();listener=null;
            }
            if (listener==null) {
                var srv=new TcpListener(IPAddress.Parse(ip),0);
                try { srv.Start(20); } catch (SocketException) {srv.Stop();throw new InvalidOperationException("Bu ağda paylaşım başlatılamadı.");}
                listener=srv; _=Accept(srv);
            }
            var url=$"http://{listener.LocalEndpoint}/#bbk1={secret}"+(pin.Length!=0?".p":"");
            var info = new ShareInfo(Enc(RandomNumberGenerator.GetBytes(12)),type,name,body.Length,url,pin.Length!=0,start,end,limit,0,
                start>Now?"pending":"open");
            history.Insert(0,new Entry(Lookup(secret,pin),info,wire));
            return info;
        }
    }
    private (int code,byte[] data) Take(string lookup, IPAddress peer)
    {
        lock(gate) {
            Refresh();
            long now=Environment.TickCount64;
            foreach(var ip in attempts.Where(p=>p.Value.until<=now).Select(p=>p.Key).ToArray()) attempts.Remove(ip);
            bool seen=attempts.TryGetValue(peer,out var misses);
            if(seen && misses.count>=16)return (429,[]);
            var e=history.Find(x=>x.Lookup==lookup && x.Body!=null);
            if (e==null) {
                if(seen || attempts.Count<256) attempts[peer]=(seen?misses.until:now+60000,misses.count+1);
                return (410,[]);
            }
            if (Now < e.Info.start) return (425,JsonSerializer.SerializeToUtf8Bytes(new {e.Info.start}));
            var data=e.Body!;
            e.Info=e.Info with {used=e.Info.used+1};
            if(e.Info.limit>0 && e.Info.used>=e.Info.limit) e.Finish("used");
            return (200,data);
        }
    }
    private async Task Accept(TcpListener server)
    {
        try {
            while(true) {
                var client=await server.AcceptTcpClientAsync();
                if (!capacity.Wait(0)) {client.Dispose();continue;}
                _=Serve(client);
            }
        } catch (Exception e) when (e is SocketException or ObjectDisposedException or InvalidOperationException) {}
    }
    private async Task Serve(TcpClient client)
    {
        try {
            if(client.Client.RemoteEndPoint is not IPEndPoint peer || !Private(peer.Address)) return;
            string local=client.Client.LocalEndPoint!.ToString()!;
            using var io=client.GetStream();
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(shutdown.Token);
            deadline.CancelAfter(TimeSpan.FromSeconds(5));
            var buf=new byte[8192];int length=0;
            while(length<buf.Length) {
                int n=await io.ReadAsync(buf.AsMemory(length),deadline.Token);
                if(n==0)return;
                length+=n;
                if(buf.AsSpan(0,length).IndexOf("\r\n\r\n"u8)>=0)break;
            }
            var request=Encoding.ASCII.GetString(buf,0,length);
            var end=request.IndexOf("\r\n\r\n",StringComparison.Ordinal);
            if(end<0)return;
            var rows=request[..end].Split("\r\n");
            var hosts=rows.Where(x=>x.StartsWith("Host:",StringComparison.OrdinalIgnoreCase)).ToArray();
            if(hosts.Length!=1 || hosts[0][5..].Trim()!=local) return;
            int code=404;byte[] data=[];string mime="application/json";
            var action=Regex.Match(rows[0],@"^POST /v1/get/([a-zA-Z0-9_-]{43}) HTTP/1\.[01]$");
            if(rows[0]=="GET / HTTP/1.1" || rows[0]=="GET / HTTP/1.0") {
                code=200;data=viewer;mime="text/html; charset=utf-8";
            } else if(action.Success && rows.Any(x=>x.Equals("X-BBK: 1",StringComparison.OrdinalIgnoreCase))) {
                (code,data)=Take(action.Groups[1].Value,peer.Address);
                if(code==200) mime="application/octet-stream";
            }
            var headers=Encoding.ASCII.GetBytes($"HTTP/1.1 {code} {(code==200?"OK":"Unavailable")}\r\nContent-Type: {mime}\r\nContent-Length: {data.Length}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Frame-Options: DENY\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n");
            deadline.CancelAfter(TimeSpan.FromMinutes(2));
            await io.WriteAsync(headers,deadline.Token);
            await io.WriteAsync(data,deadline.Token);
        } catch (Exception e) when (e is IOException or SocketException or OperationCanceledException or ObjectDisposedException) {}
        finally {client.Dispose();capacity.Release();}
    }

    internal static async Task<Received> Receive(string url,string pin)
    {
        var parsed=Regex.Match(url,@"\Ahttp://(\d{1,3}(?:\.\d{1,3}){3}):([1-9]\d{3,4})/#bbk1=([a-zA-Z0-9_-]{43})(\.p)?\z");
        if (!parsed.Success || !IPAddress.TryParse(parsed.Groups[1].Value,out var ip) ||
            !Private(ip) || ip.ToString()!=parsed.Groups[1].Value || !int.TryParse(parsed.Groups[2].Value,out int port) ||
            port is <1024 or >65535) throw new InvalidOperationException("Geçersiz BBK bağlantısı.");
        var secret=parsed.Groups[3].Value;
        using var http=new HttpClient(new HttpClientHandler {UseProxy=false,AllowAutoRedirect=false,UseCookies=false}) {
            MaxResponseContentBufferSize=Max+4096, Timeout=TimeSpan.FromSeconds(100)
        };
        http.DefaultRequestHeaders.Add("X-BBK","1");
        try {
            using var response=await http.PostAsync($"http://{ip}:{port}/v1/get/{Lookup(secret,pin)}",new ByteArrayContent([]));
            if ((int)response.StatusCode==425) throw new InvalidOperationException("Bu bağlantının başlangıç saati henüz gelmedi.");
            if ((int)response.StatusCode==429) throw new InvalidOperationException("Çok fazla hatalı deneme. Bir dakika sonra tekrar dene.");
            if ((int)response.StatusCode!=200) throw new InvalidOperationException("PIN hatalı veya bağlantı artık geçerli değil.");
            var wire=await response.Content.ReadAsByteArrayAsync();
            if(wire.Length<34)throw new InvalidDataException();
            var key=Convert.FromBase64String(secret.Replace('-','+').Replace('_','/')+"=");
            using var cipher=new AesGcm(key,16);
            var plain=new byte[wire.Length-28];
            cipher.Decrypt(wire.AsSpan(0,12),wire.AsSpan(12,plain.Length),wire.AsSpan(12+plain.Length),plain);
            var n=BinaryPrimitives.ReadInt32BigEndian(plain);
            if(n<=0 || n>3072 || n+4>plain.Length)throw new InvalidDataException();
            using var meta=JsonDocument.Parse(plain.AsMemory(4,n));
            var type=meta.RootElement.GetProperty("type").GetString();
            if(type is not ("file" or "text") || type=="text" && plain.Length>270000)throw new InvalidDataException();
            var name=meta.RootElement.GetProperty("name").GetString() ?? "Dosya";
            return new Received(type, name, plain[(n+4)..]);
        } catch (Exception e) when(e is HttpRequestException or TaskCanceledException) {
            throw new InvalidOperationException("Göndericiye ulaşılamadı. Aynı ağa bağlı olduğunuzu ve Bridge’in açık olduğunu kontrol et.");
        } catch(Exception e) when (e is not InvalidOperationException) {
            throw new InvalidOperationException("İçerik doğrulanamadı. Dosya kaydedilmedi.");
        }
    }
    public void Dispose()
    {
        lock(gate) {closed=true;listener?.Stop();history.Clear();attempts.Clear();}
        shutdown.Cancel();
    }
}
