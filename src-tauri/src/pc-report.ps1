[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$ErrorActionPreference = 'Stop'
$cpu = (Get-ItemProperty 'HKLM:\HARDWARE\DESCRIPTION\System\CentralProcessor\0').ProcessorNameString
"CPU  $($cpu.Trim()) · $([Environment]::ProcessorCount) 逻辑处理器"
try {
  $os = Get-CimInstance Win32_OperatingSystem
  "系统  $($os.Caption) · $($os.OSArchitecture)"
  "内存  可用 {0:N1} / {1:N1} GiB" -f ($os.FreePhysicalMemory/1MB), ($os.TotalVisibleMemorySize/1MB)
} catch {
  "系统  $([Environment]::OSVersion.VersionString)"
  try {
    Add-Type -AssemblyName Microsoft.VisualBasic
    $mem = New-Object Microsoft.VisualBasic.Devices.ComputerInfo
    "内存  可用 {0:N1} / {1:N1} GiB" -f ($mem.AvailablePhysicalMemory/1GB), ($mem.TotalPhysicalMemory/1GB)
  } catch { "内存  无法读取" }
}
$gpu = Join-Path $env:SystemRoot 'System32\nvidia-smi.exe'
$found = $false
if (Test-Path -LiteralPath $gpu) {
  try {
    $rows = & $gpu --query-gpu=name,memory.free,memory.total,utilization.gpu --format=csv,noheader,nounits
    if ($LASTEXITCODE -eq 0) {
      foreach ($line in $rows) {
        $v = $line -split ',\s*'
        if ($v.Length -eq 4) {
          "GPU  $($v[0]) · 使用率 $($v[3])%"
          "显存  可用 {0:N1} / {1:N1} GiB" -f ([double]$v[1]/1024), ([double]$v[2]/1024)
          $found = $true
        }
      }
    }
  } catch {}
}
if (!$found) {
  try { Get-CimInstance Win32_VideoController | ForEach-Object { "GPU  $($_.Name)" } }
  catch { "GPU  无法读取" }
}
foreach ($d in [IO.DriveInfo]::GetDrives()) {
  try {
    if ($d.DriveType -eq 'Fixed' -and $d.IsReady) {
      "{0}  可用 {1:N1} / {2:N1} GiB" -f $d.Name,$($d.AvailableFreeSpace/1GB),$($d.TotalSize/1GB)
    }
  } catch {}
}
