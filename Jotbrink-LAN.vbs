Option Explicit
' Jotbrink Silent Desktop Launcher - LAN / Mobile Sharing Mode (0.0.0.0:4173)
' Starts Jotbrink in background with LAN access for mobile phones, foldables, tablets, or Tailscale.

Dim fso, shell, scriptDir, psScript, cmd
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = fso.BuildPath(scriptDir, "scripts\jotbrink-launcher.ps1")

cmd = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """ -Action start -Lan"
shell.Run cmd, 0, False
