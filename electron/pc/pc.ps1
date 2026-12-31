# Starts the helper that moves the mouse, types, and reads windows. NOKTO starts it when it is first needed.
$ErrorActionPreference = 'Stop'
$pc = Join-Path $PSScriptRoot 'pc.cs'
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, WindowsBase
  $parts = [System.Windows.Automation.AutomationElement].Assembly.Location, [System.Windows.Automation.ControlType].Assembly.Location, [System.Windows.Rect].Assembly.Location
  Add-Type -Path $pc, (Join-Path $PSScriptRoot 'ui.cs') -ReferencedAssemblies $parts -IgnoreWarnings
  [NoktoEyes]::Open()
} catch {
  # Without the names of buttons, NOKTO works from the picture alone.
  [Console]::Error.WriteLine("$_")
  Add-Type -Path $pc -IgnoreWarnings
}
[NoktoPc]::Loop()
