# Reads one line, answers with one line of JSON: memory, CPU time and disk use of
# the app's processes, straight from Windows. CPU times are in 100 ns units.
param([string]$Name = "takenotes.exe", [string]$Marker = "")
$ErrorActionPreference = "SilentlyContinue"
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line -or $line -eq "quit") { break }
  $all = @(Get-CimInstance Win32_Process -Filter "Name='$Name'")
  # Only the copy under test: its main process carries the marker, the rest are its children.
  $main = @($all | Where-Object { $_.CommandLine -notmatch "--type=" -and $_.CommandLine -like "*$Marker*" })
  $ids = @($main | ForEach-Object { $_.ProcessId })
  $mine = @($all | Where-Object { $ids -contains $_.ProcessId -or $ids -contains $_.ParentProcessId })
  $pws = @{}
  if ($line -eq "full") {
    Get-CimInstance Win32_PerfRawData_PerfProc_Process -Filter "Name like 'takenotes%'" | ForEach-Object { $pws[[int]$_.IDProcess] = [double]$_.WorkingSetPrivate }
  }
  $out = @($mine | ForEach-Object {
    $t = "main"
    if ($_.CommandLine -match "--type=([a-z-]+)") { $t = $Matches[1] }
    if ($_.CommandLine -match "--utility-sub-type=([A-Za-z.]+)") { $t = "utility:" + $Matches[1] }
    [pscustomobject]@{
      pid = $_.ProcessId; type = $t
      ws = [double]$_.WorkingSetSize; private = [double]$_.PrivatePageCount * 1
      peakWs = [double]$_.PeakWorkingSetSize * 1024
      privateWs = $pws[[int]$_.ProcessId]
      cpuMs = ([double]$_.KernelModeTime + [double]$_.UserModeTime) / 10000
      readBytes = [double]$_.ReadTransferCount; readOps = [double]$_.ReadOperationCount
      writeBytes = [double]$_.WriteTransferCount; handles = $_.HandleCount; threads = $_.ThreadCount
    }
  })
  [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @($out)))
  [Console]::Out.Flush()
}
