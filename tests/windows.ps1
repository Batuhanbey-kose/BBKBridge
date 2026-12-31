param([string] $Folder = 'out\release')
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
foreach($n in @('Bridge')){
    $path=(Resolve-Path "$Folder\BBK$n.exe").Path
    $app=Start-Process -FilePath $path -PassThru
    try {
        $ready=$app.WaitForInputIdle(15000)
        $until=[DateTime]::UtcNow.AddSeconds(18)
        $good=$false
        do {
            Start-Sleep -Milliseconds 450
            $app.Refresh()
            if($app.HasExited){throw "BBK $n exited with $($app.ExitCode)"}
            $handle=$app.MainWindowHandle
            if($handle -eq [IntPtr]::Zero){continue}
            $window=[Windows.Automation.AutomationElement]::FromHandle($handle)
            $items=$window.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)
            $labels=@(foreach($node in $items){try{$node.Current.Name}catch{}})
            $good=[bool]($labels -match 'PIN korumas')
        }while(!$good -and [DateTime]::UtcNow -lt $until)
        if(!$good){
            $messages=$labels|Where-Object {$_ -match 'WebView2|Exception|^Cannot |^Could not|Error|Hata|failed|Tamam|^0x[0-9A-F]+'}|Select-Object -First 5
            throw "BBK $n did not display its home page: UI nodes=$($items.Count); $messages"
        }
        "BBK $n - packaged application opened, WebView2 interface verified, $($items.Count) UI elements."
    }finally{
        if(!$app.HasExited){
            $null=$app.CloseMainWindow()
            if(!$app.WaitForExit(4000)){$app.Kill()}
        }
        $app.Dispose()
    }
}
