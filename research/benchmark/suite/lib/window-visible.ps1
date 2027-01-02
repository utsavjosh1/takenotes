# Starts the app without any debugging and asks Windows when its window is on screen.
param([string]$Exe, [string]$UserData, [int]$Runs = 10)
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class W { [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); }
"@
$times = @()
for ($i = 0; $i -lt $Runs; $i++) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  $p = Start-Process -FilePath $Exe -ArgumentList "--user-data-dir=`"$UserData`"" -PassThru
  while ($watch.ElapsedMilliseconds -lt 30000) {
    $p.Refresh()
    if ($p.MainWindowHandle -ne 0 -and [W]::IsWindowVisible($p.MainWindowHandle)) { break }
    Start-Sleep -Milliseconds 2
  }
  $times += $watch.ElapsedMilliseconds
  Start-Sleep -Milliseconds 1500
  [void]$p.CloseMainWindow()
  if (-not $p.WaitForExit(8000)) { $p.Kill() }
  Start-Sleep -Milliseconds 700
}
$s = $times | Sort-Object
ConvertTo-Json -Compress @{ times = $times; median = $s[[int][Math]::Floor($s.Count / 2)]; min = $s[0]; max = $s[-1] }
