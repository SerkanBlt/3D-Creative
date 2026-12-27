using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace DairePlanlayici.Desktop;

public partial class MainWindow : Window
{
    // The host and the data folder keep the original name. They hold the catalog and settings of existing users.
    private const string Host = "daireplanlayici.local";
    private const string Filter = "Proje JSON (*.json)|*.json";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private readonly Dictionary<int, string> paths = new();
    private int nextTarget;
    private WindowState priorWindowState;
    private WindowStyle priorWindowStyle;

    public MainWindow()
    {
        InitializeComponent();
    }

    private static bool IsLocal(string address) =>
        Uri.TryCreate(address, UriKind.Absolute, out var uri) &&
        uri.Scheme == "https" && uri.Host == Host && uri.IsDefaultPort;

    // Licence and source pages of the model library open in the default browser. Other addresses stay blocked.
    private static readonly HashSet<string> CreditHosts =
        ["creativecommons.org", "amazon-berkeley-objects.s3.amazonaws.com", "research.google", "huggingface.co", "polyhaven.com",
         "sketchfab.com", "poly.pizza", "kenney.nl"];

    private static void OpenCreditLink(string address)
    {
        if (Uri.TryCreate(address, UriKind.Absolute, out var uri) && CreditHosts.Contains(uri.Host)) OpenInBrowser(uri);
    }

    private static void OpenInBrowser(Uri uri)
    {
        if (uri.Scheme != "https" || !uri.IsDefaultPort || uri.UserInfo != "") return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch (Exception) { /* No default browser is set. */ }
    }

    private async void InitializeBrowser(object sender, RoutedEventArgs args)
    {
        Loaded -= InitializeBrowser;
        try
        {
            var assets = Path.Combine(AppContext.BaseDirectory, "web");
            if (!File.Exists(Path.Combine(assets, "index.html")))
                throw new InvalidOperationException("Web çıktısı bulunamadı. Önce npm run build komutunu çalıştırın.");

            var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "SerkanBlt", "DairePlanlayici", "WebView2");
            var environment = await CoreWebView2Environment.CreateAsync(userDataFolder: data);
            await Browser.EnsureCoreWebView2Async(environment);
            var web = Browser.CoreWebView2;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.AreDefaultContextMenusEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.NavigationStarting += (_, e) => e.Cancel = !IsLocal(e.Uri);
            web.FrameNavigationStarting += (_, e) => e.Cancel = !IsLocal(e.Uri);
            web.NewWindowRequested += (_, e) =>
            {
                e.Handled = true;
                if (e.IsUserInitiated) OpenCreditLink(e.Uri);
            };
            web.WebMessageReceived += HandleRequest;
            web.ContainsFullScreenElementChanged += SetFullScreen;
            web.SetVirtualHostNameToFolderMapping(Host, assets, CoreWebView2HostResourceAccessKind.Deny);
            await web.AddScriptToExecuteOnDocumentCreatedAsync("Object.defineProperty(window, 'daireDesktop', { value: true });");
            web.Navigate($"https://{Host}/index.html");
        }
        catch (Exception error)
        {
            // The browser surface would cover this message.
            Browser.Visibility = Visibility.Collapsed;
            StartupErrorText.Text = error switch
            {
                WebView2RuntimeNotFoundException => "Microsoft Edge WebView2 bileşeni bulunamadı. Bileşeni kurup yeniden deneyin.",
                InvalidOperationException => error.Message,
                _ => "Uygulama dosyaları yüklenemedi. Bilgisayarı yeniden başlatıp tekrar deneyin.",
            };
            StartupError.Visibility = Visibility.Visible;
        }
    }

    private void CloseWindow(object sender, RoutedEventArgs args) => Close();

    private void SetFullScreen(object? sender, object args)
    {
        if (Browser.CoreWebView2.ContainsFullScreenElement)
        {
            HideSitePanel();
            priorWindowState = WindowState;
            priorWindowStyle = WindowStyle;
            WindowStyle = WindowStyle.None;
            WindowState = WindowState.Maximized;
        }
        else
        {
            WindowStyle = priorWindowStyle;
            WindowState = priorWindowState;
        }
    }

    private async void HandleRequest(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsLocal(e.Source)) return;
        Request? request;
        try { request = JsonSerializer.Deserialize<Request>(e.WebMessageAsJson, Json); }
        catch (JsonException) { return; }
        if (request is null || request.RequestId <= 0) return;

        object? result = null;
        string? error = null;
        try
        {
            switch (request.Command)
            {
                case "pick_project":
                    var open = new OpenFileDialog { Filter = Filter, DefaultExt = ".json", CheckFileExists = true };
                    if (open.ShowDialog(this) == true)
                    {
                        RequireJson(open.FileName);
                        var contents = await File.ReadAllTextAsync(open.FileName);
                        result = new { target = Remember(open.FileName), contents };
                    }
                    break;
                case "pick_save_target":
                    var save = new SaveFileDialog
                    {
                        Filter = Filter, DefaultExt = ".json", AddExtension = true, OverwritePrompt = true,
                        FileName = Path.GetFileName(request.SuggestedName ?? "Yeni proje-v7.json"),
                    };
                    if (save.ShowDialog(this) == true)
                    {
                        RequireJson(save.FileName);
                        result = Remember(save.FileName);
                    }
                    break;
                case "write_project":
                    if (request.Id is not int id || !paths.TryGetValue(id, out var path) || request.Contents is null)
                        throw new InvalidOperationException("Proje dosyası yeniden seçilmeli.");
                    await WriteProject(path, request.Contents);
                    break;
                case "release_project":
                    if (request.Id is int released) paths.Remove(released);
                    break;
                case "open_model_site":
                    await OpenModelSite(request.Url);
                    break;
                default:
                    throw new InvalidOperationException("Desteklenmeyen dosya işlemi.");
            }
        }
        catch (InvalidOperationException cause) { error = cause.Message; }
        catch (UnauthorizedAccessException) { error = "Bu dosyaya erişim izni yok."; }
        catch (IOException) { error = "Dosya kullanımda veya diske ulaşılamıyor."; }
        catch (Exception) { error = "Dosya işlemi tamamlanamadı."; }

        if (Browser.CoreWebView2 is { } web && IsLocal(web.Source))
            web.PostWebMessageAsJson(JsonSerializer.Serialize(new { request.RequestId, result, error }, Json));
    }

    private object Remember(string path)
    {
        var id = ++nextTarget;
        paths.Add(id, path);
        return new { id, name = Path.GetFileName(path) };
    }

    private static void RequireJson(string path)
    {
        if (!string.Equals(Path.GetExtension(path), ".json", StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Bir JSON proje dosyası seçin.");
    }

    private static async Task WriteProject(string path, string contents)
    {
        var temporary = Path.Combine(Path.GetDirectoryName(path)!, $".daire-{Guid.NewGuid():N}.tmp");
        try
        {
            await File.WriteAllTextAsync(temporary, contents);
            File.Move(temporary, path, overwrite: true);
        }
        finally { File.Delete(temporary); }
    }

    private sealed record Request(int RequestId, string Command, int? Id, string? Contents, string? SuggestedName, string? Url);
}
