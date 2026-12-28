# WaVe up to 1.0.17 was installed under the application id of Nuvo. The installer of the new id would not see it
# and would leave a second WaVe behind, so it removes that one first. The library lies elsewhere and is not touched.
# Nuvo itself has the same key in the registry: only an entry that calls itself WaVe is removed.
!ifndef OLD_WAVE_KEY
  !define OLD_WAVE_KEY "416bcb39-1d56-5e67-a8e7-fecbdfd223f4"
!endif

!macro customInit
  Push $R5
  Push $R6
  Push $R7
  ReadRegStr $R5 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${OLD_WAVE_KEY}" "DisplayName"
  ReadRegStr $R6 HKCU "Software\${OLD_WAVE_KEY}" "InstallLocation"
  ${if} $R5 == "WaVe"
  ${andIf} $R6 != ""
  ${andIf} ${FileExists} "$R6\wave.exe"
  ${andIf} ${FileExists} "$R6\Uninstall wave.exe"
    InitPluginsDir
    # from a copy: the uninstaller stops every program that runs from the folder it cleans
    CopyFiles /SILENT "$R6\Uninstall wave.exe" "$PLUGINSDIR\old-wave.exe"
    ClearErrors
    ExecWait '"$PLUGINSDIR\old-wave.exe" /S /currentuser _?=$R6' $R7
  ${endIf}
  Pop $R7
  Pop $R6
  Pop $R5
!macroend
