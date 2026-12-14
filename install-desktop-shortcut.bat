@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

echo.
echo ========================================================
echo   Jotbrink - Install Desktop ^& Start Menu Shortcuts
echo ========================================================
echo.

set "EXTRA_ARGS="
if /i "%~1"=="--uninstall" (
  powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0scripts\jotbrink-launcher.ps1" -Action uninstall-shortcut
  goto :done
)
if /i "%~1"=="--with-lan" (
  set "EXTRA_ARGS=-IncludeLanDesktop"
)

powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0scripts\jotbrink-launcher.ps1" -Action install-shortcut %EXTRA_ARGS%
if errorlevel 1 (
  echo.
  echo [ERROR] Failed to install shortcuts.
  pause
  exit /b 1
)

echo.
echo [Tip] Double-click "Jotbrink" on your Desktop to launch with ZERO black terminal window!
echo [Tip] Open Windows Start Menu -^> search "Jotbrink" -^> right-click -^> Pin to taskbar.
echo [Tip] Run "stop-jotbrink.bat" anytime to cleanly stop the background service.
echo.

:done
if /i not "%~1"=="--silent" if /i not "%~2"=="--silent" (
  pause
)
