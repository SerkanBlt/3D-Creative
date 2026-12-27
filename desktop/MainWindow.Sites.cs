using System.IO;
using System.Text.Json;
using System.Windows;
using Microsoft.Web.WebView2.Core;

namespace DairePlanlayici.Desktop;

// Shows model sites beside the scene. Their pages cannot reach the app; only downloaded model files are handed over.
public partial class MainWindow
{
    private const long MaxDownload = 256L * 1024 * 1024;
    private static readonly HashSet<string> ModelTypes = new([".glb", ".gltf", ".obj", ".stl", ".zip"], StringComparer.OrdinalIgnoreCase);
    private readonly string downloads = Path.Combine(Path.GetTempPath(), "Frexi", Guid.NewGuid().ToString("N"));
    private readonly HashSet<CoreWebView2DownloadOperation> activeDownloads = [];
    private Task? siteBrowserReady;
    // The site being opened, until its page appears. A direct link to a file never shows a page.
    private string? opening;

    // The address comes from the site list of the app, which also holds the sites that the user added.
    private async Task OpenModelSite(string? address)
    {
        if (!Uri.TryCreate(address, UriKind.Absolute, out var uri) || uri.Scheme != "https" ||
            !uri.IsDefaultPort || uri.UserInfo != "" || uri.Host == Host)
            throw new InvalidOperationException("Bu site panelde açılamıyor.");
        SitePanel.Visibility = SiteSplitter.Visibility = Visibility.Visible;
        SiteColumn.MinWidth = 300;
        if (SiteColumn.Width.Value == 0) SiteColumn.Width = new GridLength(1, GridUnitType.Star);
        SiteStatus.Text = "Modeli GLB, glTF veya ZIP olarak indirin. Sahneye kendiliğinden eklenir.";
        try
        {
            await (siteBrowserReady ??= InitializeSiteBrowser());
        }
        catch (Exception)
        {
            siteBrowserReady = null;
            HideSitePanel();
            throw new InvalidOperationException("Site paneli açılamadı.");
        }
        opening = uri.AbsoluteUri;
        SiteBrowser.CoreWebView2.Navigate(opening);
    }

    private async Task InitializeSiteBrowser()
    {
        var environment = Browser.CoreWebView2.Environment;
        var options = environment.CreateCoreWebView2ControllerOptions();
        // Sites keep their own cookies and storage, apart from the app's.
        options.ProfileName = "ModelSiteleri";
        await SiteBrowser.EnsureCoreWebView2Async(environment, options);
        var web = SiteBrowser.CoreWebView2;
        web.Settings.AreHostObjectsAllowed = false;
        web.Settings.IsWebMessageEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.IsPasswordAutosaveEnabled = false;
        web.Settings.IsGeneralAutofillEnabled = false;
        web.NavigationStarting += (_, e) => e.Cancel = !IsWebPage(e.Uri);
        web.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        web.LaunchingExternalUriScheme += (_, e) => e.Cancel = true;
        web.SourceChanged += (_, _) =>
        {
            opening = null;
            SiteAddress.Text = Uri.TryCreate(web.Source, UriKind.Absolute, out var uri) ? uri.Host : "";
        };
        web.HistoryChanged += (_, _) =>
        {
            SiteBack.IsEnabled = web.CanGoBack;
            SiteForward.IsEnabled = web.CanGoForward;
        };
        web.NewWindowRequested += (_, e) =>
        {
            e.Handled = true;
            if (!e.IsUserInitiated || !IsWebPage(e.Uri)) return;
            var target = new Uri(e.Uri);
            // Pages of the same site stay in the panel. Everything else, such as advertisements, opens outside.
            if (Uri.TryCreate(web.Source, UriKind.Absolute, out var current) && SameSite(target.Host, current.Host)) web.Navigate(e.Uri);
            else OpenInBrowser(target);
        };
        web.DownloadStarting += StartDownload;
        SiteBrowser.SizeChanged += (_, _) => FitSite();
        FitSite();
    }

    // Some sites hide their download button on narrow pages. Zooming out keeps their desktop layout.
    private void FitSite()
    {
        if (SiteBrowser.ActualWidth > 0) SiteBrowser.ZoomFactor = Math.Clamp(SiteBrowser.ActualWidth / 800, .5, 1);
    }

    private static bool IsWebPage(string address) =>
        address == "about:blank" || Uri.TryCreate(address, UriKind.Absolute, out var uri) && uri.Scheme == "https" && uri.Host != Host;

    private static bool SameSite(string a, string b) => a == b || a.EndsWith("." + b) || b.EndsWith("." + a);

    private void StartDownload(object? sender, CoreWebView2DownloadStartingEventArgs e)
    {
        e.Handled = true; // The panel shows the progress itself.
        var name = Path.GetFileName(e.ResultFilePath);
        var operation = e.DownloadOperation;
        if (!ModelTypes.Contains(Path.GetExtension(name)))
        {
            e.Cancel = true;
            SiteStatus.Text = $"{name} eklenemiyor. GLB, glTF, OBJ, STL veya bunları içeren bir ZIP seçin.";
            return;
        }
        if (operation.TotalBytesToReceive > (ulong)MaxDownload)
        {
            e.Cancel = true;
            SiteStatus.Text = TooLarge(name);
            return;
        }
        var page = opening ?? SiteBrowser.CoreWebView2.Source;
        opening = null;
        var folder = Path.Combine(downloads, Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, name);
        e.ResultFilePath = path;
        activeDownloads.Add(operation);
        SiteStatus.Text = $"{name} indiriliyor…";
        operation.BytesReceivedChanged += (_, _) =>
        {
            if (operation.State != CoreWebView2DownloadState.InProgress) return;
            if (operation.BytesReceived > MaxDownload) operation.Cancel();
            else SiteStatus.Text = $"{name} indiriliyor… {operation.BytesReceived / 1048576.0:0.0} MB";
        };
        operation.StateChanged += (_, _) =>
        {
            if (operation.State == CoreWebView2DownloadState.InProgress) return;
            activeDownloads.Remove(operation);
            try
            {
                if (operation.State == CoreWebView2DownloadState.Completed)
                {
                    SendModel(path, name, page);
                    SiteStatus.Text = $"{name} indirildi ve sahneye gönderildi.";
                }
                else SiteStatus.Text = operation.BytesReceived > MaxDownload ? TooLarge(name) : $"{name} indirilemedi. Yeniden deneyin.";
            }
            catch (Exception) { SiteStatus.Text = $"{name} sahneye aktarılamadı."; }
            finally { DeleteFolder(folder); }
        };
    }

    private static string TooLarge(string name) => $"{name} çok büyük. Dosya en fazla {MaxDownload / 1048576} MB olabilir.";

    private void SendModel(string path, string name, string page)
    {
        var app = Browser.CoreWebView2;
        if (!IsLocal(app.Source)) throw new InvalidOperationException();
        using var file = File.OpenRead(path);
        if (file.Length is 0 or > MaxDownload) throw new InvalidOperationException();
        using var buffer = app.Environment.CreateSharedBuffer((ulong)file.Length);
        using (var target = buffer.OpenStream()) file.CopyTo(target);
        app.PostSharedBufferToScript(buffer, CoreWebView2SharedBufferAccess.ReadOnly, JsonSerializer.Serialize(new { name, page }, Json));
    }

    private static void DeleteFolder(string folder)
    {
        try { if (Directory.Exists(folder)) Directory.Delete(folder, recursive: true); }
        catch (Exception cause) when (cause is IOException or UnauthorizedAccessException) { /* Windows clears its temporary files later. */ }
    }

    private void GoSiteBack(object sender, RoutedEventArgs args) => SiteBrowser.CoreWebView2?.GoBack();
    private void GoSiteForward(object sender, RoutedEventArgs args) => SiteBrowser.CoreWebView2?.GoForward();

    private void OpenSiteInBrowser(object sender, RoutedEventArgs args)
    {
        if (Uri.TryCreate(SiteBrowser.CoreWebView2?.Source, UriKind.Absolute, out var uri)) OpenInBrowser(uri);
    }

    private void CloseSitePanel(object sender, RoutedEventArgs args)
    {
        HideSitePanel();
        // Stop sound and scripts of the page. A running download continues.
        if (activeDownloads.Count == 0) SiteBrowser.CoreWebView2?.Navigate("about:blank");
        Browser.Focus();
    }

    private void HideSitePanel()
    {
        SitePanel.Visibility = SiteSplitter.Visibility = Visibility.Collapsed;
        SiteColumn.MinWidth = 0;
        SiteColumn.Width = new GridLength(0);
    }

    protected override void OnClosed(EventArgs args)
    {
        foreach (var operation in activeDownloads.ToArray()) operation.Cancel();
        SiteBrowser.Dispose();
        DeleteFolder(downloads);
        base.OnClosed(args);
    }
}
