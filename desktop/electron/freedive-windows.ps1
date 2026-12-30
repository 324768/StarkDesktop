# Windows PowerShell 5.1. The caller supplies only JSON over stdin, never code.
param([switch]$ReadOnly)
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
if (!$ReadOnly) { $request = [Console]::ReadLine() | ConvertFrom-Json }

function Write-Result($data) {
    [Console]::WriteLine((ConvertTo-Json -InputObject $data -Depth 5 -Compress))
}

if (!$ReadOnly -and $request.op -eq 'open') {
    try {
        $target = switch -CaseSensitive ($request.app) {
            'calculator' { "$env:SystemRoot\System32\calc.exe" }
            'notepad'    { "$env:SystemRoot\System32\notepad.exe" }
            'explorer'   { "$env:SystemRoot\explorer.exe" }
            'paint'      { "$env:SystemRoot\System32\mspaint.exe" }
            'settings'   { 'ms-settings:' }
            default      { throw 'launch' }
        }
        # These are interactive applications explicitly requested by the user.
        Start-Process -FilePath $target -WindowStyle Normal
        # calc.exe can exit successfully even when activation of the packaged
        # calculator failed. Do not report the launcher itself as the app.
        if ($request.app -eq 'calculator') {
            for ($i = 0; $i -lt 24; $i++) {
                if (Get-Process -Name CalculatorApp, Calculator, Win32Calc -ErrorAction SilentlyContinue) { break }
                Start-Sleep -Milliseconds 200
            }
            if ($i -eq 24) { throw 'launch' }
        }
        Write-Result @{ ok = $true }
    } catch {
        Write-Result @{ error = 'launch' }
    }
    exit
}

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
$references = @(
    [System.Windows.Automation.AutomationElement].Assembly.Location
    [System.Windows.Automation.AutomationProperty].Assembly.Location
    [System.Windows.Rect].Assembly.Location
)
Add-Type -ReferencedAssemblies $references -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Automation;

public static class Freedive {
    public static uint HostPid;
    public static string ExpectedTitle;
    delegate bool EnumProc(IntPtr hwnd, IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetShellWindow();
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int size);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr hwnd, uint attr, out uint value, int size);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr hwnd, int cmd);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern uint SendInput(uint count, INPUT[] inputs, int size);

    public class Window {
        public string hwnd;
        public string title;
    }
    public class Control {
        public string id;
        public string name;
        public string type;
    }
    static string Title(IntPtr h) {
        uint pid, cloaked;
        if (h == GetShellWindow() || !IsWindowVisible(h) || GetAncestor(h, 2) != h ||
            GetWindowThreadProcessId(h, out pid) == 0 || pid == HostPid ||
            (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0)) return "";
        var s = new StringBuilder(161);
        GetWindowText(h, s, s.Capacity);
        return s.ToString().Trim();
    }
    public static List<Window> Windows() {
        var list = new List<Window>();
        EnumWindows(delegate(IntPtr h, IntPtr _) {
            string title = Title(h);
            if (title.Length > 0) list.Add(new Window { hwnd = h.ToString(), title = title });
            return list.Count < 60;
        }, IntPtr.Zero);
        return list;
    }
    static string CheckTarget(IntPtr h) {
        string title = Title(h);
        if (title.Length == 0 || (!String.IsNullOrEmpty(ExpectedTitle) && ExpectedTitle != title))
            throw new Exception("window");
        return title;
    }
    static void CheckFocus(IntPtr h) {
        CheckTarget(h);
        if (GetForegroundWindow() != h || IsIconic(h)) throw new Exception("focus");
    }
    public static string Target(IntPtr h, bool activate) {
        string title = CheckTarget(h);
        if (activate) {
            if (IsIconic(h)) {
                ShowWindowAsync(h, 9);
                for (int n = 0; n < 20 && IsIconic(h); n++) Thread.Sleep(25);
                CheckTarget(h);
            }
            if (GetForegroundWindow() != h && !SetForegroundWindow(h)) {
                try { AutomationElement.FromHandle(h).SetFocus(); }
                catch (InvalidOperationException) { /* Verify foreground below. */ }
            }
            for (int n = 0; n < 20 && GetForegroundWindow() != h; n++) Thread.Sleep(25);
            CheckFocus(h);
        }
        return title;
    }

    // Walk a bounded portion of one window. Never read ValuePattern, document
    // contents or password controls. A changed label invalidates an earlier id.
    static string Id(AutomationElement el, string name, string type) {
        var runtime = el.GetRuntimeId();
        if (runtime == null || runtime.Length == 0) return null;
        string data = el.Current.ProcessId + ":" + String.Join(".", runtime) + ":" + type + ":" + name;
        using (var hash = SHA256.Create()) {
            var bytes = hash.ComputeHash(Encoding.UTF8.GetBytes(data));
            return BitConverter.ToString(bytes, 0, 12).Replace("-", "").ToLowerInvariant();
        }
    }
    static void Click(IntPtr h, AutomationElement el) {
        if (!el.Current.IsEnabled) throw new Exception("control");
        object pattern;
        CheckFocus(h);
        if (el.TryGetCurrentPattern(InvokePattern.Pattern, out pattern)) ((InvokePattern)pattern).Invoke();
        else if (el.TryGetCurrentPattern(TogglePattern.Pattern, out pattern)) ((TogglePattern)pattern).Toggle();
        else if (el.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern)) ((SelectionItemPattern)pattern).Select();
        else if (el.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pattern)) {
            var menu = (ExpandCollapsePattern)pattern;
            if (menu.Current.ExpandCollapseState == ExpandCollapseState.Expanded) menu.Collapse();
            else menu.Expand();
        } else if (el.Current.IsKeyboardFocusable) el.SetFocus();
        else throw new Exception("control");
    }
    public static List<Control> Controls(IntPtr h, string op, string id, string direction) {
        var list = new List<Control>();
        var walker = TreeWalker.ControlViewWalker;
        var q = new Queue<AutomationElement>();
        q.Enqueue(AutomationElement.FromHandle(h));
        int scanned = 0;
        while (q.Count > 0 && list.Count < 80) {
            var el = q.Dequeue();
            try {
                var info = el.Current;
                if (info.IsPassword) continue;
                if (!info.IsOffscreen) {
                    object pattern;
                    if (op == "scroll" && el.TryGetCurrentPattern(ScrollPattern.Pattern, out pattern)) {
                        var scroll = (ScrollPattern)pattern;
                        if (scroll.Current.VerticallyScrollable) {
                            CheckFocus(h);
                            scroll.Scroll(ScrollAmount.NoAmount, direction == "up" ? ScrollAmount.LargeDecrement : ScrollAmount.LargeIncrement);
                            return list;
                        }
                    }
                    if (op != "scroll" && info.ControlType != ControlType.Window) {
                        string type = info.ControlType.ProgrammaticName.Replace("ControlType.", "");
                        string name = (info.Name ?? "").Trim();
                        if (name == "" && (type == "Edit" || type == "Document")) name = type;
                        if (name != "") {
                            string token = Id(el, name, type);
                            if (token != null && op == "click" && token == id) {
                                Click(h, el);
                                return list;
                            }
                            if (token != null) list.Add(new Control {id = token, type = type, name = name.Substring(0, Math.Min(name.Length, 120))});
                        }
                    }
                }
                if (scanned < 320) {
                    var child = walker.GetFirstChild(el);
                    while (child != null && scanned < 320) {
                        q.Enqueue(child);
                        scanned++;
                        child = walker.GetNextSibling(child);
                    }
                }
            } catch (ElementNotAvailableException) { /* Transient item, skip it. */ }
        }
        if (op == "click") throw new Exception("control");
        if (op == "scroll") throw new Exception("scroll");
        return list;
    }

    // INPUT's largest union member is MOUSEINPUT (24/32 bytes on x86/x64).
    [StructLayout(LayoutKind.Sequential)]
    struct INPUT {
        public uint kind;
        public KEYBDINPUT keyboard;
        public uint padding1, padding2;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct KEYBDINPUT {
        public ushort vk, scan;
        public uint flags, time;
        public UIntPtr extra;
    }
    static INPUT Stroke(ushort vk, ushort scan, bool up) {
        uint flags = (vk == 0 ? 4U : (vk >= 0x25 && vk <= 0x28 ? 1U : 0U)) | (up ? 2U : 0U);
        return new INPUT { kind = 1, keyboard = new KEYBDINPUT { vk = vk, scan = scan, flags = flags } };
    }
    static AutomationElement CheckInput(IntPtr h, bool typing) {
        var input = AutomationElement.FocusedElement;
        var root = AutomationElement.FromHandle(h);
        if (input == null || !input.Current.IsEnabled) throw new Exception("input");
        if (typing && input.Current.ControlType != ControlType.Edit && input.Current.ControlType != ControlType.Document)
            throw new Exception("input");
        // Check the complete focus ancestry, including password field containers.
        var el = input;
        for (int n = 0; n < 60 && el != null; n++, el = TreeWalker.RawViewWalker.GetParent(el)) {
            if (el.Current.IsPassword) throw new Exception("input");
            if (Automation.Compare(root, el)) {
                if (input.Current.HasKeyboardFocus && !input.Current.IsPassword) return input;
                break;
            }
        }
        throw new Exception("input");
    }
    public static void Input(IntPtr h, string text, string key) {
        var records = new List<INPUT>();
        if (key == "") {
            if (text.Length == 0 || text.Length > 2048) throw new Exception("input");
            foreach (char ch in text) {
                if (Char.IsControl(ch)) throw new Exception("input");
                records.Add(Stroke(0, ch, false));
                records.Add(Stroke(0, ch, true));
            }
        } else {
            var codes = new Dictionary<string, ushort> {
                {"enter", 13}, {"tab", 9}, {"escape", 27}, {"backspace", 8},
                {"left", 37}, {"up", 38}, {"right", 39}, {"down", 40},
                {"ctrl+a", 65}, {"ctrl+c", 67}, {"ctrl+f", 70}, {"ctrl+s", 83}, {"ctrl+v", 86}
            };
            ushort vk = codes[key];
            bool ctrl = key.StartsWith("ctrl+");
            if (ctrl) records.Add(Stroke(17, 0, false));
            records.Add(Stroke(vk, 0, false));
            records.Add(Stroke(vk, 0, true));
            if (ctrl) records.Add(Stroke(17, 0, true));
        }
        var original = CheckInput(h, key == "");
        // A user shortcut may still be winding down. Never release physical
        // keys or retry SendInput, and never follow focus into another field.
        if (ModifiersDown()) {
            for (int n = 0; n < 20 && ModifiersDown(); n++) {
                Thread.Sleep(25);
                CheckFocus(h);
            }
            if (ModifiersDown()) throw new Exception("busy");
            if (!Automation.Compare(original, CheckInput(h, key == ""))) throw new Exception("input");
        }
        CheckFocus(h);
        if (ModifiersDown()) throw new Exception("busy");
        if (SendInput((uint)records.Count, records.ToArray(), Marshal.SizeOf(typeof(INPUT))) != records.Count)
            throw new Exception("blocked");
    }
    static bool ModifiersDown() {
        foreach (int vk in new int[] { 16, 17, 18, 91, 92 }) {
            if (GetAsyncKeyState(vk) < 0) return true;
        }
        return false;
    }
}
'@

function Invoke-FreediveAction($request) {
  try {
    if ($ReadOnly -and $request.op -cnotin @('windows', 'inspect')) { throw 'invalid' }
    [Freedive]::HostPid = [uint32]$request.hostPid
    [Freedive]::ExpectedTitle = [string]$request.title
    $op = $request.op
    if ($op -eq 'windows') {
        Write-Result @{ ok = $true; windows = [Freedive]::Windows().ToArray() }
    } else {
        $h = [IntPtr]::new([long]$request.hwnd)
        $title = [Freedive]::Target($h, ($op -ne 'inspect'))
        $result = @{ ok = $true; hwnd = $request.hwnd; title = $title }
        switch ($op) {
            'focus'   { }
            'inspect' { $result.controls = [Freedive]::Controls($h, $op, '', '').ToArray() }
            'click'   { $null = [Freedive]::Controls($h, $op, $request.id, '') }
            'scroll'  { $null = [Freedive]::Controls($h, $op, '', $request.direction) }
            'key'     { [Freedive]::Input($h, '', $request.key) }
            'type'    { [Freedive]::Input($h, $request.text, '') }
            default   { throw 'invalid' }
        }
        Write-Result $result
    }
  } catch {
    $reason = $_.Exception.GetBaseException().Message
    if ($reason -notin @('window', 'focus', 'control', 'scroll', 'input', 'busy', 'blocked')) { $reason = 'runtime' }
    Write-Result @{ error = $reason }
  } finally {
    [Freedive]::ExpectedTitle = $null
  }
}

if ($ReadOnly) {
    # Reuse the compiled adapter, never a title, UIA element or observation.
    while ($null -ne ($line = [Console]::ReadLine())) {
        Invoke-FreediveAction (ConvertFrom-Json -InputObject $line)
        $line = $null
    }
} else {
    Invoke-FreediveAction $request
}
