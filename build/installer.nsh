; ---- The install-for page (Piece 8, as far as electron-builder's installer allows; R004 Job 3) ----
;
; Komanda's installer is electron-builder's assisted installer. It keeps its own pages, so Piece 8's
; welcome page is not drawn here (that waits for the installer swap). What it can carry:
;   - "Everyone on this PC" is picked when the page opens (package.json, selectPerMachineByDefault;
;     DEC-106), with Piece 8's line under it (DEC-126 R004 approval 18);
;   - on an update, the other way is unavailable, with Piece 8's hint (R004 approval 19, DEC-135);
;   - a silent install that can't ask Windows for approval installs for Just me (DEC-125 item 2).
;
; How the words get there. electron-builder gives its own words for this page as texts named
; forAll, onlyForMe, freshInstallForAll and freshInstallForCurrent, and it sets them after this
; file is read. Setting a text of the same name here is NSIS warning 6030, which stops the build
; (the first 1.8.0 build on Eyal's PC stopped on it, R010), and electron-builder's words would win
; anyway. So this file sets no text of electron-builder's. It has texts of its own, and writes them
; onto the page's controls when the page shows, the way electron-builder provides for: a function
; named in MUI_PAGE_CUSTOMFUNCTION_SHOW, set from the customWelcomePage macro.

; Inserted just before electron-builder's install-for page: it names the function that runs when
; that page is on screen, once its controls exist.
!macro customWelcomePage
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW komandaInstallModeShow
!macroend

; Inserted after electron-builder has loaded the installer's language.
!macro customHeader
  !ifndef BUILD_UNINSTALLER
    ; Plain words, not language texts. The installer carries every language electron-builder has,
    ; and a language text set for English alone is NSIS warning 6040 for each of the others, which
    ; stops the build too. EF Komanda is in English, and so are these lines, whatever the
    ; language of the rest of the installer.
    !define KOMANDA_FOR_ALL "Everyone on this PC"
    !define KOMANDA_JUST_ME "Just me"
    !define KOMANDA_FRESH_EVERYONE "Windows asks for approval now and for each update. Goes in Program Files."
    !define KOMANDA_FRESH_JUST_ME "No approval needed. Goes in your own user folder."
    !define KOMANDA_UPDATE_EVERYONE "EF Komanda is already installed for everyone on this PC. To change that, uninstall it first."
    !define KOMANDA_UPDATE_JUST_ME "EF Komanda is already installed just for you. To change that, uninstall it first."

    Function komandaInstallModeShow
      ; The two choices, in Piece 8's words. electron-builder adds the Windows user's name after
      ; "only for me"; that is kept.
      System::Call "advapi32::GetUserName(t.r0,*i${NSIS_MAX_STRLEN})i"
      SendMessage $MultiUser.InstallModePage.AllUsers ${WM_SETTEXT} 0 "STR:${KOMANDA_FOR_ALL}"
      SendMessage $MultiUser.InstallModePage.CurrentUser ${WM_SETTEXT} 0 "STR:${KOMANDA_JUST_ME} ($0)"
      ; On an update the installer keeps the way the app was first installed, so nobody ends up
      ; with two copies. The other way is made unavailable, and the line under the choices says why.
      ${if} $hasPerMachineInstallation == "1"
      ${andif} $hasPerUserInstallation == "0"
        EnableWindow $MultiUser.InstallModePage.CurrentUser 0
        ${NSD_OnClick} $MultiUser.InstallModePage.AllUsers komandaKeepLine
        SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:${KOMANDA_UPDATE_EVERYONE}"
      ${elseif} $hasPerUserInstallation == "1"
      ${andif} $hasPerMachineInstallation == "0"
        EnableWindow $MultiUser.InstallModePage.AllUsers 0
        ${NSD_OnClick} $MultiUser.InstallModePage.CurrentUser komandaKeepLine
        SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:${KOMANDA_UPDATE_JUST_ME}"
      ${elseif} $hasPerMachineInstallation == "0"
      ${andif} $hasPerUserInstallation == "0"
        ; A fresh install: the line under the choices is Piece 8's, for the way that is picked,
        ; now and after each change of choice.
        ${NSD_OnClick} $MultiUser.InstallModePage.AllUsers komandaFreshChange
        ${NSD_OnClick} $MultiUser.InstallModePage.CurrentUser komandaFreshChange
        SendMessage $MultiUser.InstallModePage.AllUsers ${BM_GETCHECK} 0 0 $1
        ${if} $1 = ${BST_CHECKED}
          SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:${KOMANDA_FRESH_EVERYONE}"
        ${else}
          SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:${KOMANDA_FRESH_JUST_ME}"
        ${endif}
      ${endif}
      ; With a copy installed both ways, electron-builder's own lines stay: each names the folder
      ; of the copy that choice would update.
    FunctionEnd
    ; A click on the one way left keeps the hint where it is.
    Function komandaKeepLine
      Pop $0
    FunctionEnd
    ; A change of choice on a fresh install. It does what electron-builder's own handler did, with
    ; Piece 8's line: the shield on the Next button shows when Windows will ask for approval.
    Function komandaFreshChange
      Pop $1
      nsDialogs::GetUserData $1
      Pop $1
      GetDlgItem $0 $hwndParent 1
      ${if} "$1" == "0"
        SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:${KOMANDA_FRESH_JUST_ME}"
        SendMessage $0 ${BCM_SETSHIELD} 0 0
      ${else}
        SendMessage $RadioButtonLabel1 ${WM_SETTEXT} 0 "STR:${KOMANDA_FRESH_EVERYONE}"
        ${ifNot} ${UAC_IsAdmin}
          SendMessage $0 ${BCM_SETSHIELD} 0 1
        ${else}
          SendMessage $0 ${BCM_SETSHIELD} 0 0
        ${endif}
      ${endif}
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
  ; The update folder, AppData\Local\ef-komanda-updater (R013, golden rules 3.4). The installer
  ; copies itself there as installer.exe at every install, and the app's updater keeps its
  ; downloads there, so a real uninstall left a full installer behind. It goes on a real uninstall,
  ; whatever the answer about the book, with clicks or /S. It stays in an update: the new installer
  ; runs this uninstaller with /KEEP_APP_DATA and --updated, and may be running from that folder.
  ; Installed for everyone, it is the folder of the person the uninstaller runs as; other people's
  ; profiles are not touched.
  ${ifNot} ${isUpdated}
    Push $R0
    Push $R1
    ClearErrors
    ${GetParameters} $R0
    ${GetOptions} $R0 "/KEEP_APP_DATA" $R1
    ${if} ${Errors}
      ${if} $installMode == "all"
        SetShellVarContext current
      ${endif}
      RMDir /r "$LOCALAPPDATA\ef-komanda-updater"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    ${endif}
    ClearErrors
    Pop $R1
    Pop $R0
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
    ; Answered No, or /S (R014, golden rules 3.4): only the person's own files stay. Electron's
    ; own folders and files in AppData\Roaming\ef-komanda go, by name (komandaDeleteCaches, which
    ; says what stays and why), and so does nothing in EF Tools: the book stays. After
    ; Yes the whole folder is already gone, and these find nothing. Never in an update: this is
    ; inside "not an update", and /KEEP_APP_DATA, which the new installer always gives, skips it too.
    Push $R0
    Push $R1
    ClearErrors
    ${GetParameters} $R0
    ${GetOptions} $R0 "/KEEP_APP_DATA" $R1
    ${if} ${Errors}
      ${if} $installMode == "all"
        SetShellVarContext current
      ${endif}
      !insertmacro komandaDeleteCaches "$APPDATA\ef-komanda"
      ${if} $installMode == "all"
        SetShellVarContext all
      ${endif}
    ${endif}
    ClearErrors
    Pop $R1
    Pop $R0
  ${endIf}
!macroend

; Electron's own folders and files, which it makes again at the next start (R014, R015: the same
; names as EF Dubldit's). Nothing the person made, by name only, never by wildcard.
; Kept, the person's: window-state.json (the window and its text size), maps.json (the map key),
; komanda-report.log (the app's own log, counts only), Local Storage (views, columns, drafts).
; Kept, Local State: it holds the Windows-locked key that opens the saved email password (Send
; from my own email) and the remembered sign in. Without it both are lost.
; Gone, Preferences: it holds only what the app sets at every start (spelling in en-US) and an
; empty zoom list; the person's text size lives in window-state.json.
!macro komandaDeleteCaches DIR
  RMDir /r "${DIR}\Cache"
  RMDir /r "${DIR}\Code Cache"
  RMDir /r "${DIR}\GPUCache"
  RMDir /r "${DIR}\GrShaderCache"
  RMDir /r "${DIR}\ShaderCache"
  RMDir /r "${DIR}\DawnGraphiteCache"
  RMDir /r "${DIR}\DawnWebGPUCache"
  RMDir /r "${DIR}\GPUPersistentCache"
  RMDir /r "${DIR}\blob_storage"
  RMDir /r "${DIR}\Network"
  RMDir /r "${DIR}\Shared Dictionary"
  RMDir /r "${DIR}\SharedStorage"
  RMDir /r "${DIR}\Session Storage"
  RMDir /r "${DIR}\IndexedDB"
  RMDir /r "${DIR}\Service Worker"
  RMDir /r "${DIR}\WebStorage"
  RMDir /r "${DIR}\Extension State"
  RMDir /r "${DIR}\Crashpad"
  Delete "${DIR}\DIPS"
  Delete "${DIR}\DIPS-wal"
  Delete "${DIR}\DIPS-journal"
  Delete "${DIR}\SharedStorage-wal"
  Delete "${DIR}\declarative_performance_observer.db"
  Delete "${DIR}\declarative_performance_observer.db-journal"
  Delete "${DIR}\Preferences"
  Delete "${DIR}\lockfile"
  Delete "${DIR}\.updaterId"
!macroend

; Installed apps shows the install folder (R014, the tester's K6). electron-builder writes the
; folder only under its own key, not under the Uninstall key that Installed apps reads. The
; uninstaller deletes that whole key, so nothing is left behind.
!macro customInstall
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" InstallLocation "$INSTDIR"
  ; The old icon after an update (R020; Branding R006, finding 2). On the Lilith PC, after an update
  ; over 1.7.4, the taskbar and the desktop shortcut kept the old icon: an update keeps the shortcuts
  ; as they were, and Windows kept its picture of them. So the shortcuts that are there are written
  ; again, pointing at the new program and its icon, and Windows is told the icons changed. A
  ; shortcut the person deleted is not made again.
  ${If} ${FileExists} "$newStartMenuLink"
    CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ${EndIf}
  ${If} ${FileExists} "$newDesktopLink"
    CreateShortCut "$newDesktopLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newDesktopLink" "${APP_ID}"
  ${EndIf}
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
