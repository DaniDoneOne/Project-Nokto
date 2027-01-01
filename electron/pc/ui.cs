// Reads what is in the window in front, through the interface that Windows offers to screen readers.
using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Text;

public static class NoktoEyes
{
    static readonly ControlType[] Useful =
    {
        ControlType.Button, ControlType.Edit, ControlType.Hyperlink, ControlType.MenuItem, ControlType.ListItem, ControlType.TabItem, ControlType.CheckBox, ControlType.RadioButton,
        ControlType.ComboBox, ControlType.TreeItem, ControlType.Document, ControlType.SplitButton, ControlType.Slider, ControlType.DataItem, ControlType.Text,
    };

    static CacheRequest Facts()
    {
        CacheRequest facts = new CacheRequest();
        facts.AutomationElementMode = AutomationElementMode.None;
        foreach (AutomationProperty fact in new AutomationProperty[] { AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.BoundingRectangleProperty, AutomationElement.IsPasswordProperty, AutomationElement.ProcessIdProperty, ValuePattern.ValueProperty }) facts.Add(fact);
        return facts;
    }

    static string Describe(AutomationElement element)
    {
        AutomationElement.AutomationElementInformation facts = element.Cached;
        Rect area = facts.BoundingRectangle;
        bool there = !area.IsEmpty && area.Width > 1 && area.Height > 1;
        string value = facts.IsPassword ? "" : element.GetCachedPropertyValue(ValuePattern.ValueProperty) as string;
        return "{\"name\":" + NoktoPc.Quote(Short(facts.Name)) + ",\"role\":" + NoktoPc.Quote(facts.ControlType.ProgrammaticName.Replace("ControlType.", "")) + ",\"value\":" + NoktoPc.Quote(Short(value))
            + ",\"x\":" + (there ? (int)(area.X + area.Width / 2) : -1) + ",\"y\":" + (there ? (int)(area.Y + area.Height / 2) : -1)
            + ",\"w\":" + (there ? (int)area.Width : 0) + ",\"h\":" + (there ? (int)area.Height : 0) + ",\"pid\":" + facts.ProcessId + ",\"password\":" + (facts.IsPassword ? "true" : "false") + "}";
    }
    static string Short(string text) { return text == null ? "" : text.Length > 160 ? text.Substring(0, 160) : text; }

    /// <summary>What can be read in the field or console in front, without passwords. Only its end, because that is where somebody types.</summary>
    static string Written()
    {
        AutomationElement at = AutomationElement.FocusedElement;
        object pattern;
        if (at == null || at.Current.IsPassword || !at.TryGetCurrentPattern(TextPattern.Pattern, out pattern)) return "";
        System.Text.StringBuilder text = new System.Text.StringBuilder();
        foreach (TextPatternRange range in ((TextPattern)pattern).GetVisibleRanges()) text.Append(range.GetText(8000)).Append('\n');
        return text.Length > 3000 ? text.ToString(text.Length - 3000, 3000) : text.ToString();
    }

    static string Look(string what, int x, int y)
    {
        if (what == "text") return NoktoPc.Quote(Written());
        using (Facts().Activate())
        {
            if (what == "focused") { AutomationElement focused = AutomationElement.FocusedElement; return focused == null ? "null" : Describe(focused); }
            if (what == "element") { AutomationElement under = AutomationElement.FromPoint(new Point(x, y)); return under == null ? "null" : Describe(under); }
            AutomationElement window = AutomationElement.FromHandle(NoktoPc.Front());
            List<Condition> kinds = new List<Condition>();
            foreach (ControlType kind in Useful) kinds.Add(new PropertyCondition(AutomationElement.ControlTypeProperty, kind));
            AutomationElementCollection all = window.FindAll(TreeScope.Descendants, new AndCondition(new PropertyCondition(AutomationElement.IsOffscreenProperty, false), new OrCondition(kinds.ToArray())));
            List<string> found = new List<string>();
            foreach (AutomationElement element in all)
            {
                string text = Describe(element);
                if (!text.Contains("\"x\":-1") && !text.StartsWith("{\"name\":\"\",\"role\":\"Text\"")) found.Add(text);
                if (found.Count >= 220) break;
            }
            return "[" + string.Join(",", found.ToArray()) + "]";
        }
    }

    public static void Open() { NoktoPc.Eyes = Look; }
}
