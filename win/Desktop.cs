using System.Reflection;
using System.Text;
using System.Text.Json;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace BBK;

internal static class Desktop
{
    internal static byte[] Asset(string name)
    {
        using var input = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)!;
        using var output = new MemoryStream();
        input.CopyTo(output);
        return output.ToArray();
    }

    [STAThread]
    private static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new Window());
    }
}

internal sealed class Window : Form
{
    private const string Origin = "https://app.bbk.invalid/";
    private readonly WebView2 web = new() {
        Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(16, 20, 30),
#if BRIDGE
        AllowExternalDrop = true
#else
        AllowExternalDrop = false
#endif
    };
    private readonly Product product;
    private readonly byte[] html = Desktop.Asset("app.html");
    private readonly string folder;
    private bool closed;
    internal Window()
    {
        Text = "BBK " + Product.Name;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        MinimumSize = new Size(440, 560);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen!.WorkingArea;
        Size = new Size(Math.Min(1230, area.Width - 24), Math.Min(860, area.Height - 24));
        folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BBK", Product.Name, "WebView");
        product = new Product(this);
        Controls.Add(web);
        Shown += OnShown;
        FormClosing += (_, e) => {
            if (e.CloseReason == CloseReason.UserClosing && product.HasShares &&
                MessageBox.Show(this, "Kapatırsan açık ve planlı bağlantılar geçersiz olacak. Kapatılsın mı?",
                    Text, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                e.Cancel = true;
        };
        FormClosed += (_, _) => { closed = true; product.Dispose(); web.Dispose(); };
    }

    private async void OnShown(object? sender, EventArgs e)
    {
        try {
            var env = await CoreWebView2Environment.CreateAsync(null, folder);
            if (closed) return;
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.NavigationStarting += (_, a) => { if (a.Uri != Origin) a.Cancel = true; };
            core.NewWindowRequested += (_, a) => { a.Handled = true; };
            core.DownloadStarting += (_, a) => { a.Cancel = true; };
            core.PermissionRequested += (_, a) => {
                a.State = CoreWebView2PermissionState.Deny;
#if BRIDGE
                if (a.Uri == Origin && a.PermissionKind == CoreWebView2PermissionKind.Camera &&
                    MessageBox.Show(this, "QR kodu okumak için kamerayı açmak istiyor musun?", Text,
                        MessageBoxButtons.YesNo, MessageBoxIcon.Question) == DialogResult.Yes)
                    a.State = CoreWebView2PermissionState.Allow;
#endif
            };
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += (_, a) => {
                bool ok = a.Request.Uri == Origin && a.Request.Method == "GET";
                a.Response = env.CreateWebResourceResponse(ok ? new MemoryStream(html, false) : Stream.Null,
                    ok ? 200 : 403, ok ? "OK" : "Denied",
                    "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            };
            core.WebMessageReceived += OnMessage;
            core.Navigate(Origin);
        } catch (Exception ex) {
            if (closed) return;
            MessageBox.Show(this, "Pencere açılamadı. Microsoft Edge WebView2 Runtime kurulu olmalı.\n" + ex.Message, Text);
            Close();
        }
    }

    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs ev)
    {
        if (closed || ev.Source != Origin) return;
        int id = 0;
        try {
            var raw = ev.TryGetWebMessageAsString();
            if (raw.Length > 400000) return;
            using var json = JsonDocument.Parse(raw);
            var msg = json.RootElement;
            id = msg.GetProperty("id").GetInt32();
            var arg = msg.GetProperty("args");
            string method = msg.GetProperty("method").GetString()!;
            object? result;
#if BRIDGE
            if (method == "copy") {
                Clipboard.SetText(arg.GetProperty("text").GetString()!);
                result = true;
            } else if (method == "paste") {
                var paste = Clipboard.ContainsText() ? Clipboard.GetText() : "";
                if (paste.Length > 60000) throw new InvalidOperationException("Panodaki metin çok uzun. Dosya olarak gönder.");
                result = paste;
            } else
#endif
            result = await product.Handle(method, arg);
            if (!closed) web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, result }));
        } catch (Exception ex) {
            if (closed) return;
            string error = ex switch {
                InvalidOperationException => ex.Message,
                UnauthorizedAccessException => "Bu işlem için erişim izni verilmedi.",
                IOException => "Dosya açılamadı. Kullanımda olmadığından emin ol.",
                _ => "İşlem tamamlanamadı. Bağlantıyı ve izinleri kontrol et."
            };
            web.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, error }));
        }
    }
}
