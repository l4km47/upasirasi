using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Principal;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace UpasirasiSetup
{
    public static class Core
    {
        public const string Id = "io.github.l4km47.upasirasi";
        public const string Product = "Upasirasi";
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\Upasirasi";
        static readonly string[] KeepIfPresent = { "assets/audio_wav_48k_16bit.epr", "assets/text_template.mogrt" };

        static string Folder(Environment.SpecialFolder f) { return Environment.GetFolderPath(f); }
        static string Self { get { return Assembly.GetExecutingAssembly().Location; } }

        public static string CepDest { get { return Path.Combine(Folder(Environment.SpecialFolder.ApplicationData), "Adobe", "CEP", "extensions", Id); } }
        public static string ResolveSupport
        {
            get
            {
                var o = Environment.GetEnvironmentVariable("UPASIRASI_RESOLVE_SUPPORT");
                if (!string.IsNullOrEmpty(o)) return o;
                return Path.Combine(Folder(Environment.SpecialFolder.CommonApplicationData), "Blackmagic Design", "DaVinci Resolve", "Support");
            }
        }
        public static string ResolveDest { get { return Path.Combine(ResolveSupport, "Workflow Integration Plugins", Id); } }
        public static string AppDir { get { return Path.Combine(Folder(Environment.SpecialFolder.LocalApplicationData), "Programs", "Upasirasi"); } }
        public static string Uninstaller { get { return Path.Combine(AppDir, "Upasirasi-Setup.exe"); } }

        static List<string> ProgramFilesRoots()
        {
            var list = new List<string>();
            foreach (var s in new[] { Environment.GetEnvironmentVariable("ProgramW6432"), Folder(Environment.SpecialFolder.ProgramFiles) })
                if (!string.IsNullOrEmpty(s) && !list.Contains(s, StringComparer.OrdinalIgnoreCase)) list.Add(s);
            return list;
        }

        public static string FindPremiere()
        {
            string best = null;
            foreach (var root in ProgramFilesRoots())
            {
                var adobe = Path.Combine(root, "Adobe");
                if (!Directory.Exists(adobe)) continue;
                foreach (var d in Directory.GetDirectories(adobe, "Adobe Premiere Pro*"))
                {
                    if (!File.Exists(Path.Combine(d, "Adobe Premiere Pro.exe"))) continue;
                    var n = Path.GetFileName(d);
                    if (best == null || string.CompareOrdinal(n, best) > 0) best = n;
                }
            }
            return best;
        }

        public static string ResolveExe()
        {
            var o = Environment.GetEnvironmentVariable("UPASIRASI_RESOLVE_EXE");
            if (!string.IsNullOrEmpty(o)) return File.Exists(o) ? o : null;
            foreach (var root in ProgramFilesRoots())
            {
                var p = Path.Combine(root, "Blackmagic Design", "DaVinci Resolve", "Resolve.exe");
                if (File.Exists(p)) return p;
            }
            foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
            {
                try
                {
                    using (var hk = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view))
                    using (var u = hk.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall"))
                    {
                        if (u == null) continue;
                        foreach (var name in u.GetSubKeyNames())
                            using (var k = u.OpenSubKey(name))
                            {
                                if (k == null || !string.Equals(k.GetValue("DisplayName") as string, "DaVinci Resolve", StringComparison.OrdinalIgnoreCase)) continue;
                                var loc = k.GetValue("InstallLocation") as string;
                                if (string.IsNullOrEmpty(loc)) continue;
                                var p = Path.Combine(loc, "Resolve.exe");
                                if (File.Exists(p)) return p;
                            }
                    }
                }
                catch (System.Security.SecurityException) { }
                catch (UnauthorizedAccessException) { }
            }
            return null;
        }

        public static string ResolveVersion()
        {
            var exe = ResolveExe();
            if (exe == null) return null;
            try
            {
                var v = FileVersionInfo.GetVersionInfo(exe).ProductVersion;
                if (!string.IsNullOrEmpty(v)) return string.Join(".", v.Split('.', ',', ' ').Where(x => x.Length > 0).Take(2).ToArray());
            }
            catch (FileNotFoundException) { }
            return "";
        }

        public static string FindResolveModule()
        {
            var wi = Path.Combine(ResolveSupport, "Developer", "Workflow Integrations", "Examples");
            foreach (var s in new[] { "SamplePlugin", "CompatibleSamplePlugin" })
            {
                var p = Path.Combine(wi, s, "WorkflowIntegration.node");
                if (File.Exists(p)) return p;
            }
            return null;
        }

        public static bool IsRunning(string name)
        {
            var list = Process.GetProcessesByName(name);
            foreach (var p in list) p.Dispose();
            return list.Length > 0;
        }

        public static bool IsAdmin()
        {
            using (var id = WindowsIdentity.GetCurrent()) return new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
        }

        public static bool IsInstalled()
        {
            using (var k = Registry.CurrentUser.OpenSubKey(UninstallKey))
                if (k != null) return true;
            return Directory.Exists(CepDest) || Directory.Exists(ResolveDest);
        }

        static void Extract(string dest, bool forResolve, Action<double> progress)
        {
            var root = Path.GetFullPath(dest).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            {
                if (s == null) throw new InvalidOperationException("This installer is incomplete: the plugin files are missing.");
                using (var zip = new ZipArchive(s, ZipArchiveMode.Read))
                {
                    var items = zip.Entries.Where(e => e.Name.Length > 0 && !(forResolve && e.FullName.StartsWith("CSXS/", StringComparison.OrdinalIgnoreCase))).ToList();
                    for (int i = 0; i < items.Count; i++)
                    {
                        var e = items[i];
                        var target = Path.GetFullPath(Path.Combine(root, e.FullName.Replace('/', Path.DirectorySeparatorChar)));
                        if (!target.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                        if (KeepIfPresent.Contains(e.FullName, StringComparer.OrdinalIgnoreCase) && File.Exists(target)) continue;
                        Directory.CreateDirectory(Path.GetDirectoryName(target));
                        if (File.Exists(target)) File.SetAttributes(target, FileAttributes.Normal);
                        e.ExtractToFile(target, true);
                        if (progress != null) progress((i + 1.0) / items.Count);
                    }
                }
            }
        }

        public static void InstallPremiere(Action<double> progress)
        {
            foreach (var v in new[] { 9, 10, 11, 12, 13 })
                using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Adobe\CSXS." + v))
                    k.SetValue("PlayerDebugMode", "1", RegistryValueKind.String);
            Directory.CreateDirectory(CepDest);
            Extract(CepDest, false, progress);
        }

        public static void InstallResolveDirect(Action<double> progress)
        {
            var mod = FindResolveModule();
            if (mod == null) throw new InvalidOperationException("DaVinci Resolve Studio was not found. The free edition cannot run plugins.");
            Directory.CreateDirectory(ResolveDest);
            Extract(ResolveDest, true, progress);
            var node = Path.Combine(ResolveDest, "WorkflowIntegration.node");
            if (SameFile(mod, node)) return;
            if (File.Exists(node)) File.SetAttributes(node, FileAttributes.Normal);
            try { File.Copy(mod, node, true); }
            catch (IOException) { throw new InvalidOperationException("DaVinci Resolve is using the plugin. Close DaVinci Resolve and run the installer again."); }
        }

        static bool SameFile(string a, string b)
        {
            if (!File.Exists(a) || !File.Exists(b)) return false;
            if (new FileInfo(a).Length != new FileInfo(b).Length) return false;
            using (var sha = System.Security.Cryptography.SHA256.Create())
            using (var fa = File.OpenRead(a))
            using (var fb = new FileStream(b, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                return sha.ComputeHash(fa).SequenceEqual(sha.ComputeHash(fb));
        }

        public static void InstallResolve(Action<double> progress)
        {
            try { InstallResolveDirect(progress); }
            catch (UnauthorizedAccessException)
            {
                if (IsAdmin()) throw;
                Elevated("/resolve");
                if (progress != null) progress(1);
            }
        }

        public static void RemoveResolveDirect()
        {
            if (Directory.Exists(ResolveDest)) DeleteDir(ResolveDest);
        }

        public static void Register()
        {
            Directory.CreateDirectory(AppDir);
            if (!string.Equals(Path.GetFullPath(Self), Path.GetFullPath(Uninstaller), StringComparison.OrdinalIgnoreCase))
                File.Copy(Self, Uninstaller, true);
            using (var k = Registry.CurrentUser.CreateSubKey(UninstallKey))
            {
                k.SetValue("DisplayName", Product);
                k.SetValue("DisplayVersion", Info.Version);
                k.SetValue("DisplayIcon", Uninstaller);
                k.SetValue("InstallLocation", AppDir);
                k.SetValue("UninstallString", "\"" + Uninstaller + "\" /uninstall");
                k.SetValue("QuietUninstallString", "\"" + Uninstaller + "\" /uninstall /S");
                k.SetValue("InstallDate", DateTime.Now.ToString("yyyyMMdd"));
                k.SetValue("EstimatedSize", Info.SizeKb, RegistryValueKind.DWord);
                k.SetValue("NoModify", 1, RegistryValueKind.DWord);
                k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
        }

        public static void Uninstall()
        {
            if (Directory.Exists(CepDest)) DeleteDir(CepDest);
            if (Directory.Exists(ResolveDest))
            {
                try { DeleteDir(ResolveDest); }
                catch (UnauthorizedAccessException)
                {
                    if (IsAdmin()) throw;
                    Elevated("/uninstall-resolve");
                }
            }
            Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
            if (!Directory.Exists(AppDir)) return;
            if (Path.GetFullPath(Self).StartsWith(Path.GetFullPath(AppDir), StringComparison.OrdinalIgnoreCase))
            {
                var psi = new ProcessStartInfo("cmd.exe", "/c ping 127.0.0.1 -n 3 >nul & rmdir /s /q \"" + AppDir + "\"");
                psi.CreateNoWindow = true;
                psi.UseShellExecute = false;
                psi.WindowStyle = ProcessWindowStyle.Hidden;
                Process.Start(psi).Dispose();
            }
            else DeleteDir(AppDir);
        }

        static void DeleteDir(string d)
        {
            foreach (var f in Directory.GetFiles(d, "*", SearchOption.AllDirectories)) File.SetAttributes(f, FileAttributes.Normal);
            Directory.Delete(d, true);
        }

        static void Elevated(string mode)
        {
            var err = Path.Combine(Path.GetTempPath(), "Upasirasi-" + Guid.NewGuid().ToString("N") + ".txt");
            var psi = new ProcessStartInfo(Self, mode + " \"" + err + "\"");
            psi.UseShellExecute = true;
            psi.Verb = "runas";
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            int code;
            try
            {
                using (var p = Process.Start(psi)) { p.WaitForExit(); code = p.ExitCode; }
            }
            catch (Win32Exception)
            {
                throw new InvalidOperationException("DaVinci Resolve needs administrator permission, which was not given.");
            }
            string msg = null;
            if (File.Exists(err))
            {
                try { msg = File.ReadAllText(err); File.Delete(err); } catch (IOException) { }
            }
            if (code != 0) throw new InvalidOperationException(string.IsNullOrEmpty(msg) ? "The DaVinci Resolve step failed." : msg);
        }
    }

    public class SetupForm : Form
    {
        static readonly Color Bg = Color.FromArgb(30, 30, 30);
        static readonly Color Surface = Color.FromArgb(37, 37, 37);
        static readonly Color Raised = Color.FromArgb(44, 44, 44);
        static readonly Color Sel = Color.FromArgb(54, 54, 54);
        static readonly Color Line = Color.FromArgb(60, 60, 60);
        static readonly Color Fg = Color.FromArgb(214, 214, 214);
        static readonly Color Head = Color.FromArgb(242, 242, 242);
        static readonly Color Muted = Color.FromArgb(150, 150, 150);
        static readonly Color Accent = Color.FromArgb(228, 228, 228);
        static readonly Color OnAccent = Color.FromArgb(20, 20, 20);
        static readonly Color Ok = Color.FromArgb(122, 166, 128);
        static readonly Color Warn = Color.FromArgb(196, 162, 96);
        static readonly Color Err = Color.FromArgb(212, 104, 94);

        readonly Label section, lblPremiere, lblResolve, note, removeText, status;
        readonly CheckBox cbPremiere, cbResolve;
        readonly Panel box, barOuter, barInner;
        readonly Button btnPrimary, btnClose, btnUninstall;
        readonly bool openedForUninstall;
        bool uninstallMode, busy, finished, resolveReady;
        double barValue;

        [DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        public SetupForm(bool uninstall)
        {
            openedForUninstall = uninstall;
            SuspendLayout();
            AutoScaleDimensions = new SizeF(96F, 96F);
            AutoScaleMode = AutoScaleMode.Dpi;
            Text = Core.Product + " " + Info.Version + " Setup";
            ClientSize = new Size(480, 322);
            FormBorderStyle = FormBorderStyle.FixedSingle;
            MaximizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Bg;
            ForeColor = Fg;
            Font = new Font("Segoe UI", 9F);
            try { Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); } catch (ArgumentException) { }

            var title = AddLabel(this, Core.Product, 24, 18, 432, 30, Head);
            title.Font = new Font("Segoe UI", 14F, FontStyle.Bold);
            AddLabel(this, "Version " + Info.Version, 24, 50, 432, 18, Muted);
            section = AddLabel(this, "INSTALL FOR", 24, 84, 432, 16, Muted);
            section.Font = new Font("Segoe UI", 7.5F, FontStyle.Bold);

            box = new Panel();
            box.SetBounds(24, 104, 432, 90);
            box.BackColor = Surface;
            box.Paint += PaintBox;
            Controls.Add(box);
            cbPremiere = AddCheck("Premiere Pro", 12);
            lblPremiere = AddLabel(box, "", 196, 12, 222, 22, Muted);
            lblPremiere.TextAlign = ContentAlignment.MiddleRight;
            cbResolve = AddCheck("DaVinci Resolve Studio", 57);
            lblResolve = AddLabel(box, "", 196, 57, 222, 22, Muted);
            lblResolve.TextAlign = ContentAlignment.MiddleRight;

            removeText = AddLabel(this, "Removes the plugin from Premiere Pro and DaVinci Resolve. Your API keys and settings stay on this computer.", 24, 104, 432, 40, Fg);
            removeText.Visible = false;
            note = AddLabel(this, "", 24, 202, 432, 34, Muted);
            status = AddLabel(this, "", 24, 240, 432, 18, Fg);

            barOuter = new Panel();
            barOuter.SetBounds(24, 262, 432, 3);
            barOuter.BackColor = Line;
            barInner = new Panel();
            barInner.SetBounds(0, 0, 0, 3);
            barInner.BackColor = Accent;
            barOuter.Controls.Add(barInner);
            barOuter.Resize += (s, e) => SetBar(barValue);
            Controls.Add(barOuter);

            btnUninstall = MakeButton("Uninstall", false, 24, 278, 96);
            btnClose = MakeButton("Close", false, 262, 278, 94);
            btnPrimary = MakeButton("Install", true, 362, 278, 94);
            btnPrimary.Click += OnPrimary;
            btnClose.Click += OnSecondary;
            btnUninstall.Click += (s, e) => SetMode(true);
            AcceptButton = btnPrimary;
            FormClosing += (s, e) => { if (busy) e.Cancel = true; };
            ResumeLayout(false);

            Detect();
            SetMode(uninstall);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int on = 1;
                if (DwmSetWindowAttribute(Handle, 20, ref on, 4) != 0) DwmSetWindowAttribute(Handle, 19, ref on, 4);
            }
            catch (DllNotFoundException) { }
            catch (EntryPointNotFoundException) { }
        }

        void PaintBox(object sender, PaintEventArgs e)
        {
            using (var p = new Pen(Line))
            {
                e.Graphics.DrawRectangle(p, 0, 0, box.Width - 1, box.Height - 1);
                e.Graphics.DrawLine(p, 0, box.Height / 2, box.Width, box.Height / 2);
            }
        }

        static Label AddLabel(Control parent, string text, int x, int y, int w, int h, Color color)
        {
            var l = new Label();
            l.Text = text;
            l.SetBounds(x, y, w, h);
            l.ForeColor = color;
            l.BackColor = Color.Transparent;
            l.AutoSize = false;
            parent.Controls.Add(l);
            return l;
        }

        CheckBox AddCheck(string text, int y)
        {
            var c = new CheckBox();
            c.Text = text;
            c.SetBounds(12, y, 180, 22);
            c.FlatStyle = FlatStyle.Flat;
            c.FlatAppearance.BorderColor = Muted;
            c.FlatAppearance.CheckedBackColor = Surface;
            c.FlatAppearance.MouseOverBackColor = Surface;
            c.ForeColor = Head;
            c.BackColor = Surface;
            c.Cursor = Cursors.Hand;
            c.CheckedChanged += (s, e) => UpdateNote();
            box.Controls.Add(c);
            return c;
        }

        Button MakeButton(string text, bool primary, int x, int y, int w)
        {
            var b = new Button();
            b.Text = text;
            b.SetBounds(x, y, w, 30);
            b.FlatStyle = FlatStyle.Flat;
            b.UseVisualStyleBackColor = false;
            b.Cursor = Cursors.Hand;
            b.FlatAppearance.BorderSize = 1;
            StyleButton(b, primary);
            Controls.Add(b);
            return b;
        }

        static void StyleButton(Button b, bool primary)
        {
            b.BackColor = primary ? Accent : Raised;
            b.ForeColor = primary ? OnAccent : Fg;
            b.FlatAppearance.BorderColor = primary ? Accent : Line;
            b.FlatAppearance.MouseOverBackColor = primary ? Head : Sel;
            b.FlatAppearance.MouseDownBackColor = primary ? Color.FromArgb(200, 200, 200) : Line;
        }

        void Detect()
        {
            var pp = Core.FindPremiere();
            var module = Core.FindResolveModule();
            var rv = Core.ResolveVersion();
            lblPremiere.Text = pp != null ? pp.Replace("Adobe ", "") : "Not installed";
            resolveReady = module != null && rv != null;
            cbResolve.Enabled = resolveReady;
            cbResolve.Checked = resolveReady;
            if (rv == null) lblResolve.Text = "Not installed";
            else if (module == null) lblResolve.Text = "No plugin support: needs Studio";
            else lblResolve.Text = rv.Length > 0 ? "DaVinci Resolve " + rv : "Found";
            cbPremiere.Checked = pp != null || !cbResolve.Checked;
        }

        void UpdateNote()
        {
            if (finished || busy) return;
            var parts = new List<string>();
            if (cbPremiere.Checked && Core.IsRunning("Adobe Premiere Pro")) parts.Add("Premiere Pro is open. Restart it after installing.");
            if (cbResolve.Checked && Core.IsRunning("Resolve")) parts.Add("DaVinci Resolve is open. Restart it after installing.");
            note.ForeColor = parts.Count > 0 ? Warn : Muted;
            if (parts.Count == 0 && cbResolve.Checked && !Core.IsAdmin()) parts.Add("Windows may ask for permission during the DaVinci Resolve step.");
            if (parts.Count == 0 && cbPremiere.Checked && Core.FindPremiere() == null) parts.Add("Premiere Pro was not found. The plugin is still installed and loads once Premiere is installed.");
            note.Text = string.Join(" ", parts.ToArray());
        }

        void SetMode(bool remove)
        {
            uninstallMode = remove;
            section.Text = remove ? "UNINSTALL" : "INSTALL FOR";
            box.Visible = !remove;
            removeText.Visible = remove;
            btnUninstall.Visible = !remove && Core.IsInstalled();
            btnPrimary.Text = remove ? "Uninstall" : "Install";
            btnClose.Text = remove ? "Cancel" : "Close";
            status.Text = "";
            SetBar(0);
            if (remove) { note.Text = ""; } else UpdateNote();
        }

        void SetBar(double v)
        {
            barValue = Math.Max(0, Math.Min(1, v));
            barInner.Width = (int)Math.Round(barOuter.Width * barValue);
        }

        void SetStatus(string text, Color color)
        {
            status.Text = text;
            status.ForeColor = color;
        }

        void Post(Action a)
        {
            if (IsHandleCreated) BeginInvoke((MethodInvoker)(() => a()));
        }

        void SetBusy(bool on)
        {
            busy = on;
            btnPrimary.Enabled = !on;
            btnClose.Enabled = !on;
            btnUninstall.Enabled = !on;
            cbPremiere.Enabled = !on;
            cbResolve.Enabled = !on && resolveReady;
            UseWaitCursor = on;
        }

        void OnSecondary(object sender, EventArgs e)
        {
            if (uninstallMode && !openedForUninstall && !finished) SetMode(false);
            else Close();
        }

        void OnPrimary(object sender, EventArgs e)
        {
            if (finished) { Close(); return; }
            if (uninstallMode) StartUninstall(); else StartInstall();
        }

        void StartInstall()
        {
            bool pp = cbPremiere.Checked;
            bool rv = cbResolve.Checked && cbResolve.Enabled;
            if (!pp && !rv) { SetStatus("Select at least one app.", Warn); return; }
            SetBusy(true);
            SetBar(0);
            int steps = (pp ? 1 : 0) + (rv ? 1 : 0);
            var t = new Thread(() =>
            {
                string error = null;
                int done = 0;
                try
                {
                    if (pp)
                    {
                        Post(() => SetStatus("Installing for Premiere Pro...", Fg));
                        Core.InstallPremiere(f => { var v = (done + f) / steps; Post(() => SetBar(v)); });
                        done++;
                    }
                    if (rv)
                    {
                        Post(() => SetStatus("Installing for DaVinci Resolve...", Fg));
                        Core.InstallResolve(f => { var v = (done + f) / steps; Post(() => SetBar(v)); });
                        done++;
                    }
                    Core.Register();
                }
                catch (Exception ex) { error = ex.Message; }
                Post(() => FinishInstall(error, pp, rv));
            });
            t.IsBackground = true;
            t.Start();
        }

        void FinishInstall(string error, bool pp, bool rv)
        {
            SetBusy(false);
            if (error != null)
            {
                SetStatus(error, Err);
                return;
            }
            finished = true;
            SetBar(1);
            SetStatus("Installed.", Ok);
            var lines = new List<string>();
            if (pp) lines.Add("Premiere Pro: restart it, then open Window > Extensions > Upasirasi.");
            if (rv) lines.Add("DaVinci Resolve: restart it, then open Workspace > Workflow Integrations > Upasirasi.");
            note.ForeColor = Fg;
            note.Text = string.Join("\n", lines.ToArray());
            btnPrimary.Text = "Done";
            btnClose.Visible = false;
            btnUninstall.Visible = false;
            cbPremiere.Enabled = false;
            cbResolve.Enabled = false;
        }

        void StartUninstall()
        {
            SetBusy(true);
            SetStatus("Removing...", Fg);
            var t = new Thread(() =>
            {
                string error = null;
                try { Core.Uninstall(); }
                catch (Exception ex) { error = ex.Message; }
                Post(() => FinishUninstall(error));
            });
            t.IsBackground = true;
            t.Start();
        }

        void FinishUninstall(string error)
        {
            SetBusy(false);
            if (error != null) { SetStatus(error, Err); return; }
            finished = true;
            SetBar(1);
            SetStatus("Uninstalled.", Ok);
            note.ForeColor = Fg;
            note.Text = "Restart Premiere Pro or DaVinci Resolve if either is open.";
            btnPrimary.Text = "Done";
            btnClose.Visible = false;
        }
    }

    static class Program
    {
        [STAThread]
        static int Main(string[] args)
        {
            var a = args.Select(x => x.ToLowerInvariant()).ToList();
            if (a.Count > 0 && (a[0] == "/resolve" || a[0] == "/uninstall-resolve"))
                return ElevatedStep(a[0], args.Length > 1 ? args[1] : null);
            bool silent = a.Contains("/s") || a.Contains("/silent") || a.Contains("/quiet");
            bool uninstall = a.Contains("/uninstall");
            if (silent) return Silent(uninstall);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SetupForm(uninstall));
            return 0;
        }

        static int ElevatedStep(string mode, string errorFile)
        {
            try
            {
                if (mode == "/resolve") Core.InstallResolveDirect(null); else Core.RemoveResolveDirect();
                return 0;
            }
            catch (Exception ex)
            {
                if (errorFile != null) try { File.WriteAllText(errorFile, ex.Message); } catch (IOException) { } catch (UnauthorizedAccessException) { }
                return 1;
            }
        }

        static int Silent(bool uninstall)
        {
            var log = Path.Combine(Path.GetTempPath(), "Upasirasi-setup.log");
            try
            {
                if (uninstall)
                {
                    Core.Uninstall();
                    File.WriteAllText(log, "Uninstalled " + Info.Version + "\r\n");
                    return 0;
                }
                Core.InstallPremiere(null);
                var lines = "Premiere Pro: " + Core.CepDest + "\r\n";
                if (Core.FindResolveModule() != null && Core.ResolveVersion() != null)
                {
                    Core.InstallResolve(null);
                    lines += "DaVinci Resolve: " + Core.ResolveDest + "\r\n";
                }
                Core.Register();
                File.WriteAllText(log, "Installed " + Info.Version + "\r\n" + lines);
                return 0;
            }
            catch (Exception ex)
            {
                try { File.WriteAllText(log, "Failed: " + ex.Message + "\r\n"); } catch (IOException) { }
                return 1;
            }
        }
    }
}
