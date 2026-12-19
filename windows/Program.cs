// Stress Relief for Windows: takes a picture of the desktop, then covers the main screen with a
// borderless window running the game page on top of that picture. The same program is used for
// Stress Relief and Stress Relief Christmas; see build.ps1.
//
// Start with --sample to skip the screen picture and play on the built-in sample desktop.
//
// Written for the C# 5 compiler that comes with Windows. The page, and the WebView2 library that
// shows it, are stored inside the EXE as resources.
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

static class Program
{
    public static readonly string AppName =
        ((AssemblyTitleAttribute)Assembly.GetExecutingAssembly().GetCustomAttributes(typeof(AssemblyTitleAttribute), false)[0]).Title;
    public static readonly string DataFolder =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), AppName);

    [STAThread]
    static void Main(string[] args)
    {
        AppDomain.CurrentDomain.AssemblyResolve += (sender, e) =>
            new AssemblyName(e.Name).Name == "Microsoft.Web.WebView2.Core" ? Assembly.Load(Resource("Microsoft.Web.WebView2.Core.dll")) : null;
        Application.EnableVisualStyles();
        Run(Array.IndexOf(args, "--sample") >= 0);
    }

    // Kept apart from Main so that the WebView2 library is first needed after AssemblyResolve is set.
    [MethodImpl(MethodImplOptions.NoInlining)]
    static void Run(bool sample)
    {
        Application.Run(new GameWindow(sample ? null : PictureOfMainScreen()));
    }

    public static byte[] Resource(string name)
    {
        using (var from = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
        using (var to = new MemoryStream()) { from.CopyTo(to); return to.ToArray(); }
    }

    static byte[] PictureOfMainScreen()
    {
        try
        {
            var area = Screen.PrimaryScreen.Bounds;
            using (var picture = new Bitmap(area.Width, area.Height, PixelFormat.Format24bppRgb))
            using (var file = new MemoryStream())
            {
                using (var g = Graphics.FromImage(picture)) g.CopyFromScreen(area.Location, Point.Empty, area.Size);
                picture.Save(file, ImageFormat.Png);
                return file.ToArray();
            }
        }
        catch (Exception) { return null; }              // the page then offers the sample desktop
    }
}

sealed class GameWindow : Form
{
    const string Home = "https://stress-relief.invalid/";   // answered by this program, never looked up
    readonly byte[] desktop;
    CoreWebView2Controller view;

    public GameWindow(byte[] desktop)
    {
        this.desktop = desktop;
        Text = Program.AppName;
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(0x17, 0, 0x35);
        AutoScaleMode = AutoScaleMode.None;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        Bounds = Screen.PrimaryScreen.Bounds;
    }

    protected override async void OnLoad(EventArgs e)
    {
        base.OnLoad(e);
        try { await OpenGame(); }
        catch (WebView2RuntimeNotFoundException)
        {
            Fail("This game needs Microsoft Edge WebView2, which is part of Windows 11 but is missing on this PC.\n\n"
                + "Install \"WebView2 Runtime\" from Microsoft, then open the game again.");
        }
        catch (Exception problem) { if (!IsDisposed) Fail("The game could not start.\n\n" + problem.Message); }
    }

    void Fail(string message)
    {
        MessageBox.Show(this, message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
        Close();
    }

    async Task OpenGame()
    {
        CoreWebView2Environment.SetLoaderDllFolderPath(UnpackLoader());
        var browser = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.DataFolder, "WebView2"));
        view = await browser.CreateCoreWebView2ControllerAsync(Handle);
        view.DefaultBackgroundColor = BackColor;
        view.Bounds = ClientRectangle;
        view.IsVisible = false;                             // shown when the page says it is ready

        var web = view.CoreWebView2;
        web.Settings.AreBrowserAcceleratorKeysEnabled = false;   // F1 to F9 choose tools
        web.Settings.AreDefaultContextMenusEnabled = false;
        web.Settings.AreDevToolsEnabled = false;
        web.Settings.IsStatusBarEnabled = false;
        web.Settings.IsZoomControlEnabled = false;
        web.Settings.IsPinchZoomEnabled = false;
        web.Settings.IsSwipeNavigationEnabled = false;

        web.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All);
        web.WebResourceRequested += (sender, e) =>
        {
            byte[] file = null;
            string type = "";
            if (e.Request.Uri == Home + "index.html") { file = Program.Resource("game.html"); type = "text/html; charset=utf-8"; }
            if (e.Request.Uri == Home + "desktop.png") { file = desktop; type = "image/png"; }
            e.Response = file != null
                ? browser.CreateWebResourceResponse(new MemoryStream(file), 200, "OK", "Content-Type: " + type)
                : browser.CreateWebResourceResponse(null, 404, "Not Found", "");
        };
        web.WebMessageReceived += (sender, e) =>
        {
            switch (e.TryGetWebMessageAsString())
            {
                case "ready": view.IsVisible = true; FocusGame(); break;
                case "quit": BeginInvoke(new Action(Close)); break;
            }
        };
        web.ProcessFailed += (sender, e) =>
        {
            if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited
                || e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) BeginInvoke(new Action(Close));
        };
        web.Navigate(Home + "index.html");
    }

    // The native part of WebView2 has to be a file on disk.
    static string UnpackLoader()
    {
        var folder = Path.Combine(Program.DataFolder, "Loader");
        var path = Path.Combine(folder, "WebView2Loader.dll");
        var wanted = Program.Resource("WebView2Loader.dll");
        if (!File.Exists(path) || Convert.ToBase64String(File.ReadAllBytes(path)) != Convert.ToBase64String(wanted))
        {
            Directory.CreateDirectory(folder);
            File.WriteAllBytes(path, wanted);
        }
        return folder;
    }

    void FocusGame() { if (view != null && view.IsVisible) view.MoveFocus(CoreWebView2MoveFocusReason.Programmatic); }

    protected override void OnActivated(EventArgs e) { base.OnActivated(e); FocusGame(); }
    protected override void OnResize(EventArgs e) { base.OnResize(e); if (view != null) view.Bounds = ClientRectangle; }
    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        if (view != null) { view.Close(); view = null; }
        base.OnFormClosed(e);
    }
}
