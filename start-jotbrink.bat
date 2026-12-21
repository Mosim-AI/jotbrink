@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

set "PORT=4173"
set "HOST=127.0.0.1"
if /i "%~1"=="--lan" (
  set "HOST=0.0.0.0"
)

echo.
echo ========================================================
echo   Jotbrink - Local-First Visual Thinking ^& AI Studio
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found on this computer.
  echo Please install Node.js 24 LTS or 22 LTS ^(22.13.0 or later in 22.x^) from: https://nodejs.org/
  echo Then double-click start-jotbrink.bat again.
  echo.
  pause
  exit /b 1
)

node scripts\check-node.cjs
if errorlevel 1 (
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo [1/3] First-time setup: installing dependencies ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo [ERROR] npm install failed. Please check your network connection.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo [2/3] First-time setup: building Jotbrink ^(npm run build^)...
  call npm run build
  if errorlevel 1 (
    echo [ERROR] npm run build failed.
    pause
    exit /b 1
  )
)

echo [Ready] Starting Jotbrink on http://127.0.0.1:%PORT%/ ^(HOST=%HOST%^)
if "%HOST%"=="0.0.0.0" (
  echo [LAN]   Open the "協作" button inside Jotbrink to copy your LAN/Tailscale URL.
) else (
  echo [Tip]   Run "start-jotbrink.bat --lan" to share over local Wi-Fi / Tailscale.
)
echo [Tip]   For ZERO black terminal window + standalone App window, double-click "Jotbrink.vbs"
echo [Tip]   or run "install-desktop-shortcut.bat" to add a Desktop / Start Menu shortcut.
echo [Tip]   Keep this window open while using Jotbrink. Press Ctrl+C to stop.
echo.

start "" /b cmd /c "ping -n 3 127.0.0.1 >nul && start http://127.0.0.1:%PORT%/"

call npm start
if errorlevel 1 (
  echo.
  echo [ERROR] Jotbrink exited unexpectedly.
  pause
)
