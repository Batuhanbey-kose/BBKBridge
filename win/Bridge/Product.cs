using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace BBK;

internal sealed class Product(Form owner) : IDisposable
{
    internal const string Name = "Bridge";
    private readonly LanBridge bridge = new(Desktop.Asset("viewer.html"));
    private string? chosen;
    private Received? dropped;
    private Received? dropping;
    private int offset;
    private Received? incoming;
    internal bool HasShares => bridge.HasShares;
    private static string FileLabel(string name)
    {
        var safe=Regex.Replace(Path.GetFileName(name),@"[<>:""/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]","_").Trim(' ','.');
        if(safe.Length is 0 or >200) return "BBK-dosya.bin";
        if (Regex.IsMatch(safe,@"^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)",RegexOptions.IgnoreCase)) safe="_"+safe;
        if (Regex.IsMatch(safe,@"\.(?:exe|bat|com|cmd|lnk|url|hta|scr|reg|msi|vbs|js|jse|wsf|ps1|pif|cpl|chm|scf)$",RegexOptions.IgnoreCase)) safe+=".bin";
        return safe;
    }

    internal async Task<object?> Handle(string method,JsonElement args)
    {
        string Str(string key)=>args.GetProperty(key).GetString()!;
        switch(method) {
            case "init": return new {platform="win", label=Environment.MachineName, addresses=LanBridge.Addresses()};
            case "pick":
                using(var picker=new OpenFileDialog {CheckFileExists=true,Title="Paylaşılacak dosyayı seç",DereferenceLinks=false}) {
                    if(picker.ShowDialog(owner)!=DialogResult.OK)return null;
                    var info=new FileInfo(picker.FileName);
                    if(info.Length is <=0 or >LanBridge.Max) throw new InvalidOperationException("Boş olmayan, en fazla 32 MB bir dosya seç.");
                    dropped=null;dropping=null;chosen=info.FullName;
                    return new {name=info.Name,size=info.Length};
                }
            case "unpick": chosen=null;dropped=null;dropping=null;return true;
            case "dropBegin":
                var length=args.GetProperty("size").GetInt32();
                if(length is <1 or >LanBridge.Max || Str("name").Length is 0 or >255)
                    throw new InvalidOperationException("Dosya boyutu veya adı geçersiz.");
                dropping=new Received("file",Str("name"),new byte[length]);offset=0;return true;
            case "dropData":
                if(dropping==null || !Convert.TryFromBase64String(Str("data"),dropping.Data.AsSpan(offset),out int n))
                    throw new InvalidOperationException("Dosya okunamadı.");
                offset+=n;return true;
            case "dropEnd":
                if(dropping==null || offset!=dropping.Data.Length) throw new InvalidOperationException("Dosya eksik.");
                chosen=null;dropped=dropping;dropping=null;
                return new {name=dropped.Name,size=dropped.Data.Length};
            case "create":
                var type=Str("type");var pin=Str("pin");var ip=Str("ip");
                var start=args.GetProperty("start").GetInt64();var ttl=args.GetProperty("ttl").GetInt32();
                var until=args.GetProperty("until").GetInt64();var limit=args.GetProperty("limit").GetInt32();
                string? source=chosen;
                string text=Str("text");
                var drop=dropped;
                if (type=="file" && source==null && drop==null)throw new InvalidOperationException("Önce dosya seç.");
                if (text.Length>60000)throw new InvalidOperationException("Metin çok uzun.");
                var result=await Task.Run(()=>{
                    if (type=="file" && drop!=null)return bridge.Create(ip,type,drop.Name,drop.Data,pin,start,ttl,until,limit);
                    byte[] data;
                    if (type=="file") {
                        using var f=File.OpenRead(source!);
                        if(f.Length is <1 or >LanBridge.Max)throw new InvalidOperationException("Dosya boyutu 32 MB sınırını aşıyor.");
                        data=new byte[(int)f.Length];f.ReadExactly(data);
                    } else data=Encoding.UTF8.GetBytes(text);
                    return bridge.Create(ip,type,type=="file"?Path.GetFileName(source!):"Metin",data,pin,start,ttl,until,limit);
                });
                chosen=null;dropped=null;dropping=null;
                return result;
            case "list": return bridge.List();
            case "revoke": bridge.Revoke(Str("id")); return true;
            case "clear": bridge.Clear(); return true;
            case "load":
                incoming=await LanBridge.Receive(Str("url"),Str("pin"));
                return new {type=incoming.Type,name=FileLabel(incoming.Name),size=incoming.Data.Length,
                    text=incoming.Type=="text"?Encoding.UTF8.GetString(incoming.Data):""};
            case "forget": incoming=null;return true;
            case "save":
                var item=incoming;
                if(item==null || item.Type!="file")throw new InvalidOperationException("Alınmış dosya yok.");
                using(var save=new SaveFileDialog{FileName=FileLabel(item.Name),Title="Dosyayı kaydet",OverwritePrompt=true,AddExtension=false}) {
                    if(save.ShowDialog(owner)!=DialogResult.OK) return false;
                    await File.WriteAllBytesAsync(save.FileName,item.Data);return true;
                }
            default: throw new InvalidOperationException("Desteklenmeyen işlem.");
        }
    }
    public void Dispose() {bridge.Dispose();incoming=null;}
}
