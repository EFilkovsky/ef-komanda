!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; What the app set up outside its own folder: the nightly backup task and the "start with
    ; Windows" entry. Deleting the program does not remove either. Removing one that is not
    ; there is harmless.
    Push $0
    nsExec::Exec '"$SYSDIR\schtasks.exe" /Delete /TN "EF Komanda Backup" /F'
    Pop $0   ; the exit code, not needed
    Pop $0
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.eyalf.komanda"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "com.eyalf.komanda"
    MessageBox MB_YESNO|MB_ICONQUESTION "Keep your EF Komanda book?$\r$\n$\r$\nYes keeps your people, projects and locations. The file is shared with other EF apps.$\r$\nNo deletes it for good." /SD IDYES IDYES keepbook
      ; The book (in the user's own folder) and Komanda's settings (in AppData\Roaming) belong to this Windows user.
      ; Installed for everyone on the PC, the uninstaller works with the folders of all users, where
      ; $APPDATA is C:\ProgramData, and the delete used to find nothing there: the book, the saved
      ; sign-in and the safety copies all stayed, and a new install opened the old book. So the
      ; user's own folders are used for the delete, and the setting is put back afterwards, the way
      ; electron-builder does it for an app's own folder.
      ${if} $installMode == "all"
        SetShellVarContext current
      ${endif}
      ; EF Tools: the book, the saved sign-in and the safety copies. ef-komanda: the settings, the
      ; saved window and the map and look-up caches.
      ; Up to 1.7.2 the book lived in AppData; from 1.7.3 it is in the user's own folder. Both go.
      RMDir /r "$PROFILE\EF Tools"
      RMDir /r "$APPDATA\EF Tools"
      RMDir /r "$APPDATA\ef-komanda"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    keepbook:
  ${endIf}
!macroend
