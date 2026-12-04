; Virtual Office AI - NSIS Installer & Uninstaller Hooks
; Keeps user data intact on uninstall unless the user explicitly checks "Delete application data".

!macro NSIS_HOOK_POSTINSTALL
  SetShellVarContext current
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\data"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\data\backups"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\logs"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current
    RMDir /r "$LOCALAPPDATA\VirtualOfficeAI"
  ${EndIf}
!macroend
