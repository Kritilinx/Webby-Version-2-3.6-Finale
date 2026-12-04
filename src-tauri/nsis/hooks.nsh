; Virtual Office AI — NSIS Installer & Uninstaller Hooks
; Keeps user data intact on uninstall unless the user explicitly checks or confirms deletion.

!macro NSIS_HOOK_POSTINSTALL
  ; Ensure standard AppData data folder exists on first install
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\data"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\data\backups"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\logs"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; By default preserve user data (%LOCALAPPDATA%\VirtualOfficeAI\data).
  ; Only delete if the user explicitly agrees during uninstall.
  IfFileExists "$LOCALAPPDATA\VirtualOfficeAI\data\*.*" 0 +4
    MessageBox MB_YESNO|MB_ICONQUESTION \
      "Apakah Anda juga ingin menghapus data lokal Virtual Office AI (proyek, tim, backup, dan konfigurasi .env) di $LOCALAPPDATA\VirtualOfficeAI\data?$\r$\n$\r$\nPilih NO (Disarankan) untuk menyimpan data Anda." \
      IDNO +2
      RMDir /r "$LOCALAPPDATA\VirtualOfficeAI"
!macroend
