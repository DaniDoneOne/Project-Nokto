// Mouse, keyboard and windows for NOKTO. Windows compiles this at the first use, with a compiler that knows C# 5 only.
// It reads one order per line (fields with tabs between them) and answers each with one line of JSON.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class NoktoPc
{
    [StructLayout(LayoutKind.Sequential)] public struct Spot { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct Mouse { public int X, Y, Data; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] struct Key { public ushort Code, Scan; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Explicit)] struct Either { [FieldOffset(0)] public Mouse Mouse; [FieldOffset(0)] public Key Key; }
    [StructLayout(LayoutKind.Sequential)] struct Input { public uint Kind; public Either Data; }
    delegate bool Visit(IntPtr window, IntPtr extra);

    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Spot spot);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int which);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int how);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visit visit, IntPtr extra);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Spot spot);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr window, uint which);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);

    /// <summary>Reads names and places of buttons and fields. Lives in ui.cs, because it needs more of Windows.</summary>
    public static Func<string, int, int, string> Eyes;

    public static IntPtr Front() { return GetForegroundWindow(); }

    public static string Quote(string text)
    {
        StringBuilder json = new StringBuilder("\"");
        foreach (char c in text ?? "")
        {
            if (c == '"' || c == '\\') json.Append('\\').Append(c);
            else if (c < ' ' || c > '~') json.Append("\\u").Append(((int)c).ToString("x4"));
            else json.Append(c);
        }
        return json.Append('"').ToString();
    }

    static string Describe(IntPtr window)
    {
        StringBuilder title = new StringBuilder(300), kind = new StringBuilder(100);
        GetWindowText(window, title, 300);
        GetClassName(window, kind, 100);
        uint process;
        GetWindowThreadProcessId(window, out process);
        string app = "";
        try { using (Process owner = Process.GetProcessById((int)process)) app = owner.ProcessName; } catch (Exception) { }
        return "{\"id\":" + window.ToInt64() + ",\"title\":" + Quote(title.ToString()) + ",\"app\":" + Quote(app) + ",\"kind\":" + Quote(kind.ToString())
            + ",\"pid\":" + process + ",\"minimized\":" + (IsIconic(window) ? "true" : "false") + ",\"active\":" + (window == GetForegroundWindow() ? "true" : "false") + "}";
    }

    static string Windows()
    {
        List<string> found = new List<string>();
        EnumWindows(delegate (IntPtr window, IntPtr extra)
        {
            StringBuilder title = new StringBuilder(10);
            int hidden = 0;
            // Store apps that sleep keep an invisible window.
            try { DwmGetWindowAttribute(window, 14, out hidden, 4); } catch (Exception) { }
            bool tool = (GetWindowLong(window, -20) & 0x80) != 0;
            if (IsWindowVisible(window) && hidden == 0 && !tool && GetWindowText(window, title, 10) > 0) found.Add(Describe(window));
            return found.Count < 60;
        }, IntPtr.Zero);
        return "[" + string.Join(",", found.ToArray()) + "]";
    }

    static void Send(params Input[] inputs)
    {
        if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(Input))) != inputs.Length) throw new Exception("Windows did not let NOKTO act there. The program may run as administrator.");
    }
    static Input Button(uint flags, int data) { Input input = new Input(); input.Data.Mouse.Flags = flags; input.Data.Mouse.Data = data; return input; }
    static Input Press(ushort code, ushort scan, uint flags) { Input input = new Input(); input.Kind = 1; input.Data.Key.Code = code; input.Data.Key.Scan = scan; input.Data.Key.Flags = flags; return input; }
    /// <summary>Arrows, Home, Delete, the Windows key and the media keys count as extended.</summary>
    static uint Extended(ushort code) { return (code >= 0x21 && code <= 0x2E) || code == 0x5B || (code >= 0xA6 && code <= 0xB7) ? 1u : 0u; }

    static void Click(int x, int y, string button, int times)
    {
        SetCursorPos(x, y);
        Thread.Sleep(60);
        uint down = button == "right" ? 0x8u : button == "middle" ? 0x20u : 0x2u;
        for (int time = 0; time < times; time += 1)
        {
            Send(Button(down, 0));
            Thread.Sleep(30);
            Send(Button(down * 2, 0));
            Thread.Sleep(60);
        }
    }

    static void Hold(string codes)
    {
        List<ushort> keys = new List<ushort>();
        foreach (string code in codes.Split(',')) keys.Add(ushort.Parse(code));
        foreach (ushort key in keys) { Send(Press(key, 0, Extended(key))); Thread.Sleep(15); }
        keys.Reverse();
        foreach (ushort key in keys) { Send(Press(key, 0, Extended(key) | 2)); Thread.Sleep(15); }
    }

    static void Type(string text)
    {
        foreach (char c in text)
        {
            if (c == '\n') Hold("13");
            else if (c == '\t') Hold("9");
            else Send(Press(0, c, 4), Press(0, c, 6));
            // Slow programs lose letters that come all at once.
            Thread.Sleep(6);
        }
    }

    static void Show(IntPtr window, string how)
    {
        if (!IsWindow(window)) throw new Exception("That window is gone.");
        if (how == "close") { PostMessage(window, 0x10, IntPtr.Zero, IntPtr.Zero); return; }
        if (how == "minimize") { ShowWindow(window, 6); return; }
        if (how == "maximize") ShowWindow(window, 3); else if (IsIconic(window)) ShowWindow(window, 9);
        // Windows lets a program change the front window only after a key press, so this taps a key that no program uses.
        if (GetForegroundWindow() != window) { Hold("255"); SetForegroundWindow(window); }
    }

    static bool held;
    static bool Down(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }
    /// <summary>Whether any letter, digit or sign is being typed. Nobody hears which one.</summary>
    static bool Typing()
    {
        for (int key = 0x30; key <= 0xE2; key += 1)
            if ((key <= 0x5A || (key >= 0x60 && key <= 0x6F) || key >= 0xBA) && (key < 0xC1 || key > 0xDA) && Down(key)) return true;
        return Down(0x20) || Down(0x08);
    }
    /// <summary>Waits a short time for what a guide has asked the user to do. Runs only while a guide is on the screen.</summary>
    static string Watch(int ms, string what)
    {
        // The left button, or the right one for people who have them swapped.
        int button = GetSystemMetrics(23) != 0 ? 2 : 1, end = Environment.TickCount + ms;
        List<int> keys = new List<int>();
        if (what != "typing") foreach (string code in what.Split(new char[] { ',' }, StringSplitOptions.RemoveEmptyEntries)) keys.Add(int.Parse(code));
        do
        {
            short state = GetAsyncKeyState(button);
            bool down = (state & 0x8000) != 0, pressed = (state & 1) != 0 || (down && !held);
            held = down;
            if (pressed && ms > 0)
            {
                Spot spot;
                GetCursorPos(out spot);
                uint process;
                GetWindowThreadProcessId(GetAncestor(WindowFromPoint(spot), 2), out process);
                string element = "null";
                try { if (Eyes != null) element = Eyes("element", spot.X, spot.Y); } catch (Exception) { }
                return "{\"kind\":\"click\",\"x\":" + spot.X + ",\"y\":" + spot.Y + ",\"pid\":" + process + ",\"element\":" + element + "}";
            }
            if (keys.Count > 0 && keys.TrueForAll(Down)) return "{\"kind\":\"keys\"}";
            if (what == "typing" && Typing()) { Thread.Sleep(60); return "{\"kind\":\"typed\"}"; }
            if (ms > 0) Thread.Sleep(12);
        } while (Environment.TickCount - end < 0);
        return "{\"kind\":\"none\"}";
    }

    static string Do(string[] order)
    {
        // Positions are real pixels, whatever the scaling of the screen.
        try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (Exception) { }
        switch (order[1])
        {
            case "windows": return Windows();
            case "active": return Describe(GetForegroundWindow());
            case "at": Spot spot = new Spot(); spot.X = int.Parse(order[2]); spot.Y = int.Parse(order[3]); return Describe(GetAncestor(WindowFromPoint(spot), 2));
            case "click": Click(int.Parse(order[2]), int.Parse(order[3]), order[4], int.Parse(order[5])); return "true";
            case "scroll": SetCursorPos(int.Parse(order[2]), int.Parse(order[3])); Thread.Sleep(40); Send(Button(0x800, int.Parse(order[4]) * 120)); return "true";
            case "type": Type(order[2]); return "true";
            case "keys": Hold(order[2]); return "true";
            case "window": Show(new IntPtr(long.Parse(order[2])), order[3]); return "true";
            case "watch": return Watch(int.Parse(order[2]), order.Length > 3 ? order[3] : "");
            case "text": return Eyes == null ? "\"\"" : Eyes("text", 0, 0);
            case "elements": return Eyes == null ? "[]" : Eyes("elements", 0, 0);
            case "focused": return Eyes == null ? "null" : Eyes("focused", 0, 0);
            case "element": return Eyes == null ? "null" : Eyes("element", int.Parse(order[2]), int.Parse(order[3]));
            default: throw new Exception("Unknown order.");
        }
    }

    static string Plain(string field)
    {
        StringBuilder text = new StringBuilder();
        for (int at = 0; at < field.Length; at += 1)
        {
            if (field[at] != '\\') text.Append(field[at]);
            else { text.Append((char)Convert.ToInt32(field.Substring(at + 1, 4), 16)); at += 4; }
        }
        return text.ToString();
    }

    public static void Loop()
    {
        TextReader orders = Console.In;
        TextWriter answers = Console.Out;
        answers.WriteLine("{\"id\":0,\"data\":" + (Eyes == null ? "false" : "true") + "}");
        answers.Flush();
        for (string line = orders.ReadLine(); line != null; line = orders.ReadLine())
        {
            string[] order = line.Split('\t');
            for (int at = 0; at < order.Length; at += 1) order[at] = Plain(order[at]);
            string answer;
            try { answer = "\"data\":" + Do(order); } catch (Exception problem) { answer = "\"error\":" + Quote(problem.Message); }
            answers.WriteLine("{\"id\":" + order[0] + "," + answer + "}");
            answers.Flush();
        }
    }
}
