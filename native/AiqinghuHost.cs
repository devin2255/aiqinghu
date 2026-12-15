using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace AiqinghuDesktop
{
    internal static class Win32Interop
    {
        [UnmanagedFunctionPointer(CallingConvention.StdCall)]
        public delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
        public delegate bool MonitorProc(IntPtr monitor, IntPtr hdc, ref RECT bounds, IntPtr data);

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int left, top, right, bottom; }

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT { public int x, y; }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr LoadLibraryW(string lpFileName);

        [DllImport("shcore.dll")]
        public static extern int SetProcessDpiAwareness(int value);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern uint RegisterWindowMessageW(string lpString);

        [DllImport("user32.dll")]
        public static extern bool PostMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

        [DllImport("user32.dll")]
        public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

        [DllImport("user32.dll")]
        public static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorProc callback, IntPtr data);

        [DllImport("user32.dll")]
        public static extern int MapWindowPoints(IntPtr from, IntPtr to, ref POINT point, uint count);

        [DllImport("user32.dll")]
        public static extern bool GetWindowRect(IntPtr hwnd, out RECT rect);

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        public static extern bool GetClientRect(IntPtr hWnd, out RECT rect);

        [DllImport("user32.dll")]
        public static extern bool RedrawWindow(IntPtr hwnd, IntPtr update, IntPtr region, uint flags);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "FindWindowW")]
        public static extern IntPtr FindWindow(string cls, string name);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "FindWindowExW")]
        public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string name);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")]
        public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);

        [DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumProc cb, IntPtr lParam);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr SetParent(IntPtr child, IntPtr parent);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
        public static extern IntPtr GetWindowLongPtr(IntPtr hWnd, int index);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
        public static extern IntPtr SetWindowLongPtr(IntPtr hWnd, int index, IntPtr value);

        [DllImport("user32.dll")]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "GetClassNameW")]
        public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int cmd);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetLayeredWindowAttributes(IntPtr hWnd, uint key, byte alpha, uint flags);

        [DllImport("user32.dll")]
        public static extern IntPtr GetAncestor(IntPtr hWnd, uint flags);

        [DllImport("user32.dll")]
        public static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool redraw);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SystemParametersInfoW", SetLastError = true)]
        public static extern bool SpiGet(uint action, uint param, StringBuilder pv, uint winIni);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SystemParametersInfoW", SetLastError = true)]
        public static extern bool SpiSet(uint action, uint param, string pv, uint winIni);
    }

    internal static class DeskWallpaperEngine
    {
        private static IntPtr _worker;
        private static IntPtr _host;
        private static Win32Interop.EnumProc _keep;

        private static string ClassOf(IntPtr h)
        {
            var sb = new StringBuilder(128);
            Win32Interop.GetClassName(h, sb, sb.Capacity);
            return sb.ToString();
        }

        private static bool IsRaisedDesktop(IntPtr parent)
        {
            if (parent == IntPtr.Zero || ClassOf(parent) != "Progman") return false;
            long ex = Win32Interop.GetWindowLongPtr(parent, -20).ToInt64();
            return (ex & 0x00200000L) != 0 && Win32Interop.FindWindowEx(parent, IntPtr.Zero, "SHELLDLL_DefView", null) != IntPtr.Zero;
        }

        private static bool OnEnum(IntPtr hWnd, IntPtr lParam)
        {
            string cls = ClassOf(hWnd);
            if (cls != "Progman" && cls != "WorkerW") return true;
            IntPtr def = Win32Interop.FindWindowEx(hWnd, IntPtr.Zero, "SHELLDLL_DefView", null);
            if (def != IntPtr.Zero)
            {
                _host = hWnd;
                _worker = Win32Interop.FindWindowEx(IntPtr.Zero, hWnd, "WorkerW", null);
                return false;
            }
            return true;
        }

        public static IntPtr FindHost()
        {
            IntPtr progman = Win32Interop.FindWindow("Progman", null);
            if (progman == IntPtr.Zero) return IntPtr.Zero;
            IntPtr result;
            bool raisedStyle = (Win32Interop.GetWindowLongPtr(progman, -20).ToInt64() & 0x00200000L) != 0;
            Win32Interop.SendMessageTimeout(
                progman, 0x052C,
                raisedStyle ? new IntPtr(0xD) : IntPtr.Zero,
                raisedStyle ? new IntPtr(1) : IntPtr.Zero,
                0, 1000, out result
            );
            if (IsRaisedDesktop(progman)) return progman;
            _worker = IntPtr.Zero;
            _host = IntPtr.Zero;
            _keep = OnEnum;
            Win32Interop.EnumWindows(_keep, IntPtr.Zero);
            return _worker != IntPtr.Zero ? _worker : _host;
        }

        public static Rectangle PrimaryMonitorRect()
        {
            Rectangle primary = Screen.PrimaryScreen.Bounds;
            Win32Interop.MonitorProc cb = delegate (IntPtr mon, IntPtr hdc, ref Win32Interop.RECT r, IntPtr d)
            {
                if (r.left == 0 && r.top == 0)
                    primary = new Rectangle(r.left, r.top, r.right - r.left, r.bottom - r.top);
                return true;
            };
            Win32Interop.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, cb, IntPtr.Zero);
            return primary;
        }

        public static void RememberWallpaper(string backupFile)
        {
            try
            {
                if (string.IsNullOrEmpty(backupFile) || File.Exists(backupFile)) return;
                var sb = new StringBuilder(4096);
                Win32Interop.SpiGet(0x0073, (uint)sb.Capacity, sb, 0);
                string path = sb.ToString().Trim();
                if (path.Length == 0)
                    path = (Registry.GetValue(@"HKEY_CURRENT_USER\Control Panel\Desktop", "Wallpaper", "") as string ?? "").Trim();
                Directory.CreateDirectory(Path.GetDirectoryName(backupFile));
                File.WriteAllText(backupFile, path, Encoding.UTF8);
            }
            catch { }
        }

        public static void RestoreWallpaper(string backupFile)
        {
            try
            {
                string path = "";
                if (!string.IsNullOrEmpty(backupFile) && File.Exists(backupFile))
                    path = File.ReadAllText(backupFile, Encoding.UTF8).Trim();
                if (path.Length > 0 && File.Exists(path))
                    Win32Interop.SpiSet(0x0014, 0, path, 0x01 | 0x02);
            }
            catch { }
        }

        public static bool Attach(IntPtr hwnd, Rectangle bounds, string backupFile, out long savedStyle, out long savedEx, out Rectangle actualRect, out string err)
        {
            savedStyle = 0;
            savedEx = 0;
            actualRect = bounds;
            err = null;

            RememberWallpaper(backupFile);
            IntPtr parent = FindHost();
            if (parent == IntPtr.Zero) { err = "无法定位桌面宿主窗口 (WorkerW/Progman)"; return false; }

            long style = Win32Interop.GetWindowLongPtr(hwnd, -16).ToInt64();
            long ex = Win32Interop.GetWindowLongPtr(hwnd, -20).ToInt64();
            savedStyle = style;
            savedEx = ex;

            long remove = 0x00C00000L | 0x00040000L | 0x00020000L | 0x00010000L | 0x00080000L | 0x00800000L | 0x00400000L;
            long next = (style & ~remove & ~0x80000000L) | 0x40000000L;
            Win32Interop.SetWindowLongPtr(hwnd, -16, new IntPtr(next));

            long ex2 = (ex | 0x80L | 0x08000000L) & ~0x00040000L;
            bool raised = IsRaisedDesktop(parent);
            if (raised) ex2 |= 0x00080000L;
            Win32Interop.SetWindowLongPtr(hwnd, -20, new IntPtr(ex2));
            if (raised) Win32Interop.SetLayeredWindowAttributes(hwnd, 0, 255, 0x2);

            Win32Interop.SetParent(hwnd, parent);
            if (Win32Interop.GetAncestor(hwnd, 1) != parent)
            {
                Win32Interop.SetWindowLongPtr(hwnd, -16, new IntPtr(style));
                Win32Interop.SetWindowLongPtr(hwnd, -20, new IntPtr(ex));
                err = "SetParent 到桌面层失败";
                return false;
            }

            var pos = new Win32Interop.POINT { x = bounds.Left, y = bounds.Top };
            Win32Interop.MapWindowPoints(IntPtr.Zero, parent, ref pos, 1);
            Win32Interop.SetWindowRgn(hwnd, IntPtr.Zero, true);
            IntPtr after = raised ? Win32Interop.FindWindowEx(parent, IntPtr.Zero, "SHELLDLL_DefView", null) : new IntPtr(1);
            Win32Interop.SetWindowPos(hwnd, after, pos.x, pos.y, bounds.Width, bounds.Height, 0x0010 | 0x0020 | 0x0040);
            if (raised)
            {
                IntPtr bg = Win32Interop.FindWindowEx(parent, IntPtr.Zero, "WorkerW", null);
                if (bg != IntPtr.Zero) Win32Interop.SetWindowPos(bg, new IntPtr(1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010);
            }
            Win32Interop.ShowWindow(hwnd, 8);
            Win32Interop.RECT ar;
            if (Win32Interop.GetWindowRect(hwnd, out ar))
                actualRect = new Rectangle(ar.left, ar.top, ar.right - ar.left, ar.bottom - ar.top);
            return true;
        }

        public static void Detach(IntPtr hwnd, long savedStyle, long savedEx, string backupFile)
        {
            Win32Interop.SetWindowRgn(hwnd, IntPtr.Zero, true);
            Win32Interop.SetParent(hwnd, IntPtr.Zero);
            Win32Interop.SetWindowLongPtr(hwnd, -16, new IntPtr(savedStyle));
            Win32Interop.SetWindowLongPtr(hwnd, -20, new IntPtr(savedEx));
            Win32Interop.SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0004 | 0x0020 | 0x0040);
            Win32Interop.ShowWindow(hwnd, 5);
            RestoreWallpaper(backupFile);
        }
    }

    internal static class AppBootstrap
    {
        public static string UserDataDir;
        public static string StartupLogPath;
        public static uint SecondInstanceMsg;
        private static Mutex _singleMutex;
        private static byte[] _webZipBytes;
        private static Dictionary<string, byte[]> _webFiles;

        public static void LogStartup(string stage, string detail = "")
        {
            try
            {
                string line = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
                            + " [pid=" + Process.GetCurrentProcess().Id + "] "
                            + stage + (string.IsNullOrEmpty(detail) ? "" : " | " + detail) + "\n";
                File.AppendAllText(StartupLogPath, line, Encoding.UTF8);
            }
            catch { }
        }

        private static bool IsWritable(string dir)
        {
            if (string.IsNullOrEmpty(dir)) return false;
            try
            {
                Directory.CreateDirectory(dir);
                string p = Path.Combine(dir, ".probe-" + Process.GetCurrentProcess().Id + ".tmp");
                File.WriteAllText(p, "ok");
                File.Delete(p);
                return true;
            }
            catch { return false; }
        }

        public static string PickUserDataDir()
        {
            string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location) ?? Environment.CurrentDirectory;
            var cands = new List<string>();
            string envDir = Environment.GetEnvironmentVariable("AIQINGHU_DATA_DIR");
            if (!string.IsNullOrEmpty(envDir)) cands.Add(envDir);
            try { cands.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "aiqinghu-desktop")); } catch { }
            cands.Add(Path.Combine(exeDir, "aiqinghu-data"));
            try { cands.Add(Path.Combine(Path.GetTempPath(), "aiqinghu-desktop")); } catch { }
            foreach (var d in cands)
                if (IsWritable(d)) return d;
            return cands[0];
        }

        public static void SetupAssemblyAndNativeResolver()
        {
            AppDomain.CurrentDomain.AssemblyResolve += (sender, args) =>
            {
                string shortName = new AssemblyName(args.Name).Name + ".dll";
                var asm = Assembly.GetExecutingAssembly();
                foreach (var resName in asm.GetManifestResourceNames())
                {
                    if (resName.EndsWith(shortName, StringComparison.OrdinalIgnoreCase))
                    {
                        using (var s = asm.GetManifestResourceStream(resName))
                        {
                            if (s == null) continue;
                            var buf = new byte[s.Length];
                            s.Read(buf, 0, buf.Length);
                            return Assembly.Load(buf);
                        }
                    }
                }
                return null;
            };

            // Preload WebView2Loader.dll (either adjacent to exe or extracted into userData\native-x64)
            string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location) ?? Environment.CurrentDirectory;
            string adjLoader = Path.Combine(exeDir, "WebView2Loader.dll");
            if (File.Exists(adjLoader))
            {
                Win32Interop.LoadLibraryW(adjLoader);
                return;
            }

            var selfAsm = Assembly.GetExecutingAssembly();
            foreach (var resName in selfAsm.GetManifestResourceNames())
            {
                if (resName.EndsWith("WebView2Loader.dll", StringComparison.OrdinalIgnoreCase))
                {
                    string nativeDir = Path.Combine(UserDataDir, "native-x64");
                    Directory.CreateDirectory(nativeDir);
                    string targetDll = Path.Combine(nativeDir, "WebView2Loader.dll");
                    using (var s = selfAsm.GetManifestResourceStream(resName))
                    {
                        if (s != null && (!File.Exists(targetDll) || new FileInfo(targetDll).Length != s.Length))
                        {
                            using (var fs = new FileStream(targetDll, FileMode.Create, FileAccess.Write, FileShare.Read))
                                s.CopyTo(fs);
                        }
                    }
                    Win32Interop.LoadLibraryW(targetDll);
                    break;
                }
            }
        }

        public static Dictionary<string, byte[]> GetEmbeddedWebAssets()
        {
            if (_webFiles != null) return _webFiles;
            _webFiles = new Dictionary<string, byte[]>(StringComparer.OrdinalIgnoreCase);
            var asm = Assembly.GetExecutingAssembly();
            foreach (var resName in asm.GetManifestResourceNames())
            {
                if (resName.EndsWith("web.zip", StringComparison.OrdinalIgnoreCase))
                {
                    using (var s = asm.GetManifestResourceStream(resName))
                    {
                        if (s == null) break;
                        _webZipBytes = new byte[s.Length];
                        s.Read(_webZipBytes, 0, _webZipBytes.Length);
                        using (var ms = new MemoryStream(_webZipBytes))
                        using (var zip = new ZipArchive(ms, ZipArchiveMode.Read))
                        {
                            foreach (var entry in zip.Entries)
                            {
                                if (string.IsNullOrEmpty(entry.Name)) continue;
                                string key = entry.FullName.Replace('\\', '/').TrimStart('/');
                                using (var es = entry.Open())
                                using (var outMs = new MemoryStream())
                                {
                                    es.CopyTo(outMs);
                                    _webFiles[key] = outMs.ToArray();
                                }
                            }
                        }
                    }
                    break;
                }
            }
            return _webFiles;
        }

        public static string EnsureRuntimeWebFolder()
        {
            var files = GetEmbeddedWebAssets();
            if (files == null || files.Count == 0) return null;
            try
            {
                int totalBytes = 0;
                foreach (var kv in files) totalBytes += kv.Value.Length;
                string cacheDir = Path.Combine(UserDataDir, "web-runtime");
                string stampFile = Path.Combine(cacheDir, ".stamp");
                string stampVal = ReleaseUpdate.Current + ":" + files.Count + ":" + totalBytes;

                if (File.Exists(stampFile) && File.Exists(Path.Combine(cacheDir, "index.html")))
                {
                    if (File.ReadAllText(stampFile).Trim() == stampVal)
                        return cacheDir;
                }

                if (Directory.Exists(cacheDir))
                {
                    try { Directory.Delete(cacheDir, true); } catch { }
                }
                Directory.CreateDirectory(cacheDir);

                foreach (var kv in files)
                {
                    string relPath = kv.Key.Replace('/', Path.DirectorySeparatorChar);
                    string fullPath = Path.Combine(cacheDir, relPath);
                    string parent = Path.GetDirectoryName(fullPath);
                    if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);
                    File.WriteAllBytes(fullPath, kv.Value);
                }
                File.WriteAllText(stampFile, stampVal);
                return cacheDir;
            }
            catch
            {
                return null;
            }
        }

        [STAThread]
        public static int Main(string[] args)
        {
            try { Win32Interop.SetProcessDpiAwareness(2); }
            catch { try { Win32Interop.SetProcessDPIAware(); } catch { } }

            UserDataDir = PickUserDataDir();
            StartupLogPath = Path.Combine(UserDataDir, "startup.log");
            LogStartup("boot", "execPath=" + Assembly.GetExecutingAssembly().Location + " userData=" + UserDataDir);

            Application.ThreadException += (s, e) => LogStartup("uncaughtException", e.Exception.ToString());
            AppDomain.CurrentDomain.UnhandledException += (s, e) => LogStartup("unhandledException", Convert.ToString(e.ExceptionObject));

            SecondInstanceMsg = Win32Interop.RegisterWindowMessageW("AIQINGHU_SECOND_INSTANCE_WAKEUP");
            bool createdNew = false;
            try
            {
                _singleMutex = new Mutex(true, @"Local\AiqinghuDesktop3DSingleLock", out createdNew);
            }
            catch
            {
                createdNew = true;
            }
            LogStartup("singleInstanceLock", "gotLock=" + (createdNew ? "true" : "false"));

            if (!createdNew)
            {
                Win32Interop.PostMessageW(new IntPtr(0xFFFF), SecondInstanceMsg, IntPtr.Zero, IntPtr.Zero);
                LogStartup("exit:second-instance");
                return 0;
            }

            ReleaseUpdate.Cleanup();
            SetupAssemblyAndNativeResolver();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool startAtLogin = false;
            if (args != null)
            {
                foreach (var a in args)
                    if (a == "--aiqinghu-login") startAtLogin = true;
            }

            LogStartup("whenReady");
            RunMainForm(startAtLogin);
            return 0;
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void RunMainForm(bool startAtLogin)
        {
            using (var form = new MainForm(startAtLogin))
            {
                Application.Run(form);
            }
        }
    }

    internal sealed class MainForm : Form
    {
        private const int HOTKEY_F11_ID = 0xA171;
        private const string LoginRunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string LoginValueName = "AiqinghuDesktop3D";

        private WebView2 _web;
        private NotifyIcon _tray;
        private ContextMenuStrip _trayMenu;
        private ToolStripMenuItem _miToggleWall;
        private ToolStripMenuItem _miLogin;

        private readonly bool _atLogin;
        private bool _wallpaperOn;
        private bool _toggleBusy;
        private bool _quitting;
        private long _savedWin32Style;
        private long _savedWin32Ex;
        private Rectangle _savedBounds;
        private FormWindowState _savedWindowState;
        private Rectangle _wallScreenRect;

        private Process _deskInputProc;
        private readonly List<Stream> _pinnedWebStreams = new List<Stream>();
        private double[][] _controlRegions = new double[0][];
        private readonly JavaScriptSerializer _json = new JavaScriptSerializer { MaxJsonLength = 16 * 1024 * 1024 };
        private Dictionary<string, string> _previewState;

        private string PreviewFilePath { get { return Path.Combine(AppBootstrap.UserDataDir, "scene-preview.json"); } }
        private string WallPrefPath { get { return Path.Combine(AppBootstrap.UserDataDir, "wallpaper.json"); } }
        private string WallBackupPath { get { return Path.Combine(AppBootstrap.UserDataDir, "wallpaper-backup.txt"); } }

        public MainForm(bool atLogin)
        {
            _atLogin = atLogin;
            AppBootstrap.LogStartup("createWindow:start");

            Text = "爱情湖 · 安理北校 3D 四季物理养鱼桌面";
            BackColor = Color.FromArgb(20, 52, 56);
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(920, 560);
            Size = new Size(1400, 840);

            try
            {
                Icon exeIcon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
                if (exeIcon != null) Icon = exeIcon;
            }
            catch { }

            LoadPreviewState();
            InitTray();
            InitWebView();

            var visibility = new System.Windows.Forms.Timer { Interval = 1000 };
            visibility.Tick += (s,e) => RefreshPauseState(false);
            visibility.Start();
            FormClosed += (s,e) => visibility.Dispose();
            FormClosing += OnFormClosing;
            AppBootstrap.LogStartup("createWindow:done");
        }

        private void LoadPreviewState()
        {
            _previewState = new Dictionary<string, string>
            {
                { "season", "auto" },
                { "weather", "auto" },
                { "time", "auto" }
            };
            try
            {
                if (File.Exists(PreviewFilePath))
                {
                    var loaded = _json.Deserialize<Dictionary<string, string>>(File.ReadAllText(PreviewFilePath, Encoding.UTF8));
                    if (loaded != null)
                    {
                        foreach (var k in new[] { "season", "weather", "time" })
                            if (loaded.ContainsKey(k) && !string.IsNullOrEmpty(loaded[k])) _previewState[k] = loaded[k];
                    }
                }
            }
            catch { }
        }

        private void SavePreviewState()
        {
            try { File.WriteAllText(PreviewFilePath, _json.Serialize(_previewState), Encoding.UTF8); } catch { }
        }

        private bool ReadWallPref()
        {
            try
            {
                if (!File.Exists(WallPrefPath)) return false;
                var d = _json.Deserialize<Dictionary<string, object>>(File.ReadAllText(WallPrefPath, Encoding.UTF8));
                return d != null && d.ContainsKey("on") && Convert.ToBoolean(d["on"]);
            }
            catch { return false; }
        }

        private void WriteWallPref(bool on)
        {
            try { File.WriteAllText(WallPrefPath, "{\"on\":" + (on ? "true" : "false") + "}", Encoding.UTF8); } catch { }
        }

        private async void CheckForUpdates(object sender, EventArgs args)
        {
            var item = (ToolStripMenuItem)sender;
            var label = item.Text;
            item.Enabled = false;
            item.Text = "正在检查更新…";
            const string title = "爱情湖 · 检查更新";
            const MessageBoxOptions top = MessageBoxOptions.DefaultDesktopOnly;
            try
            {
                Action<string> progress = message => {
                    if (!item.IsDisposed) item.Text = message;
                    AppBootstrap.LogStartup("update:route", message);
                };
                var update = await ReleaseUpdate.CheckAsync(progress);
                if (_quitting || IsDisposed) return;
                if (update == null)
                {
                    MessageBox.Show("已是最新正式版 v" + ReleaseUpdate.Current, title,
                        MessageBoxButtons.OK, MessageBoxIcon.Information, MessageBoxDefaultButton.Button1, top);
                    return;
                }
                var answer = MessageBox.Show("当前版本 v" + ReleaseUpdate.Current + "，发现新版本 v" + update.VersionNumber +
                    "。\n\n现在下载并安装吗？校验通过后将退出爱情湖，打开安装向导。已有设置和纸条会保留。", title,
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button1, top);
                if (answer != DialogResult.Yes) return;
                item.Text = "正在下载并校验 v" + update.VersionNumber + "…";
                string installer = await update.DownloadAsync(progress);
                if (_quitting || IsDisposed) return;
                var launched = Process.Start(new ProcessStartInfo(installer, "/NORESTART") {
                    UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(installer)
                });
                if (launched == null) throw new IOException("未能启动安装向导。");
                launched.Dispose();
                QuitApplication();
            }
            catch (Exception ex)
            {
                if (_quitting || IsDisposed) return;
                AppBootstrap.LogStartup("update:error", ex.Message);
                if (MessageBox.Show("更新未完成，当前版本仍可继续使用。\n" + ex.Message +
                    "\n\n要打开 GitHub 发布页手动下载吗？", title, MessageBoxButtons.YesNo,
                    MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2, top) == DialogResult.Yes)
                    try { Process.Start(ReleaseUpdate.Releases + "/latest"); } catch { }
            }
            finally
            {
                if (!item.IsDisposed) { item.Text = label; item.Enabled = true; }
            }
        }

        private MusicMonitor _music;
        private ToolStripMenuItem _danceMenu, _automatic;
        private readonly System.Windows.Forms.Timer _pulse = new System.Windows.Forms.Timer { Interval = 50 };
        private MusicSignal _lastPulse;

        private void MonitorMusic(bool enabled)
        {
            if (enabled && !_quitting && !_paused && _danceMenu.Enabled)
            {
                if (_music == null) _music = new MusicMonitor();
                _pulse.Start();
            }
            else
            {
                _pulse.Stop();
                if (_music != null) _music.Dispose();
                _music = null;
                _lastPulse = null;
            }
        }

        private void InitTray()
        {
            _trayMenu = new ContextMenuStrip();
            _miToggleWall = new ToolStripMenuItem("铺到桌面 (F11)", null, (s, e) => ToggleWallpaper());
            var miResetCam = new ToolStripMenuItem("复位经典视角", null, (s, e) => PostToJs("camera:reset", true));
            _miLogin = new ToolStripMenuItem("开机自启并铺到桌面") { CheckOnClick = true, Checked = IsLoginEnabled() };
            _miLogin.Click += (s, e) => SetLoginEnabled(_miLogin.Checked);
            var miQuit = new ToolStripMenuItem("退出爱情湖", null, (s, e) => QuitApplication());

            _trayMenu.Items.Add(_miToggleWall);
            _trayMenu.Items.Add(miResetCam);
            _trayMenu.Items.Add(_miLogin);
            _danceMenu = new ToolStripMenuItem("湖畔共舞") { Enabled = false };
            _automatic = new ToolStripMenuItem("随电脑音乐自动起舞", null,
                (s,e) => PostToJs("dance:auto", !_automatic.Checked));
            _danceMenu.DropDownItems.Add(_automatic);
            _danceMenu.DropDownItems.Add(new ToolStripSeparator());
            int step = 0;
            foreach (string name in new [] { "一湖心动", "八字相逢", "双环圆舞", "清荷绽放" })
            {
                int index = step++;
                _danceMenu.DropDownItems.Add("试舞 · " + name, null, (s,e) => PostToJs("dance:preview", index));
            }
            _danceMenu.DropDownItems.Add("结束试舞", null, (s,e) => PostToJs("dance:preview", -1));
            _trayMenu.Items.Add(_danceMenu);
            _pulse.Tick += (s,e) => {
                if (_music == null) return;
                var signal = _music.Latest;
                if (_lastPulse != null && !signal.playing && !_lastPulse.playing &&
                    signal.available == _lastPulse.available) return;
                _lastPulse = signal;
                PostToJs("dance:pulse", signal);
            };
            _trayMenu.Items.Add(new ToolStripSeparator());
            _trayMenu.Items.Add(new ToolStripMenuItem("检查更新（当前 v" + ReleaseUpdate.Current + "）", null, CheckForUpdates));
            _trayMenu.Items.Add(miQuit);

            _tray = new NotifyIcon
            {
                Icon = Icon ?? SystemIcons.Application,
                Text = "爱情湖 v" + ReleaseUpdate.Current + " · 安理北校四季养鱼桌面",
                ContextMenuStrip = _trayMenu,
                Visible = true
            };
            _tray.MouseClick += (s, e) =>
            {
                if (e.Button == MouseButtons.Left)
                {
                    if (_wallpaperOn) ToggleWallpaper();
                    else RestoreAndFocusWindow();
                }
            };
        }

        private bool IsLoginEnabled()
        {
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(LoginRunKey, false))
                    return k != null && !string.IsNullOrEmpty(k.GetValue(LoginValueName) as string);
            }
            catch { return false; }
        }

        private void SetLoginEnabled(bool enable)
        {
            try
            {
                using (var k = Registry.CurrentUser.OpenSubKey(LoginRunKey, true))
                {
                    if (k == null) return;
                    if (enable)
                    {
                        string exe = Assembly.GetExecutingAssembly().Location;
                        k.SetValue(LoginValueName, "\"" + exe + "\" --aiqinghu-login");
                    }
                    else
                    {
                        k.DeleteValue(LoginValueName, false);
                    }
                }
            }
            catch { }
        }

        private async void InitWebView()
        {
            _web = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(20, 52, 56)
            };
            Controls.Add(_web);

            try
            {
                string wvData = Path.Combine(AppBootstrap.UserDataDir, "webview2");
                var opts = new CoreWebView2EnvironmentOptions("--disable-features=CalculateNativeWinOcclusion");
                var env = await CoreWebView2Environment.CreateAsync(null, wvData, opts);
                await _web.EnsureCoreWebView2Async(env);
                AppBootstrap.LogStartup("ready-to-show");

                var core = _web.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.AreDevToolsEnabled = true;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.IsZoomControlEnabled = false;

                _web.KeyDown += (s, e) =>
                {
                    if (e.KeyCode == Keys.F11 && !e.Control && !e.Alt && !e.Shift)
                    {
                        e.Handled = true;
                        ToggleWallpaper();
                    }
                };

                // Serve adjacent web/ directory (dev/green), or cached native folder from embedded web.zip (zero COM IStream GC hazard!)
                string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location) ?? Environment.CurrentDirectory;
                string diskWebDir = Path.Combine(exeDir, "web");
                string runtimeWebDir = (AppBootstrap.GetEmbeddedWebAssets().Count == 0 && Directory.Exists(diskWebDir) && File.Exists(Path.Combine(diskWebDir, "index.html")))
                    ? diskWebDir
                    : AppBootstrap.EnsureRuntimeWebFolder();

                if (!string.IsNullOrEmpty(runtimeWebDir) && Directory.Exists(runtimeWebDir))
                {
                    core.SetVirtualHostNameToFolderMapping("aiqinghu.example", runtimeWebDir, CoreWebView2HostResourceAccessKind.Allow);
                }
                else
                {
                    var memAssets = AppBootstrap.GetEmbeddedWebAssets();
                    if (memAssets.Count > 0)
                    {
                        core.AddWebResourceRequestedFilter("https://aiqinghu.example/*", CoreWebView2WebResourceContext.All);
                        core.WebResourceRequested += (sender, args) =>
                        {
                            try
                            {
                                var uri = new Uri(args.Request.Uri);
                                string rel = Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/');
                                if (string.IsNullOrEmpty(rel)) rel = "index.html";
                                byte[] bytes;
                                if (memAssets.TryGetValue(rel, out bytes))
                                {
                                    var stream = new MemoryStream(bytes);
                                    lock (_pinnedWebStreams)
                                    {
                                        _pinnedWebStreams.Add(stream);
                                        if (_pinnedWebStreams.Count > 96) _pinnedWebStreams.RemoveRange(0, 32);
                                    }
                                    string mime = GetMimeType(rel);
                                    args.Response = core.Environment.CreateWebResourceResponse(stream, 200, "OK", "Content-Type: " + mime + "\r\nAccess-Control-Allow-Origin: *\r\nCache-Control: no-cache");
                                }
                                else
                                {
                                    args.Response = core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "");
                                }
                            }
                            catch
                            {
                                args.Response = core.Environment.CreateWebResourceResponse(null, 500, "Error", "");
                            }
                        };
                    }
                }

                await core.AddScriptToExecuteOnDocumentCreatedAsync(BuildPreloadBridgeScript());
                core.NavigationStarting += (s,e) => {
                    if (!e.Uri.StartsWith("https://aiqinghu.example/", StringComparison.OrdinalIgnoreCase))
                    { e.Cancel = true; return; }
                    _danceMenu.Enabled = false;
                    MonitorMusic(false);
                };
                core.WebMessageReceived += OnWebMessageReceived;

                core.DOMContentLoaded += (s, e) =>
                {
                    AppBootstrap.LogStartup("dom-content-loaded");
                };

                core.NavigationCompleted += (s, e) =>
                {
                    if (e.IsSuccess)
                    {
                        AppBootstrap.LogStartup("did-finish-load");
                        PostToJs("wallpaper-state", _wallpaperOn);
                        RefreshPauseState(true);
                        PostToJs("scene:preview", _previewState);
                        if (_atLogin || ReadWallPref())
                        {
                            var t = new System.Windows.Forms.Timer { Interval = _atLogin ? 1000 : 350 };
                            t.Tick += (ts, te) =>
                            {
                                t.Stop();
                                t.Dispose();
                                if (!_quitting && !_wallpaperOn) ToggleWallpaper();
                            };
                            t.Start();
                        }
                    }
                    else
                    {
                        AppBootstrap.LogStartup("did-fail-load", e.WebErrorStatus.ToString());
                    }
                };

                AppBootstrap.LogStartup("loadFile", "https://aiqinghu.example/index.html");
                core.Navigate("https://aiqinghu.example/index.html");
            }
            catch (Exception ex)
            {
                AppBootstrap.LogStartup("webview2:error", ex.ToString());
                MessageBox.Show(
                    "初始化 WebView2 3D 渲染内核失败：\n" + ex.Message + "\n\n日志：" + AppBootstrap.StartupLogPath,
                    "爱情湖",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }
        }

        private static string GetMimeType(string path)
        {
            string ext = Path.GetExtension(path).ToLowerInvariant();
            switch (ext)
            {
                case ".html": return "text/html; charset=utf-8";
                case ".js":
                case ".mjs": return "text/javascript; charset=utf-8";
                case ".css": return "text/css; charset=utf-8";
                case ".json": return "application/json; charset=utf-8";
                case ".png": return "image/png";
                case ".jpg":
                case ".jpeg": return "image/jpeg";
                case ".webp": return "image/webp";
                case ".svg": return "image/svg+xml";
                case ".ico": return "image/x-icon";
                case ".glb": return "model/gltf-binary";
                default: return "application/octet-stream";
            }
        }

        private string BuildPreloadBridgeScript()
        {
            string initPreviewJson = _json.Serialize(_previewState);
            return @"
(function(){
  const listeners = {};
  let wallState = false;
  let previewState = " + initPreviewJson + @";
  let clipCache = '';
  let stopRegions = null;

  function emit(ch, val) {
    (listeners[ch] || []).forEach(fn => { try { fn(val); } catch(e){} });
  }
  function on(ch, fn) {
    (listeners[ch] = listeners[ch] || []).push(fn);
  }
  function post(type, payload) {
    if (window.chrome && window.chrome.webview) {
      window.chrome.webview.postMessage({ type, payload });
    }
  }

  window.addEventListener('error', e => {
    post('engine:js-error', (e.message || 'error') + ' @ ' + (e.filename || '') + ':' + (e.lineno || 0));
  }, true);
  window.addEventListener('unhandledrejection', e => {
    post('engine:js-error', 'UnhandledRejection: ' + String(e.reason));
  });

  function trackControls(enabled) {
    if (stopRegions) { stopRegions(); stopRegions = null; }
    if (!enabled) return;
    const sel = '#journal, #demo-menu, #menu, .overlay:not(.hidden)';
    let lastKey = '';
    function report() {
      if (!innerWidth || !innerHeight) return;
      const regs = [];
      document.querySelectorAll(sel).forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width > 1 && r.height > 1) {
          regs.push([r.left / innerWidth, r.top / innerHeight, r.right / innerWidth, r.bottom / innerHeight]);
        }
      });
      const k = JSON.stringify(regs);
      if (k !== lastKey) { lastKey = k; post('wallpaper:control-regions', regs); }
    }
    const ro = new ResizeObserver(report);
    const mo = new MutationObserver(report);
    if (document.body) {
      mo.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['class', 'hidden'] });
      document.querySelectorAll('#journal, #demo-menu, #menu, .overlay').forEach(el => ro.observe(el));
    }
    window.addEventListener('resize', report);
    stopRegions = () => { ro.disconnect(); mo.disconnect(); window.removeEventListener('resize', report); };
    report();
  }

  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (!msg || !msg.channel) return;
      if (msg.channel === 'wallpaper-state') {
        wallState = !!msg.value;
        trackControls(wallState);
        emit('wallpaper-state', wallState);
      } else if (msg.channel === 'wallpaper:notice') {
        emit('wallpaper:notice', msg.value);
      } else if (msg.channel === 'scene:preview') {
        previewState = msg.value || previewState;
        emit('scene:preview', previewState);
      } else if (msg.channel === 'clipboard:value') {
        clipCache = String(msg.value || '');
        emit('clipboard:value', clipCache);
      } else if (msg.channel === 'dance:pulse' || msg.channel === 'dance:auto' || msg.channel === 'dance:preview') {
        window.dispatchEvent(new CustomEvent(msg.channel, {detail:msg.value}));
      } else if (msg.channel === 'render:pause') {
        window.dispatchEvent(new CustomEvent('aiqinghu:pause', {detail:!!msg.value}));
      } else if (msg.channel === 'camera:reset') {
        window.dispatchEvent(new CustomEvent('aiqinghu:reset-camera'));
      }
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F11' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      post('wallpaper:toggle', null);
    }
  });

  window.wallpaper = {
    toggle: () => { post('wallpaper:toggle', null); return Promise.resolve(!wallState); },
    state: () => Promise.resolve(wallState),
    onNotice: (cb) => on('wallpaper:notice', cb),
    onChange: (cb) => on('wallpaper-state', cb),
  };

  window.scenePreview = {
    state: () => Promise.resolve(previewState),
    set: (key, value) => { previewState[key] = value; post('scene:preview', { key, value }); },
    onChange: (cb) => on('scene:preview', cb),
  };

  window.fishCard = {
    copyText: (text) => { post('clipboard:write', String(text || '')); return Promise.resolve(true); },
    readText: () => new Promise((resolve) => {
      let done = false;
      const handler = (val) => { if (!done) { done = true; resolve(val); } };
      on('clipboard:value', handler);
      post('clipboard:read', null);
      setTimeout(() => { if (!done) { done = true; resolve(clipCache); } }, 350);
    }),
  };

  window.__desk = function(type, x, y, b) {
    const lake = document.getElementById('pond');
    if (type === 'leave') {
      if (lake) lake.dispatchEvent(new PointerEvent('pointerleave', { bubbles: true }));
      return;
    }
    const el = document.elementFromPoint(x, y);
    if (!el) return;
    const base = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: b, view: window };
    if (type === 'tap') {
      window.__desk('down', x, y, 0);
      window.__desk('up', x, y, 0);
      return;
    }
    if (type === 'move') {
      el.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, base, { buttons: 0 })));
      return;
    }
    if (type === 'down') {
      el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, base, { buttons: b === 2 ? 2 : 1 })));
      return;
    }
    if (type === 'up') {
      el.dispatchEvent(new PointerEvent('pointerup', base));
      if (b === 2) el.dispatchEvent(new MouseEvent('contextmenu', base));
      else el.dispatchEvent(new MouseEvent('click', base));
      return;
    }
    if (type === 'wheel') {
      el.dispatchEvent(new WheelEvent('wheel', Object.assign({}, base, { deltaY: b })));
    }
  };
})();";
        }

        private void PostToJs(string channel, object value)
        {
            if (_web == null || _web.IsDisposed || _web.CoreWebView2 == null) return;
            try
            {
                string msg = _json.Serialize(new Dictionary<string, object> { { "channel", channel }, { "value", value } });
                _web.CoreWebView2.PostWebMessageAsJson(msg);
            }
            catch { }
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                var dict = _json.Deserialize<Dictionary<string, object>>(e.WebMessageAsJson);
                if (dict == null || !dict.ContainsKey("type")) return;
                string type = Convert.ToString(dict["type"]);
                object payload = dict.ContainsKey("payload") ? dict["payload"] : null;

                if (type == "dance:listen" && e.Source.StartsWith("https://aiqinghu.example/", StringComparison.OrdinalIgnoreCase))
                {
                    _danceMenu.Enabled = true;
                    _automatic.Checked = payload is bool && (bool)payload;
                    MonitorMusic(_automatic.Checked);
                    return;
                }
                if (type == "engine:3d-ready" || type == "engine:lite-ready" || type == "engine:js-error")
                {
                    AppBootstrap.LogStartup(type, Convert.ToString(payload));
                    return;
                }

                if (type == "wallpaper:toggle")
                {
                    ToggleWallpaper();
                }
                else if (type == "scene:preview")
                {
                    var p = payload as Dictionary<string, object>;
                    if (p != null && p.ContainsKey("key") && p.ContainsKey("value"))
                    {
                        string k = Convert.ToString(p["key"]);
                        string v = Convert.ToString(p["value"]);
                        _previewState[k] = v;
                        SavePreviewState();
                        PostToJs("scene:preview", _previewState);
                    }
                }
                else if (type == "clipboard:write")
                {
                    string txt = Convert.ToString(payload ?? "");
                    if (!string.IsNullOrEmpty(txt)) Clipboard.SetText(txt);
                }
                else if (type == "clipboard:read")
                {
                    string txt = Clipboard.ContainsText() ? Clipboard.GetText() : "";
                    PostToJs("clipboard:value", txt);
                }
                else if (type == "wallpaper:control-regions")
                {
                    var arr = payload as System.Collections.ArrayList;
                    if (arr != null)
                    {
                        var list = new List<double[]>();
                        foreach (var item in arr)
                        {
                            var row = item as System.Collections.ArrayList;
                            if (row != null && row.Count == 4)
                            {
                                list.Add(new[]
                                {
                                    Convert.ToDouble(row[0]),
                                    Convert.ToDouble(row[1]),
                                    Convert.ToDouble(row[2]),
                                    Convert.ToDouble(row[3])
                                });
                            }
                        }
                        _controlRegions = list.ToArray();
                        SendDeskInputRegions();
                    }
                }
            }
            catch { }
        }

        public void ToggleWallpaper()
        {
            if (_toggleBusy || IsDisposed) return;
            _toggleBusy = true;
            try
            {
                if (_wallpaperOn) LeaveWallpaper();
                else EnterWallpaper();
            }
            catch (Exception ex)
            {
                PostToJs("wallpaper:notice", "切换桌面壁纸模式失败：" + ex.Message);
            }
            finally
            {
                _toggleBusy = false;
            }
        }

        private void EnterWallpaper()
        {
            _savedWindowState = WindowState;
            if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
            _savedBounds = Bounds;
            MinimumSize = new Size(1, 1);
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;

            Rectangle mon = DeskWallpaperEngine.PrimaryMonitorRect();
            Bounds = mon;
            string err;
            if (!DeskWallpaperEngine.Attach(Handle, mon, WallBackupPath, out _savedWin32Style, out _savedWin32Ex, out _wallScreenRect, out err))
            {
                FormBorderStyle = FormBorderStyle.Sizable;
                ShowInTaskbar = true;
                MinimumSize = new Size(920, 560);
                Bounds = _savedBounds;
                throw new InvalidOperationException(err);
            }

            _wallpaperOn = true;
            WriteWallPref(true);
            _miToggleWall.Text = "恢复窗口 (F11)";
            bool okKey = Win32Interop.RegisterHotKey(Handle, HOTKEY_F11_ID, 0, (uint)Keys.F11);
            PostToJs("wallpaper-state", true);
            StartDeskInputHelper();

            string notice = okKey
                ? "爱情湖已铺到桌面（按 F11 或单击托盘图标可恢复窗口）"
                : "爱情湖已铺到桌面（单击右下角托盘图标可恢复窗口）";
            PostToJs("wallpaper:notice", notice);
            try { _tray.ShowBalloonTip(2500, "爱情湖", notice, ToolTipIcon.Info); } catch { }
        }

        private void LeaveWallpaper()
        {
            StopDeskInputHelper();
            Win32Interop.UnregisterHotKey(Handle, HOTKEY_F11_ID);
            _wallpaperOn = false;
            WriteWallPref(false);

            DeskWallpaperEngine.Detach(Handle, _savedWin32Style, _savedWin32Ex, WallBackupPath);
            FormBorderStyle = FormBorderStyle.Sizable;
            ShowInTaskbar = true;
            MinimumSize = new Size(920, 560);
            if (_savedBounds.Width > 100 && _savedBounds.Height > 100) Bounds = _savedBounds;
            WindowState = _savedWindowState;
            RestoreAndFocusWindow();

            _miToggleWall.Text = "铺到桌面 (F11)";
            PostToJs("wallpaper-state", false);
        }

        private void StartDeskInputHelper()
        {
            StopDeskInputHelper();
            try
            {
                string helperExe = EnsureDeskInputHelperCompiled();
                if (string.IsNullOrEmpty(helperExe) || !File.Exists(helperExe)) return;
                string screensArg = Handle.ToInt64() + "," + _wallScreenRect.Left + "," + _wallScreenRect.Top + "," + _wallScreenRect.Width + "," + _wallScreenRect.Height;
                var psi = new ProcessStartInfo
                {
                    FileName = helperExe,
                    Arguments = Handle.ToInt64() + " " + Process.GetCurrentProcess().Id + " " + screensArg,
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    RedirectStandardInput = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };
                _deskInputProc = Process.Start(psi);
                if (_deskInputProc != null)
                {
                    _deskInputProc.OutputDataReceived += OnDeskInputLine;
                    _deskInputProc.BeginOutputReadLine();
                    SendDeskInputRegions();
                }
            }
            catch { }
        }

        private string EnsureDeskInputHelperCompiled()
        {
            string outExe = Path.Combine(AppBootstrap.UserDataDir, "desk-input-helper.exe");
            if (File.Exists(outExe)) return outExe;

            string csText = null;
            string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location) ?? Environment.CurrentDirectory;
            string diskCs = Path.Combine(exeDir, "desk-input.cs");
            if (File.Exists(diskCs)) csText = File.ReadAllText(diskCs, Encoding.UTF8);
            else
            {
                var asm = Assembly.GetExecutingAssembly();
                foreach (var r in asm.GetManifestResourceNames())
                {
                    if (r.EndsWith("desk-input.cs", StringComparison.OrdinalIgnoreCase))
                    {
                        using (var s = asm.GetManifestResourceStream(r))
                        using (var sr = new StreamReader(s, Encoding.UTF8))
                            csText = sr.ReadToEnd();
                        break;
                    }
                }
            }
            if (string.IsNullOrEmpty(csText)) return null;

            string tmpCs = Path.Combine(AppBootstrap.UserDataDir, "desk-input-src.cs");
            File.WriteAllText(tmpCs, csText, Encoding.UTF8);
            string csc = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), @"Microsoft.NET\Framework64\v4.0.30319\csc.exe");
            if (!File.Exists(csc)) return null;
            var p = Process.Start(new ProcessStartInfo
            {
                FileName = csc,
                Arguments = "/nologo /optimize+ \"/out:" + outExe + "\" \"" + tmpCs + "\"",
                CreateNoWindow = true,
                UseShellExecute = false
            });
            if (p != null) p.WaitForExit(15000);
            try { File.Delete(tmpCs); } catch { }
            return File.Exists(outExe) ? outExe : null;
        }

        private void SendDeskInputRegions()
        {
            if (_deskInputProc == null || _deskInputProc.HasExited) return;
            try
            {
                var parts = new List<string>();
                foreach (var r in _controlRegions)
                {
                    int l = (int)Math.Floor(_wallScreenRect.Left + r[0] * _wallScreenRect.Width);
                    int t = (int)Math.Floor(_wallScreenRect.Top + r[1] * _wallScreenRect.Height);
                    int ri = (int)Math.Ceiling(_wallScreenRect.Left + r[2] * _wallScreenRect.Width);
                    int b = (int)Math.Ceiling(_wallScreenRect.Top + r[3] * _wallScreenRect.Height);
                    parts.Add(l + "," + t + "," + ri + "," + b);
                }
                _deskInputProc.StandardInput.WriteLine(string.Join(";", parts.ToArray()));
                _deskInputProc.StandardInput.Flush();
            }
            catch { }
        }

        private void OnDeskInputLine(object sender, DataReceivedEventArgs e)
        {
            if (string.IsNullOrEmpty(e.Data) || _web == null || _web.IsDisposed) return;
            string[] parts = e.Data.Trim().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0 || parts[0] == "ready" || parts[0] == "origin") return;

            BeginInvoke((MethodInvoker)delegate
            {
                if (_web == null || _web.IsDisposed || _web.CoreWebView2 == null) return;
                if (parts[0] == "leave")
                {
                    _web.CoreWebView2.ExecuteScriptAsync("window.__desk&&window.__desk('leave',0,0,0)");
                    return;
                }
                if (parts.Length < 3) return;
                double sx, sy;
                if (!double.TryParse(parts[1], out sx) || !double.TryParse(parts[2], out sy)) return;
                double nx = Math.Max(0, Math.Min(1, (sx - _wallScreenRect.Left) / Math.Max(1, _wallScreenRect.Width)));
                double ny = Math.Max(0, Math.Min(1, (sy - _wallScreenRect.Top) / Math.Max(1, _wallScreenRect.Height)));
                int extra = 0;
                if (parts.Length >= 4) int.TryParse(parts[3], out extra);
                if (parts[0] == "wheel") extra = extra > 0 ? -80 : 80;
                string js = string.Format(
                    System.Globalization.CultureInfo.InvariantCulture,
                    "window.__desk&&window.__desk('{0}',{1:F5}*innerWidth,{2:F5}*innerHeight,{3})",
                    parts[0], nx, ny, extra
                );
                _web.CoreWebView2.ExecuteScriptAsync(js);
            });
        }

        private void StopDeskInputHelper()
        {
            var p = _deskInputProc;
            _deskInputProc = null;
            if (p != null)
            {
                try { if (!p.HasExited) p.Kill(); } catch { }
                try { p.Dispose(); } catch { }
            }
        }

        private void RestoreAndFocusWindow()
        {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Show();
            BringToFront();
            Activate();
            Win32Interop.SetForegroundWindow(Handle);
        }

        private bool _paused;
        private void RefreshPauseState(bool force)
        {
            if (_quitting || !IsHandleCreated) return;
            bool pause = WindowState == FormWindowState.Minimized;
            if (_wallpaperOn)
            {
                var top = Win32Interop.GetForegroundWindow();
                var name = new StringBuilder(128);
                Win32Interop.RECT bounds;
                Win32Interop.GetClassName(top, name, name.Capacity);
                if (top != Handle && top != IntPtr.Zero && name.ToString() != "WorkerW" &&
                    name.ToString() != "Progman" && Win32Interop.GetWindowRect(top, out bounds))
                {
                    var foreground = Rectangle.FromLTRB(bounds.left, bounds.top, bounds.right, bounds.bottom);
                    var work = Screen.FromRectangle(_wallScreenRect).WorkingArea;
                    pause = foreground.Contains(work);
                }
            }
            if (force || pause != _paused)
            {
                _paused = pause;
                MonitorMusic(_automatic.Checked);
                PostToJs("render:pause", pause);
            }
        }

        private void QuitApplication()
        {
            _quitting = true;
            Close();
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (_wallpaperOn && !_quitting && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                return;
            }
            AppBootstrap.LogStartup("before-quit", "wallpaperOn=" + (_wallpaperOn ? "true" : "false"));
            MonitorMusic(false);
            _pulse.Dispose();
            StopDeskInputHelper();
            Win32Interop.UnregisterHotKey(Handle, HOTKEY_F11_ID);
            if (_wallpaperOn)
            {
                try { DeskWallpaperEngine.Detach(Handle, _savedWin32Style, _savedWin32Ex, WallBackupPath); } catch { }
                _wallpaperOn = false;
            }
            if (_tray != null)
            {
                _tray.Visible = false;
                _tray.Dispose();
                _tray = null;
            }
        }

        protected override void WndProc(ref Message m)
        {
            if (AppBootstrap.SecondInstanceMsg != 0 && m.Msg == AppBootstrap.SecondInstanceMsg)
            {
                AppBootstrap.LogStartup("second-instance:focus");
                if (_wallpaperOn) ToggleWallpaper();
                else RestoreAndFocusWindow();
                return;
            }
            if (m.Msg == 0x0312 && m.WParam.ToInt32() == HOTKEY_F11_ID) // WM_HOTKEY
            {
                if (_wallpaperOn) ToggleWallpaper();
                return;
            }
            base.WndProc(ref m);
        }
    }
}
