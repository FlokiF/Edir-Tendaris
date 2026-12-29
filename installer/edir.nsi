; Інсталятор для поточного користувача. Дані в %APPDATA%\world.edir.tendaris не чіпає.
; Ним же користується оновлення з програми: вона запускає його з /P /UPDATE /R.
;   /P  показати лише перебіг, без запитань     /S  без вікон
;   /R  запустити програму після встановлення
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!define APPNAME "Едір - Тендаріс"
!ifndef VERSION
  !define VERSION "1.5.0-rc.1"
!endif
; Тека зі зібраною програмою. Для збірки у Windows: makensis /DREL=..\src-tauri\target\release edir.nsi
!ifndef REL
  !define REL "..\src-tauri\target\x86_64-pc-windows-gnu\release"
!endif
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\EdirTendaris"

Name "${APPNAME}"
OutFile "Edir-Tendaris-Setup-${VERSION}.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Edir-Tendaris"
InstallDirRegKey HKCU "${UNKEY}" "InstallLocation"
SetCompressor /SOLID lzma

; Windows приймає тут лише числа, тому «1.5.0-rc.1» стає «1.5.0».
!searchparse /noerrors "${VERSION}-" "" NUMBERS "-"
VIProductVersion "${NUMBERS}.0"
VIAddVersionKey /LANG=1058 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1058 "FileDescription" "Встановлення ${APPNAME}"
VIAddVersionKey /LANG=1058 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1058 "LegalCopyright" ""

Var Passive
Var Updating
Var Relaunch

!define MUI_ICON "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\edir-tendaris.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Запустити ${APPNAME}"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfPassive
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Ukrainian"

!macro Flag NAME VAR
  ClearErrors
  ${GetOptions} $R0 "${NAME}" $R1
  ${IfNot} ${Errors}
    StrCpy ${VAR} 1
  ${EndIf}
!macroend

Function .onInit
  StrCpy $Passive 0
  StrCpy $Updating 0
  StrCpy $Relaunch 0
  ${GetParameters} $R0
  !insertmacro Flag "/P" $Passive
  !insertmacro Flag "/UPDATE" $Updating
  !insertmacro Flag "/R" $Relaunch
FunctionEnd

Function SkipIfPassive
  ${If} $Passive = 1
    Abort
  ${EndIf}
FunctionEnd

; Запущену програму не можна замінити. Під час оновлення вона щойно закривається,
; тому спершу чекаємо до 30 секунд і лише потім просимо закрити її вручну.
!macro WaitClosed UN
Function ${UN}WaitClosed
  StrCpy $1 0
  retry:
  IfFileExists "$INSTDIR\edir-tendaris.exe" 0 free
  ClearErrors
  FileOpen $0 "$INSTDIR\edir-tendaris.exe" a
  IfErrors 0 opened
    IntOp $1 $1 + 1
    ${If} $1 < 60
      Sleep 500
      Goto retry
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Закрийте ${APPNAME} і натисніть «Повторити»." /SD IDCANCEL IDRETRY again
    SetErrorLevel 2
    Abort "Програму не закрито. Стара версія лишилася без змін."
  again:
    StrCpy $1 0
    Goto retry
  opened:
  FileClose $0
  free:
FunctionEnd
!macroend
!insertmacro WaitClosed ""
!insertmacro WaitClosed "un."

Section "Програма"
  ${If} $Passive = 1
    SetAutoClose true
  ${EndIf}
  Call WaitClosed
  SetOutPath "$INSTDIR"

  ; Нова програма спершу записується поруч і лише потім стає на місце старої,
  ; тож обірване оновлення лишає робочу версію.
  Delete "$INSTDIR\edir-tendaris.new.exe"
  Delete "$INSTDIR\edir-tendaris.old.exe"
  ClearErrors
  File /oname=edir-tendaris.new.exe "${REL}\edir-tendaris.exe"
  IfErrors failed
  IfFileExists "$INSTDIR\edir-tendaris.exe" 0 place
    ClearErrors
    Rename "$INSTDIR\edir-tendaris.exe" "$INSTDIR\edir-tendaris.old.exe"
    IfErrors failed
  place:
  ClearErrors
  Rename "$INSTDIR\edir-tendaris.new.exe" "$INSTDIR\edir-tendaris.exe"
  IfErrors 0 placed
    Rename "$INSTDIR\edir-tendaris.old.exe" "$INSTDIR\edir-tendaris.exe"
    Goto failed
  failed:
    Delete "$INSTDIR\edir-tendaris.new.exe"
    SetErrorLevel 2
    MessageBox MB_OK|MB_ICONEXCLAMATION "Не вдалося записати нову версію. Стара лишається без змін." /SD IDOK
    ${If} $Relaunch = 1
      Exec '"$INSTDIR\edir-tendaris.exe"'
    ${EndIf}
    Abort
  placed:
  Delete "$INSTDIR\edir-tendaris.old.exe"

  File /nonfatal "${REL}\WebView2Loader.dll"
  File "Інструкція.txt"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${APPNAME}.lnk" "$INSTDIR\edir-tendaris.exe"
  CreateShortcut "$SMPROGRAMS\${APPNAME} — інструкція.lnk" "$INSTDIR\Інструкція.txt"
  ; Під час оновлення не повертаємо ярлик, який користувач прибрав.
  ${If} $Updating = 0
    CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\edir-tendaris.exe"
  ${EndIf}
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\edir-tendaris.exe"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1

  ${If} $Relaunch = 1
    Exec '"$INSTDIR\edir-tendaris.exe"'
  ${EndIf}
SectionEnd

Section "Uninstall"
  Call un.WaitClosed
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
