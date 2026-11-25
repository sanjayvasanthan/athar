; Extra installer steps for Athar (included by electron-builder's NSIS script).
;
; - Offers a desktop shortcut during installation.
; - Removes that shortcut on uninstall.
; - Never touches the user's library in %APPDATA%\Athar: notes, PDFs,
;   annotations and settings survive both uninstalling and updating.

!macro customInstall
  ; Record where Athar is installed so Windows' Apps list can show it.
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  ; Keep an existing desktop shortcut on updates; otherwise ask (default "Yes", also for silent installs).
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION "Create a desktop shortcut for Athar?" /SD IDYES IDNO atharSkipDesktopShortcut
      CreateShortCut "$DESKTOP\Athar.lnk" "$INSTDIR\Athar.exe" "" "$INSTDIR\Athar.exe" 0
    atharSkipDesktopShortcut:
  ${endIf}
!macroend

!macro customUnInstall
  ; Leave the shortcut alone while an update is replacing the program files.
  ${ifNot} ${isUpdated}
    Delete "$DESKTOP\Athar.lnk"
  ${endIf}
!macroend
