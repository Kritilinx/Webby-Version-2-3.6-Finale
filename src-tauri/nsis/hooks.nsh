; Virtual Office AI - NSIS Installer & Uninstaller Hooks
; Keeps user data intact on uninstall unless the user explicitly confirms deletion.

!macro NSIS_HOOK_POSTINSTALL
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\data"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\data\backups"
  CreateDirectory "$LOCALAPPDATA\VirtualOfficeAI\logs"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  IfFileExists "$LOCALAPPDATA\VirtualOfficeAI\data\*.*" 0 _vo_keep_user_data
    MessageBox MB_YESNO|MB_ICONQUESTION /SD IDNO \
      "Apakah Anda juga ingin menghapus data lokal Virtual Office AI (proyek, tim, backup, dan konfigurasi .env) di $LOCALAPPDATA\VirtualOfficeAI\data?$\r$\n$\r$\nPilih NO (Disarankan) untuk menyimpan data Anda." \
      IDNO _vo_keep_user_data
    RMDir /r "$LOCALAPPDATA\VirtualOfficeAI"
  _vo_keep_user_data:
!macroend
