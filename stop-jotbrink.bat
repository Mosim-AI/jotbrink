@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

echo.
echo ========================================================
echo   Jotbrink - Stop Background Server
echo ========================================================
echo.

powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "%~dp0scripts\jotbrink-launcher.ps1" -Action stop
set "EXIT_CODE=%ERRORLEVEL%"

echo.
if "%EXIT_CODE%"=="0" (
  if /i not "%~1"=="--no-pause" (
    timeout /t 2 /nobreak >nul
  )
) else (
  echo [ERROR] Could not stop Jotbrink cleanly.
  pause
)
exit /b %EXIT_CODE%
