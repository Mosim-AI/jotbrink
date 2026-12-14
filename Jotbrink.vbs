Option Explicit
' Jotbrink Silent Desktop Launcher
' Starts Jotbrink background server with ZERO console window and opens standalone App window.

Dim fso, shell, scriptDir, psScript, cmd, i, arg, extraArgs
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
psScript = fso.BuildPath(scriptDir, "scripts\jotbrink-launcher.ps1")

extraArgs = ""
For i = 0 To WScript.Arguments.Count - 1
  arg = LCase(Trim(WScript.Arguments(i)))
  If arg = "--lan" Or arg = "-lan" Then
    extraArgs = extraArgs & " -Lan"
  ElseIf arg = "--shared-profile" Or arg = "-sharedprofile" Then
    extraArgs = extraArgs & " -SharedProfile"
  ElseIf arg = "--no-open" Or arg = "-noopen" Then
    extraArgs = extraArgs & " -NoOpen"
  ElseIf arg = "--edge" Or arg = "--browser=edge" Then
    extraArgs = extraArgs & " -Browser edge"
  ElseIf arg = "--chrome" Or arg = "--browser=chrome" Then
    extraArgs = extraArgs & " -Browser chrome"
  ElseIf arg = "--brave" Or arg = "--browser=brave" Then
    extraArgs = extraArgs & " -Browser brave"
  End If
Next

cmd = "powershell.exe -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & psScript & """ -Action start" & extraArgs
shell.Run cmd, 0, False
