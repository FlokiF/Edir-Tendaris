; Інсталятор для поточного користувача. Дані в %APPDATA%\world.edir.tendaris не чіпає.
Unicode true
!include "MUI2.nsh"
!define APPNAME "Едір - Тендаріс"
!define VERSION "1.0.0"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\EdirTendaris"
!define REL "..\src-tauri\target\x86_64-pc-windows-gnu\release"

Name "${APPNAME}"
OutFile "Edir-Tendaris-Setup-${VERSION}.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Edir-Tendaris"
InstallDirRegKey HKCU "${UNKEY}" "InstallLocation"
SetCompressor /SOLID lzma

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1058 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1058 "FileDescription" "Встановлення ${APPNAME}"
VIAddVersionKey /LANG=1058 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1058 "LegalCopyright" ""

!define MUI_ICON "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\edir-tendaris.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Запустити ${APPNAME}"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Ukrainian"

; Запущену програму не можна замінити: просимо її закрити.
!macro CloseCheck ID
  retry_${ID}:
  IfFileExists "$INSTDIR\edir-tendaris.exe" 0 free_${ID}
  ClearErrors
  FileOpen $0 "$INSTDIR\edir-tendaris.exe" a
  IfErrors 0 close_${ID}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Закрийте ${APPNAME} і натисніть «Повторити»." /SD IDCANCEL IDRETRY retry_${ID}
    Abort
  close_${ID}:
  FileClose $0
  free_${ID}:
!macroend

Section "Програма"
  !insertmacro CloseCheck in
  SetOutPath "$INSTDIR"
  File "${REL}\edir-tendaris.exe"
  File "${REL}\WebView2Loader.dll"
  File "Інструкція.txt"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${APPNAME}.lnk" "$INSTDIR\edir-tendaris.exe"
  CreateShortcut "$SMPROGRAMS\${APPNAME} — інструкція.lnk" "$INSTDIR\Інструкція.txt"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\edir-tendaris.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\edir-tendaris.exe"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  !insertmacro CloseCheck un
  Delete "$INSTDIR\edir-tendaris.exe"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\Інструкція.txt"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${APPNAME}.lnk"
  Delete "$SMPROGRAMS\${APPNAME} — інструкція.lnk"
  Delete "$DESKTOP\${APPNAME}.lnk"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
