// Reads what is in the window in front, through the interface that Windows offers to screen readers.
using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Automation;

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
            + ",\"pid\":" + facts.ProcessId + ",\"password\":" + (facts.IsPassword ? "true" : "false") + "}";
    }
    static string Short(string text) { return text == null ? "" : text.Length > 160 ? text.Substring(0, 160) : text; }

    static string Look(string what, int x, int y)
    {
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
