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
      RMDir /r "$APPDATA\EF Tools"
    keepbook:
  ${endIf}
!macroend
