param([Parameter(Mandatory)][string]$Title)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class TestFileDialog {
    private delegate bool Visit(IntPtr child, IntPtr context);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Visit visit, IntPtr context);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, Visit visit, IntPtr context);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out int process);
    [DllImport("user32.dll")] private static extern int GetDlgCtrlID(IntPtr child);
    [DllImport("user32.dll")] private static extern IntPtr GetParent(IntPtr child);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr child);
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool PostMessage(IntPtr child, uint message, IntPtr arg, IntPtr data);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr child, StringBuilder name, int capacity);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr child, StringBuilder name, int capacity);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessageTimeout(IntPtr child, uint message, IntPtr arg, string text,
        uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr SendMessageTimeout(IntPtr child, uint message, IntPtr arg, StringBuilder text,
        uint flags, uint timeout, out IntPtr result);

    public static IntPtr Find(int owner, string title) {
        IntPtr found = IntPtr.Zero;
        var text = new StringBuilder(256);
        EnumWindows((window, _) => {
            int process;
            GetWindowThreadProcessId(window, out process);
            if (process != owner || !IsWindowVisible(window)) return true;
            GetClassName(window, text, text.Capacity);
            if (text.ToString() != "#32770") return true;
            GetWindowText(window, text, text.Capacity);
            if (text.ToString() != title) return true;
            found = window;
            return false;
        }, IntPtr.Zero);
        return found;
    }

    public static bool SetFileName(IntPtr dialog, string path) {
        bool set = false;
        var name = new StringBuilder(64);
        EnumChildWindows(dialog, (child, _) => {
            GetClassName(child, name, name.Capacity);
            if (name.ToString() != "Edit") return true;
            IntPtr parent = GetParent(child);
            if (GetDlgCtrlID(child) != 1001 && GetDlgCtrlID(child) != 1148 &&
                GetDlgCtrlID(parent) != 1148 && GetDlgCtrlID(GetParent(parent)) != 1148) return true;
            GetClassName(parent, name, name.Capacity);
            if (name.ToString() == "ComboBox") {
                IntPtr ignored;
                SendMessageTimeout(parent, 0x000C, IntPtr.Zero, path, 2, 3000, out ignored);
            }
            IntPtr result;
            var value = new StringBuilder(path.Length + 1);
            set = SendMessageTimeout(child, 0x000C, IntPtr.Zero, path, 2, 3000, out result) != IntPtr.Zero &&
                SendMessageTimeout(child, 0x000D, (IntPtr)value.Capacity, value, 2, 3000, out result) != IntPtr.Zero &&
                value.ToString() == path;
            return !set;
        }, IntPtr.Zero);
        return set;
    }

    public static string DescribeEditors(IntPtr dialog) {
        var result = new StringBuilder();
        var name = new StringBuilder(64);
        EnumChildWindows(dialog, (child, _) => {
            GetClassName(child, name, name.Capacity);
            if (name.ToString().Contains("Edit") || name.ToString().Contains("ComboBox"))
                result.AppendFormat("{0}={1} (parent {2}); ", name, GetDlgCtrlID(child), GetDlgCtrlID(GetParent(child)));
            return true;
        }, IntPtr.Zero);
        return result.ToString();
    }
}
'@
$deadline = [datetime]::UtcNow.AddSeconds(8)
do {
    $handle = [TestFileDialog]::Find([int]$env:STUDIO_TEST_PID, $Title)
    if ($handle -ne [IntPtr]::Zero) { break }
    Start-Sleep -Milliseconds 100
} while ([datetime]::UtcNow -lt $deadline)
if ($handle -eq [IntPtr]::Zero) { throw "File dialog not found for test instance: $Title" }
$button = 2
if ($env:STUDIO_TEST_FILE) {
    while (![TestFileDialog]::SetFileName($handle, $env:STUDIO_TEST_FILE)) {
        if ([datetime]::UtcNow -ge $deadline) {
            throw "Could not set the file name: $Title ($([TestFileDialog]::DescribeEditors($handle)))"
        }
        Start-Sleep -Milliseconds 100
    }
    $button = 1
}
if (![TestFileDialog]::PostMessage($handle, 0x0111, [IntPtr]$button, [IntPtr]::Zero)) {
    throw "File dialog command failed: $Title ($button)"
}
while ([TestFileDialog]::IsWindowVisible($handle)) {
    if ([datetime]::UtcNow -ge $deadline) {
        throw "File dialog did not close: $Title"
    }
    Start-Sleep -Milliseconds 100
}
