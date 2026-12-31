using System.Text;
using System.Text.Json;
using BBK;

Console.InputEncoding = new UTF8Encoding(false);
Console.OutputEncoding = new UTF8Encoding(false);
using var bridge=new LanBridge(File.ReadAllBytes("out/Bridge/viewer.html"));
while(Console.ReadLine() is string line){
    try{
        using var json=JsonDocument.Parse(line);
        var obj=json.RootElement;
        var argsIn=obj.GetProperty("args");
        string S(string k)=>argsIn.GetProperty(k).GetString()!;
        object result;
        switch(obj.GetProperty("method").GetString()){
            case "create":
                result=bridge.Create("127.0.0.1",S("type"),S("name"),Convert.FromBase64String(S("data")),S("pin"),
                    argsIn.GetProperty("start").GetInt64(),argsIn.GetProperty("ttl").GetInt32(),
                    argsIn.GetProperty("until").GetInt64(),argsIn.GetProperty("limit").GetInt32());break;
            case "load":
                var item=await LanBridge.Receive(S("url"),S("pin"));
                result=new {type=item.Type,name=item.Name,data=Convert.ToBase64String(item.Data)};break;
            case "list":result=bridge.List();break;
            case "revoke":bridge.Revoke(S("id"));result=true;break;
            case "clear":bridge.Clear();result=true;break;
            default:throw new InvalidDataException();
        }
        Console.WriteLine(JsonSerializer.Serialize(new {result}));
    }catch(Exception ex){Console.WriteLine(JsonSerializer.Serialize(new {error=ex.Message}));}
}
