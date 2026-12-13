; The files EF Komanda itself makes in an EF Tools folder, and nothing else. The EF Tools folder is
; shared: other EF apps keep their own files there (EF Dubldit's folder, the shared look file), so
; it is never deleted as a whole. Each name below is made by Komanda's own code:
;   ef-tools.db, -wal, -shm        the book and its two side files (src/db.js)
;   ef-tools.db.undoing/.restoring left behind only if Undo or a restore was cut off (src/book.js, src/backup.js)
;   ef-tools.moving.db*            left behind only if the 1.7.3 move was cut off (src/db.js)
;   ef-tools.moved.db*             the old book, renamed after the 1.7.3 move (old place only, src/db.js)
;   ef-tools.damaged-*.db*         a damaged book Komanda set aside (main.js)
;   komanda-remember.bin           "remember me on this PC" (src/core.js)
;   location.json, location.json.*.part   the note saying where the book is (src/db.js)
;   safety copies\                 the copies Undo uses (src/book.js, src/backup.js)
; The folder itself goes only when nothing else is left in it.
!macro komandaDeleteOwnFiles DIR
  Delete "${DIR}\ef-tools.db"
  Delete "${DIR}\ef-tools.db-wal"
  Delete "${DIR}\ef-tools.db-shm"
  Delete "${DIR}\ef-tools.db.undoing"
  Delete "${DIR}\ef-tools.db.restoring"
  Delete "${DIR}\ef-tools.moving.db*"
  Delete "${DIR}\ef-tools.moved.db*"
  Delete "${DIR}\ef-tools.damaged-*.db*"
  Delete "${DIR}\komanda-remember.bin"
  Delete "${DIR}\location.json"
  Delete "${DIR}\location.json.*.part"
  RMDir /r "${DIR}\safety copies"
  RMDir "${DIR}"
!macroend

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
      ; The book lives in the user's own folder from 1.7.3, and in AppData up to 1.7.2. Only
      ; Komanda's own files go from either. A book moved to a folder of the user's choosing is
      ; not touched.
      !insertmacro komandaDeleteOwnFiles "$PROFILE\EF Tools"
      !insertmacro komandaDeleteOwnFiles "$APPDATA\EF Tools"
      ; ef-komanda is Komanda's alone: the settings, the saved window and the map and look-up caches.
      RMDir /r "$APPDATA\ef-komanda"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    keepbook:
  ${endIf}
!macroend
