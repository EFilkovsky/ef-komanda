!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION "Keep your EF Komanda book?$\r$\n$\r$\nYes keeps your people, projects and locations. The file is shared with other EF apps.$\r$\nNo deletes it for good." /SD IDYES IDYES keepbook
      RMDir /r "$APPDATA\EF Tools"
    keepbook:
  ${endIf}
!macroend
