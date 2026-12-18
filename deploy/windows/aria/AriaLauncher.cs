// ARIA.exe: starts ARIA's desktop app (tray, floating orb, Right Shift to talk)
// from the repository it sits in. Built by build-aria-exe.ps1 with the C# compiler
// that ships with Windows; no extra tools needed.
using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

static class AriaLauncher
{
    [STAThread]
    static void Main()
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string py = Path.Combine(root, ".venv", "Scripts", "pythonw.exe");
        if (!File.Exists(py))
        {
            MessageBox.Show(
                "ARIA is not installed in this folder yet.\n\nRun deploy\\windows\\aria\\setup-aria.ps1 first.",
                "ARIA", MessageBoxButtons.OK, MessageBoxIcon.Information);
            return;
        }
        var psi = new ProcessStartInfo(py, "-m ultron.ultron_desktop --open")
        {
            WorkingDirectory = root,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        Process.Start(psi);
    }
}
