<#
.SYNOPSIS
  Jotbrink Silent Background Server + Native Chromium App Window Launcher.

.DESCRIPTION
  Manages Jotbrink's local Node.js service with zero console window, reuses an already-running
  background instance, opens a clean frameless Chrome/Edge/Brave --app= desktop window with its
  own taskbar presence, installs Desktop / Start Menu shortcuts with jotbrink.ico, and cleanly
  stops the background server via loopback shutdown API / PID fallback.
#>
[CmdletBinding()]
param(
  [ValidateSet('start', 'stop', 'status', 'install-shortcut', 'uninstall-shortcut')]
  [string]$Action = 'start',

  [switch]$Lan,
  [int]$Port = 4173,

  [ValidateSet('auto', 'chrome', 'edge', 'brave', 'default')]
  [string]$Browser = 'auto',

  [switch]$SharedProfile,
  [switch]$NoOpen,
  [switch]$Silent,
  [switch]$IncludeLanDesktop,
  [string]$CustomDesktopDir = '',
  [string]$CustomStartMenuDir = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$JotbrinkHome = Join-Path $env:USERPROFILE '.jotbrink'
$LogsDir = Join-Path $JotbrinkHome 'logs'
$ServerOutLog = Join-Path $LogsDir 'server.log'
$PidFile = Join-Path $JotbrinkHome 'server.pid.json'
$AppProfileDir = Join-Path $JotbrinkHome 'app-profile'
$IconPath = Join-Path $ProjectRoot 'public\icons\jotbrink.ico'
$BaseUrl = "http://127.0.0.1:$Port"
$StatusUrl = "$BaseUrl/api/runtime/status"
$ShutdownUrl = "$BaseUrl/api/runtime/shutdown"

function Show-UserDialog {
  param(
    [string]$Title,
    [string]$Message,
    [ValidateSet('Info', 'Warning', 'Error')]
    [string]$Level = 'Info'
  )
  if ($Silent) {
    Write-Output "[$Level] $Title : $Message"
    return
  }
  try {
    Add-Type -AssemblyName System.Windows.Forms -ErrorAction SilentlyContinue
    $icon = switch ($Level) {
      'Error'   { [System.Windows.Forms.MessageBoxIcon]::Error }
      'Warning' { [System.Windows.Forms.MessageBoxIcon]::Warning }
      default   { [System.Windows.Forms.MessageBoxIcon]::Information }
    }
    [void][System.Windows.Forms.MessageBox]::Show(
      $Message,
      $Title,
      [System.Windows.Forms.MessageBoxButtons]::OK,
      $icon
    )
  } catch {
    Write-Output "[$Level] $Title : $Message"
  }
}

function Find-NodeExecutable {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and $cmd.Source -and (Test-Path $cmd.Source)) {
    return $cmd.Source
  }
  $candidates = @(
    "$env:ProgramFiles\nodejs\node.exe",
    "${env:ProgramFiles(x86)}\nodejs\node.exe",
    "$env:LOCALAPPDATA\Programs\nodejs\node.exe",
    "$env:USERPROFILE\.volta\bin\node.exe"
  )
  foreach ($c in $candidates) {
    if ($c -and (Test-Path $c)) { return $c }
  }
  return $null
}

function Find-AppBrowserExecutable {
  param([string]$Preference = 'auto')

  $chromePaths = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
  )
  $edgePaths = @(
    "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:LOCALAPPDATA\Microsoft\Edge\Application\msedge.exe"
  )
  $bravePaths = @(
    "$env:ProgramFiles\BraveSoftware\Brave-Browser\Application\brave.exe",
    "${env:ProgramFiles(x86)}\BraveSoftware\Brave-Browser\Application\brave.exe",
    "$env:LOCALAPPDATA\BraveSoftware\Brave-Browser\Application\brave.exe"
  )

  $searchGroups = switch ($Preference) {
    'chrome'  { @($chromePaths, $edgePaths, $bravePaths) }
    'edge'    { @($edgePaths, $chromePaths, $bravePaths) }
    'brave'   { @($bravePaths, $chromePaths, $edgePaths) }
    'default' { @() }
    default   { @($chromePaths, $edgePaths, $bravePaths) }
  }

  foreach ($group in $searchGroups) {
    foreach ($candidate in $group) {
      if ($candidate -and (Test-Path $candidate)) {
        return $candidate
      }
    }
  }
  return $null
}

function Get-JotbrinkRuntimeStatus {
  param([int]$TimeoutSec = 1)
  try {
    $resp = Invoke-RestMethod -Uri $StatusUrl -Method Get -TimeoutSec $TimeoutSec -ErrorAction Stop
    if ($resp -and $resp.ok -eq $true -and $resp.app -eq 'jotbrink') {
      return $resp
    }
  } catch {
    # Not running or not Jotbrink
  }
  return $null
}

function Read-PidMetadata {
  if (-not (Test-Path $PidFile)) { return $null }
  try {
    $raw = Get-Content -Path $PidFile -Raw -Encoding UTF8
    $parsed = $raw | ConvertFrom-Json
    if ($parsed -and $parsed.app -eq 'jotbrink' -and $parsed.pid) {
      return $parsed
    }
  } catch {
    # Ignore corrupt PID file
  }
  return $null
}

function Stop-JotbrinkServer {
  $stoppedAny = $false
  $stoppedPid = $null

  # 1. Try graceful loopback API shutdown first
  $status = Get-JotbrinkRuntimeStatus -TimeoutSec 2
  if ($status) {
    $stoppedPid = [int]$status.pid
    try {
      [void](Invoke-RestMethod -Uri $ShutdownUrl -Method Post -TimeoutSec 2 -ErrorAction Stop)
      $stoppedAny = $true
    } catch {
      # Fall through to PID kill if needed
    }

    # Wait up to 3.5 seconds for server to release the port cleanly
    $deadline = (Get-Date).AddMilliseconds(3500)
    while ((Get-Date) -lt $deadline) {
      Start-Sleep -Milliseconds 150
      if (-not (Get-JotbrinkRuntimeStatus -TimeoutSec 1)) {
        break
      }
    }
  }

  # 2. Verify PID file fallback (in case process hung or API couldn't respond)
  $pidMeta = Read-PidMetadata
  if ($pidMeta -and $pidMeta.port -eq $Port) {
    $targetPid = [int]$pidMeta.pid
    $proc = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -match '^node') {
      try {
        Stop-Process -Id $targetPid -Force -ErrorAction Stop
        $stoppedAny = $true
        $stoppedPid = $targetPid
        Start-Sleep -Milliseconds 250
      } catch {
        # Already exited
      }
    }
    if (Test-Path $PidFile) {
      Remove-Item -Path $PidFile -Force -ErrorAction SilentlyContinue
    }
  }

  return [PSCustomObject]@{
    Stopped = $stoppedAny
    Pid     = $stoppedPid
  }
}

function Ensure-BuildArtifacts {
  $nodeModulesDir = Join-Path $ProjectRoot 'node_modules'
  $distIndex = Join-Path $ProjectRoot 'dist\index.html'
  if ((Test-Path $nodeModulesDir) -and (Test-Path $distIndex)) {
    return $true
  }

  # First-time setup: show a clean one-time setup terminal so the user sees install/build progress
  $setupCmd = 'chcp 65001 >nul && title Jotbrink First-Time Setup && cd /d "' + $ProjectRoot + '"'
  if (-not (Test-Path $nodeModulesDir)) {
    $setupCmd += ' && echo [1/2] Installing Jotbrink dependencies (npm install)... && call npm install'
  }
  if (-not (Test-Path $distIndex)) {
    $setupCmd += ' && echo [2/2] Building Jotbrink production bundle (npm run build)... && call npm run build'
  }

  $proc = Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', $setupCmd) -WorkingDirectory $ProjectRoot -Wait -PassThru
  return ($proc.ExitCode -eq 0 -and (Test-Path $distIndex))
}

function Start-JotbrinkBackgroundServer {
  param([bool]$EnableLan)

  $nodeExe = Find-NodeExecutable
  if (-not $nodeExe) {
    Show-UserDialog -Title 'Jotbrink 找不到 Node.js' -Level 'Error' -Message (
      "請至 https://nodejs.org/ 安裝 Node.js 24 LTS（建議）或 22 LTS（22.13.0 以上的 22.x 版本），再雙擊 Jotbrink。"
    )
    exit 1
  }

  & $nodeExe (Join-Path $PSScriptRoot 'check-node.cjs')
  if ($LASTEXITCODE -ne 0) {
    Show-UserDialog -Title 'Jotbrink 不支援此 Node.js 版本' -Level 'Error' -Message (
      "請先安裝 Node.js 24 LTS（建議）或 22 LTS（22.13.0 以上的 22.x 版本），再重新啟動。`nhttps://nodejs.org/"
    )
    exit 1
  }

  $existing = Get-JotbrinkRuntimeStatus -TimeoutSec 1
  if ($existing) {
    if ($EnableLan -and -not [bool]$existing.lanMode) {
      # Upgrade cleanly from local-only to LAN mode
      [void](Stop-JotbrinkServer)
      Start-Sleep -Milliseconds 200
    } else {
      return [PSCustomObject]@{
        Reused  = $true
        Status  = $existing
      }
    }
  }

  if (-not (Ensure-BuildArtifacts)) {
    Show-UserDialog -Title 'Jotbrink 初次建置失敗' -Level 'Error' -Message (
      "初次安裝套件或建置失敗，請確認網路連線後，改以命令提示字元執行 start-jotbrink.bat 查看詳細訊息。"
    )
    exit 1
  }

  if (-not (Test-Path $LogsDir)) {
    New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
  }

  # Rotate log if > 2 MB so background logs stay tidy
  if ((Test-Path $ServerOutLog) -and ((Get-Item $ServerOutLog).Length -gt 2MB)) {
    Remove-Item -Path $ServerOutLog -Force -ErrorAction SilentlyContinue
  }

  $bindHost = if ($EnableLan) { '0.0.0.0' } else { '127.0.0.1' }
  $nodeArgs = @(
    '--import', 'tsx',
    'server/serve.ts',
    '--host', $bindHost,
    '--port', "$Port",
    '--log-file', "`"$ServerOutLog`""
  )

  # Launch detached via ShellExecute (no redirected stdio pipes => zero inherited handle hang & zero console window)
  $proc = Start-Process `
    -FilePath $nodeExe `
    -ArgumentList $nodeArgs `
    -WorkingDirectory $ProjectRoot `
    -WindowStyle Hidden `
    -PassThru

  # Poll until Jotbrink responds healthy (up to 15s)
  $deadline = (Get-Date).AddSeconds(15)
  while ((Get-Date) -lt $deadline) {
    Start-Sleep -Milliseconds 150
    $ready = Get-JotbrinkRuntimeStatus -TimeoutSec 1
    if ($ready) {
      return [PSCustomObject]@{
        Reused = $false
        Status = $ready
      }
    }
    if ($proc.HasExited) {
      break
    }
  }

  $errSnippet = ''
  if (Test-Path $ServerOutLog) {
    $errSnippet = (Get-Content -Path $ServerOutLog -Tail 8 -ErrorAction SilentlyContinue) -join "`n"
  }
  Show-UserDialog -Title 'Jotbrink 背景服務啟動逾時' -Level 'Error' -Message (
    "Jotbrink 背景服務未能在預期時間內回應 ($BaseUrl)。`n`n請檢查記錄檔：$ServerOutLog`n`n$errSnippet"
  )
  exit 1
}

function Open-JotbrinkAppWindow {
  $targetUrl = "$BaseUrl/"
  $browserExe = Find-AppBrowserExecutable -Preference $Browser

  if ($browserExe) {
    $argsList = New-Object System.Collections.Generic.List[string]
    $argsList.Add("--app=$targetUrl")
    $argsList.Add('--window-size=1440,920')

    if (-not $SharedProfile) {
      if (-not (Test-Path $AppProfileDir)) {
        New-Item -ItemType Directory -Path $AppProfileDir -Force | Out-Null
      }
      $argsList.Add("--user-data-dir=$AppProfileDir")
      $argsList.Add('--no-first-run')
      $argsList.Add('--no-default-browser-check')
      $argsList.Add('--disable-default-apps')
    }

    Start-Process -FilePath $browserExe -ArgumentList $argsList.ToArray() | Out-Null
    return $browserExe
  }

  # Graceful fallback to OS default browser
  Start-Process $targetUrl | Out-Null
  return 'default'
}

function New-WindowsShortcut {
  param(
    [string]$ShortcutPath,
    [string]$TargetPath,
    [string]$Arguments = '',
    [string]$WorkingDirectory = $ProjectRoot,
    [string]$IconLocation = '',
    [string]$Description = ''
  )
  $parentDir = Split-Path -Path $ShortcutPath -Parent
  if (-not (Test-Path $parentDir)) {
    New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
  }
  $shell = New-Object -ComObject WScript.Shell
  $lnk = $shell.CreateShortcut($ShortcutPath)
  $lnk.TargetPath = $TargetPath
  if ($Arguments) { $lnk.Arguments = $Arguments }
  if ($WorkingDirectory) { $lnk.WorkingDirectory = $WorkingDirectory }
  if ($IconLocation) { $lnk.IconLocation = $IconLocation }
  if ($Description) { $lnk.Description = $Description }
  $lnk.Save()
}

function Install-JotbrinkShortcuts {
  $desktopDir = if ($CustomDesktopDir) { $CustomDesktopDir } else { [Environment]::GetFolderPath('Desktop') }
  $startMenuRoot = if ($CustomStartMenuDir) {
    $CustomStartMenuDir
  } else {
    Join-Path ([Environment]::GetFolderPath('Programs')) 'Jotbrink'
  }

  $wscriptExe = Join-Path $env:SystemRoot 'System32\wscript.exe'
  $mainVbs = Join-Path $ProjectRoot 'Jotbrink.vbs'
  $lanVbs = Join-Path $ProjectRoot 'Jotbrink-LAN.vbs'
  $stopBat = Join-Path $ProjectRoot 'stop-jotbrink.bat'
  $iconLoc = if (Test-Path $IconPath) { "$IconPath,0" } else { "$env:SystemRoot\System32\shell32.dll,220" }
  $stopIconLoc = "$env:SystemRoot\System32\shell32.dll,27"

  $created = New-Object System.Collections.Generic.List[string]

  # 1. Desktop shortcut
  $desktopLnk = Join-Path $desktopDir 'Jotbrink.lnk'
  New-WindowsShortcut `
    -ShortcutPath $desktopLnk `
    -TargetPath $wscriptExe `
    -Arguments "//B `"$mainVbs`"" `
    -WorkingDirectory $ProjectRoot `
    -IconLocation $iconLoc `
    -Description 'Jotbrink 智慧心智圖（無黑框背景啟動＋獨立 App 視窗）'
  $created.Add($desktopLnk)

  if ($IncludeLanDesktop) {
    $desktopLanLnk = Join-Path $desktopDir 'Jotbrink（區網手機共享）.lnk'
    New-WindowsShortcut `
      -ShortcutPath $desktopLanLnk `
      -TargetPath $wscriptExe `
      -Arguments "//B `"$lanVbs`"" `
      -WorkingDirectory $ProjectRoot `
      -IconLocation $iconLoc `
      -Description 'Jotbrink 智慧心智圖（開啟區網／手機共享模式）'
    $created.Add($desktopLanLnk)
  }

  # 2. Start Menu folder shortcuts (allows Windows Search + Pin to Taskbar!)
  $startMainLnk = Join-Path $startMenuRoot 'Jotbrink.lnk'
  New-WindowsShortcut `
    -ShortcutPath $startMainLnk `
    -TargetPath $wscriptExe `
    -Arguments "//B `"$mainVbs`"" `
    -WorkingDirectory $ProjectRoot `
    -IconLocation $iconLoc `
    -Description 'Jotbrink 智慧心智圖（無黑框背景啟動＋獨立 App 視窗）'
  $created.Add($startMainLnk)

  $startLanLnk = Join-Path $startMenuRoot 'Jotbrink（區網手機共享）.lnk'
  New-WindowsShortcut `
    -ShortcutPath $startLanLnk `
    -TargetPath $wscriptExe `
    -Arguments "//B `"$lanVbs`"" `
    -WorkingDirectory $ProjectRoot `
    -IconLocation $iconLoc `
    -Description 'Jotbrink 智慧心智圖（開啟區網 Wi-Fi／Tailscale 手機共享）'
  $created.Add($startLanLnk)

  $startStopLnk = Join-Path $startMenuRoot '停止 Jotbrink 背景服務.lnk'
  New-WindowsShortcut `
    -ShortcutPath $startStopLnk `
    -TargetPath $stopBat `
    -WorkingDirectory $ProjectRoot `
    -IconLocation $stopIconLoc `
    -Description '優雅關閉 Jotbrink 背景 Node 服務'
  $created.Add($startStopLnk)

  return $created
}

function Uninstall-JotbrinkShortcuts {
  $desktopDir = if ($CustomDesktopDir) { $CustomDesktopDir } else { [Environment]::GetFolderPath('Desktop') }
  $startMenuRoot = if ($CustomStartMenuDir) {
    $CustomStartMenuDir
  } else {
    Join-Path ([Environment]::GetFolderPath('Programs')) 'Jotbrink'
  }

  foreach ($p in @(
    (Join-Path $desktopDir 'Jotbrink.lnk'),
    (Join-Path $desktopDir 'Jotbrink（區網手機共享）.lnk')
  )) {
    if (Test-Path $p) { Remove-Item -Path $p -Force -ErrorAction SilentlyContinue }
  }
  if (Test-Path $startMenuRoot) {
    Remove-Item -Path $startMenuRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# ==============================================================================
# Main Dispatcher
# ==============================================================================
switch ($Action) {
  'start' {
    $res = Start-JotbrinkBackgroundServer -EnableLan ([bool]$Lan)
    $openedWith = $null
    if (-not $NoOpen) {
      $openedWith = Open-JotbrinkAppWindow
    }
    $modeText = if ($res.Status.lanMode) { 'LAN (0.0.0.0)' } else { 'Local (127.0.0.1)' }
    $reuseText = if ($res.Reused) { 'reused' } else { 'started' }
    Write-Output "Jotbrink $reuseText on $BaseUrl [$modeText] (pid=$($res.Status.pid), browser=$openedWith)"
  }

  'stop' {
    $res = Stop-JotbrinkServer
    if ($res.Stopped) {
      Write-Output "[OK] Jotbrink background service stopped cleanly (pid=$($res.Pid), port=$Port)."
    } else {
      Write-Output "[INFO] Jotbrink background service is not currently running on port $Port."
    }
  }

  'status' {
    $st = Get-JotbrinkRuntimeStatus -TimeoutSec 2
    if ($st) {
      $modeText = if ($st.lanMode) { 'LAN (0.0.0.0)' } else { 'Local (127.0.0.1)' }
      $uptimeSec = [Math]::Round(($st.uptimeMs / 1000.0), 1)
      Write-Output "Status  : RUNNING"
      Write-Output "URL     : $BaseUrl/"
      Write-Output "Mode    : $modeText"
      Write-Output "PID     : $($st.pid)"
      Write-Output "Version : $($st.version)"
      Write-Output "Uptime  : ${uptimeSec}s"
      Write-Output "Log     : $($st.logPath)"
    } else {
      Write-Output "Status  : STOPPED (port $Port)"
    }
  }

  'install-shortcut' {
    $created = Install-JotbrinkShortcuts
    Write-Output '[OK] Installed Jotbrink shortcuts:'
    foreach ($item in $created) {
      Write-Output "  - $item"
    }
  }

  'uninstall-shortcut' {
    Uninstall-JotbrinkShortcuts
    Write-Output '[OK] Removed Jotbrink Desktop and Start Menu shortcuts.'
  }
}
