; ---- The install-for page (Piece 8, as far as electron-builder's installer allows; R004 Job 3) ----
;
; Komanda's installer is electron-builder's assisted installer. It keeps its own pages, so Piece 8's
; welcome page is not drawn here (that waits for the installer swap). What it can carry:
;   - "Everyone on this PC" is picked when the page opens (package.json, selectPerMachineByDefault;
;     DEC-106), with Piece 8's line under it (DEC-126 R004 approval 18);
;   - on an update, the other way is unavailable, with Piece 8's hint (R004 approval 19, DEC-135);
;   - a silent install that can't ask Windows for approval installs for Just me (DEC-125 item 2).
;
; electron-builder's own words for the page are replaced with Piece 8's. Replacing a word NSIS has
; already been given is warning 6030, which the build treats as an error, so that one warning is
; switched off for these lines only.
!pragma warning push
!pragma warning disable 6030
LangString forAll 1033 "Everyone on this PC"
LangString onlyForMe 1033 "Just me"
LangString freshInstallForAll 1033 "Windows asks for approval now and for each update. Goes in Program Files."
LangString freshInstallForCurrent 1033 "No approval needed. Goes in your own user folder."
!pragma warning pop
LangString komandaUpdateEveryone 1033 "EF Komanda is already installed for everyone on this PC. To change that, uninstall it first."
LangString komandaUpdateJustMe 1033 "EF Komanda is already installed just for you. To change that, uninstall it first."

; Inserted just before electron-builder's install-for page: it names the function that runs when
; that page is on screen, once its controls exist.
!macro customWelcomePage
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW komandaInstallModeShow
!macroend

!macro customHeader
  !ifndef BUILD_UNINSTALLER
    ; On an update the installer keeps the way the app was first installed, so nobody ends up with
    ; two copies. The other way is made unavailable, and the line under the choices says why.
    Function komandaInstallModeShow
      ${if} $hasPerMachineInstallation == "1"
      ${andif} $hasPerUserInstallation == "0"
        EnableWindow $MultiUser.InstallModePage.CurrentUser 0
        ${NSD_OnClick} $MultiUser.InstallModePage.AllUsers komandaKeepLine
        SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:$(komandaUpdateEveryone)"
      ${elseif} $hasPerUserInstallation == "1"
      ${andif} $hasPerMachineInstallation == "0"
        EnableWindow $MultiUser.InstallModePage.AllUsers 0
        ${NSD_OnClick} $MultiUser.InstallModePage.CurrentUser komandaKeepLine
        SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:$(komandaUpdateJustMe)"
      ${endif}
    FunctionEnd
    ; A click on the one way left keeps the hint where it is.
    Function komandaKeepLine
      Pop $0
    FunctionEnd
  !endif
!macroend

; A silent install cannot ask Windows for approval. With no Everyone copy already there and no
; /allusers on its command line, it installs for Just me rather than failing (DEC-125 item 2).
!macro customInit
  ${If} ${Silent}
  ${AndIf} $installMode == "all"
  ${AndIf} $hasPerMachineInstallation == "0"
  ${AndIfNot} ${UAC_IsAdmin}
    !insertmacro setInstallModePerUser
  ${EndIf}
!macroend

; An Everyone uninstall runs twice: the first copy asks Windows for approval and waits while the
; approved copy does the work. The waiting copy had the program folder as its working folder, so
; Windows could not remove the folder, and an empty C:\Program Files\EF Komanda was left behind
; (R003, Finding 1). Both copies now work from the temp folder.
!macro customUnInit
  SetOutPath $TEMP
!macroend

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
; The shared look file, ef-tools-settings.json, is never deleted (look-picker.md).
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
  ; Komanda's own note for the other EF apps (other-apps-list.md, section 7b). It says where
  ; Komanda is installed, so it goes on every uninstall: whatever the answer below, a quiet one,
  ; and the one an update runs. Komanda writes it again at its next start. Only Komanda's own
  ; file goes: never another app's note, and never the apps folder, also when it is left empty
  ; (DEC-078, DEC-156).
  ${if} $installMode == "all"
    SetShellVarContext current
  ${endif}
  Delete "$PROFILE\EF Tools\apps\komanda.json"
  Delete "$PROFILE\EF Tools\apps\komanda.json.tmp"
  ${if} $installMode == "all"
    SetShellVarContext all
  ${endif}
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
    ; Piece 8's question, word for word (DEC-126 R004 approval 20; "them", DEC-140 item 7). No is
    ; the default, so Enter and a silent uninstall both keep the book. It is never asked during an update.
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Also delete your EF Komanda book and settings?$\r$\n$\r$\nYour book holds your people, projects and locations. Any other EF app that uses your book loses them too.$\r$\n$\r$\nChoose No to keep it." /SD IDNO IDNO keepbook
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
