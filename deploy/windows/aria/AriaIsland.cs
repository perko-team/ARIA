// ARIA's status island: a small black pill at the top centre of the screen, like a
// phone's Dynamic Island. A plain Windows program (no taskbar button, no window frame),
// built with the C# compiler that ships with Windows (C# 5, .NET Framework 4).
//
// It only draws. ARIA's desktop app (Python) writes what she is doing to
//   %USERPROFILE%\.openjarvis\aria-island.txt   (state=..., heard=..., level=..., show=...)
// and the island reads it ~30 times a second. A click writes "talk" (or "stop",
// "open", "hide") to aria-island-cmd.txt for the app to pick up.

using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Forms;

static class AriaIsland
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

    [STAThread]
    static void Main()
    {
        bool fresh;
        using (var one = new System.Threading.Mutex(true, "Local\\AriaIsland", out fresh))
        {
            if (!fresh) return; // already on screen
            try { SetProcessDPIAware(); } catch (Exception) { }
            Application.EnableVisualStyles();
            Application.Run(new Island());
        }
    }
}

class Island : Form
{
    static readonly string Dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".openjarvis");
    static readonly string StateFile = Path.Combine(Dir, "aria-island.txt");
    static readonly string CmdFile = Path.Combine(Dir, "aria-island-cmd.txt");

    static readonly Color Accent = Color.FromArgb(76, 179, 240);
    static readonly Color Grey = Color.FromArgb(92, 95, 102);
    static readonly Color Red = Color.FromArgb(229, 72, 77);
    static readonly Color Ring = Color.FromArgb(38, 40, 44);
    static readonly Color Words = Color.FromArgb(180, 180, 180);

    readonly float k;            // display scale
    readonly Timer timer = new Timer();
    readonly Font bold, regular;
    string state = "starting", heard = "";
    float level, width;
    bool show = true;
    int tick;
    DateTime lastRead = DateTime.MinValue, fileTime = DateTime.MinValue;
    readonly ContextMenu menu;

    public Island()
    {
        using (var g = CreateGraphics()) k = g.DpiX / 96f;
        FormBorderStyle = FormBorderStyle.None;
        ShowInTaskbar = false;
        TopMost = true;
        StartPosition = FormStartPosition.Manual;
        BackColor = Color.Black;
        DoubleBuffered = true;
        bold = new Font("Segoe UI Semibold", 9.75f, FontStyle.Regular, GraphicsUnit.Point); // 13px, scaled by Windows
        regular = new Font("Segoe UI", 9.75f, FontStyle.Regular, GraphicsUnit.Point);
        width = Target();
        Place();

        menu = new ContextMenu(new[] {
            new MenuItem("Open ARIA", delegate { Send("open"); }),
            new MenuItem("Talk to ARIA", delegate { Send("talk"); }),
            new MenuItem("Hide the island", delegate { Send("hide"); }),
        });
        MouseUp += OnMouseUp;

        timer.Interval = 33;
        timer.Tick += delegate { Step(); };
        timer.Start();
    }

    // Never take focus from the app you are typing in, and stay off Alt+Tab.
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams
    {
        get
        {
            var cp = base.CreateParams;
            cp.ExStyle |= 0x80 | 0x08000000 | 0x8; // TOOLWINDOW | NOACTIVATE | TOPMOST
            return cp;
        }
    }

    void OnMouseUp(object sender, MouseEventArgs e)
    {
        if (e.Button == MouseButtons.Right) { menu.Show(this, e.Location); return; }
        if (e.Button != MouseButtons.Left) return;
        Send(state == "thinking" || state == "speaking" ? "stop" : "talk");
    }

    static void Send(string cmd)
    {
        try { File.WriteAllText(CmdFile, cmd); } catch (Exception) { }
    }

    void Read()
    {
        try
        {
            var t = File.GetLastWriteTimeUtc(StateFile);
            if (t == fileTime && (DateTime.UtcNow - lastRead).TotalSeconds < 2) return;
            fileTime = t; lastRead = DateTime.UtcNow;
            string text;
            using (var fs = new FileStream(StateFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var r = new StreamReader(fs, Encoding.UTF8)) text = r.ReadToEnd();
            var map = new Dictionary<string, string>();
            foreach (var line in text.Split('\n'))
            {
                int i = line.IndexOf('=');
                if (i > 0) map[line.Substring(0, i).Trim()] = line.Substring(i + 1).TrimEnd('\r');
            }
            string v;
            if (map.TryGetValue("state", out v) && v.Length > 0) state = v;
            heard = map.TryGetValue("heard", out v) ? v : "";
            float lv;
            if (map.TryGetValue("level", out v) && float.TryParse(v, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out lv)) level = lv;
            show = !map.TryGetValue("show", out v) || v != "0";
            if (map.TryGetValue("quit", out v) && v == "1") Close();
            // the app stopped writing (closed or crashed): look idle and grey
            if ((DateTime.UtcNow - t).TotalSeconds > 15 && state != "starting") state = "offline";
        }
        catch (Exception) { state = "starting"; }
    }

    static bool Busy(string s) { return s == "hearing" || s == "follow" || s == "thinking" || s == "speaking"; }
    static bool Meter(string s) { return s == "hearing" || s == "follow" || s == "speaking"; }
    static bool ShowsWords(string s) { return s == "thinking" || s == "speaking"; }

    static string Label(string s)
    {
        switch (s)
        {
            case "starting": return "Starting";
            case "paused": return "Mic off";
            case "error": return "Mic problem";
            case "offline": return "ARIA is off";
            case "hearing": case "follow": return "Listening";
            case "thinking": return "Thinking";
            case "speaking": return "Speaking";
            default: return "ARIA";
        }
    }

    float Target()
    {
        using (var g = CreateGraphics())
        {
            float w = 16 * k * 2 + 16 * k + g.MeasureString(Label(state), bold).Width;
            if (Meter(state)) w += 34 * k;
            if (heard.Length > 0 && ShowsWords(state)) w += 12 * k + Math.Min(g.MeasureString(heard, regular).Width, 260 * k);
            return Math.Min(w, 460 * k);
        }
    }

    void Place()
    {
        var screen = Screen.PrimaryScreen.Bounds;
        int w = (int)Math.Round(width), h = (int)Math.Round(38 * k);
        var b = new Rectangle(screen.X + (screen.Width - w) / 2, screen.Y + (int)Math.Round(8 * k), w, h);
        if (Bounds != b)
        {
            Bounds = b;
            using (var path = Pill(new RectangleF(0, 0, w, h))) Region = new Region(path);
        }
    }

    static GraphicsPath Pill(RectangleF r)
    {
        var p = new GraphicsPath();
        float d = r.Height;
        p.AddArc(r.X, r.Y, d, d, 90, 180);
        p.AddArc(r.Right - d, r.Y, d, d, 270, 180);
        p.CloseFigure();
        return p;
    }

    void Step()
    {
        Read();
        if (show != Visible) { if (show) Show(); else Hide(); }
        if (!show) return;
        tick++;
        float goal = Target();
        width += (goal - width) * 0.28f; // eases toward its size, like a spring
        if (Math.Abs(goal - width) < 0.5f) width = goal;
        Place();
        if (tick % 30 == 0) TopMost = true; // stay above other always-on-top windows
        if (Busy(state) || width != goal || state == "starting") Invalidate();
        timer.Interval = Busy(state) || width != goal ? 33 : 150; // light at rest
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        var g = e.Graphics;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        float w = Width, h = Height, cy = h / 2f;
        using (var path = Pill(new RectangleF(0.5f, 0.5f, w - 1, h - 1)))
        using (var pen = new Pen(Ring, 1)) g.DrawPath(pen, path);

        float x = 16 * k, right = w - 16 * k;
        if (state == "thinking")
        {
            for (int i = 0; i < 3; i++)
            {
                float dy = (float)(2.5 * k * Math.Sin(tick / 3.0 - i * 0.9)), r = 2 * k;
                using (var b = new SolidBrush(Accent)) g.FillEllipse(b, x + i * 5.5f * k, cy - r + dy, 2 * r, 2 * r);
            }
            x += 18 * k;
        }
        else
        {
            float r = 4 * k;
            Color dot = state == "hearing" || state == "follow" ? Red : state == "speaking" ? Accent : state == "error" ? Red : Grey;
            using (var b = new SolidBrush(dot)) g.FillEllipse(b, x, cy - r, 2 * r, 2 * r);
            x += 2 * r + 8 * k;
        }

        string label = Label(state);
        var size = g.MeasureString(label, bold);
        var at = new PointF(x, cy - size.Height / 2f);
        if (state == "thinking" || state == "starting")
        {
            // a light that sweeps across the word
            float span = size.Width + 80 * k, sweep = x - 40 * k + (tick * 4 * k) % span;
            using (var b = new LinearGradientBrush(new PointF(sweep - 30 * k, 0), new PointF(sweep + 30 * k, 0), Color.FromArgb(138, 141, 147), Color.FromArgb(138, 141, 147)))
            {
                var blend = new ColorBlend(3);
                blend.Colors = new[] { Color.FromArgb(138, 141, 147), Color.White, Color.FromArgb(138, 141, 147) };
                blend.Positions = new[] { 0f, 0.5f, 1f };
                b.InterpolationColors = blend;
                b.WrapMode = WrapMode.TileFlipX;
                using (var solid = new SolidBrush(Color.FromArgb(138, 141, 147)))
                    g.DrawString(label, bold, solid, at);
                var clip = g.Clip;
                g.SetClip(new RectangleF(sweep - 30 * k, 0, 60 * k, h));
                g.DrawString(label, bold, b, at);
                g.Clip = clip;
            }
        }
        else
        {
            using (var b = new SolidBrush(Color.White)) g.DrawString(label, bold, b, at);
        }
        x += size.Width + 8 * k;

        if (Meter(state))
        {
            right -= 26 * k;
            float[] shape = { 0.55f, 0.85f, 1f, 0.8f, 0.6f };
            float lv = Meter(state) && state != "speaking" ? level : 0.5f;
            using (var b = new SolidBrush(Accent))
            {
                for (int i = 0; i < 5; i++)
                {
                    float wob = (float)(0.65 + 0.35 * Math.Sin(tick / 2.2 + i * 1.7));
                    float bh = Math.Max(0.18f, Math.Min(1f, lv * 1.6f) * shape[i] * wob) * 16 * k;
                    float bx = right + 6 * k + i * 5 * k;
                    using (var p = Pill(new RectangleF(bx, cy - bh / 2, 3 * k, Math.Max(bh, 3 * k)))) g.FillPath(b, p);
                }
            }
            right -= 6 * k;
        }

        if (heard.Length > 0 && ShowsWords(state) && right - x > 30 * k)
        {
            var box = new RectangleF(x, 0, right - x, h);
            using (var b = new SolidBrush(Words))
            using (var f = new StringFormat(StringFormatFlags.NoWrap))
            {
                f.LineAlignment = StringAlignment.Center;
                f.Trimming = StringTrimming.EllipsisCharacter;
                g.DrawString(heard, regular, b, box, f);
            }
        }
    }
}
