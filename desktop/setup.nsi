Unicode true
RequestExecutionLevel user
Name "Frexi"
OutFile "publish\Frexi-Windows-x64-Setup.exe"
; Keep the original folder and registry key so that Frexi replaces an earlier installation.
InstallDir "$LOCALAPPDATA\Programs\DairePlanlayici"
Icon "App.ico"
UninstallIcon "App.ico"
SetCompressor /SOLID lzma

!include "LogicLib.nsh"
!include "x64.nsh"
!define WEBVIEW_KEY "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SerkanBlt.DairePlanlayici"

Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Bu paket Windows x64 içindir."
    Abort
  ${EndIf}
  SetRegView 32
  ReadRegStr $0 HKLM "${WEBVIEW_KEY}" "pv"
  ReadRegStr $1 HKCU "${WEBVIEW_KEY}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ${If} $1 == ""
    ${OrIf} $1 == "0.0.0.0"
      !ifdef WEBVIEW_INSTALLER
        InitPluginsDir
        File "/oname=$PLUGINSDIR\WebView2Setup.exe" "${WEBVIEW_INSTALLER}"
        ExecWait '"$PLUGINSDIR\WebView2Setup.exe" /silent /install' $2
        ${If} $2 != 0
          MessageBox MB_ICONSTOP "WebView2 kurulamadı. Windows hata kodu $2."
          Abort
        ${EndIf}
      !else
        MessageBox MB_ICONSTOP "Önce Microsoft Edge WebView2 Runtime bileşenini kurun."
        Abort
      !endif
    ${EndIf}
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "publish\win-x64\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  Delete "$INSTDIR\DairePlanlayici.Desktop.*"
  Delete "$SMPROGRAMS\3D Daire Planlayıcı.lnk"
  CreateShortcut "$SMPROGRAMS\Frexi.lnk" "$INSTDIR\Frexi.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "Frexi"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "SerkanBlt"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
  StrCmp "$INSTDIR" "$LOCALAPPDATA\Programs\DairePlanlayici" 0 unexpected_path
  Delete "$SMPROGRAMS\Frexi.lnk"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  RMDir /r "$INSTDIR"
  Goto done
unexpected_path:
  MessageBox MB_ICONSTOP "Kurulum klasörü doğrulanamadı."
  Abort
done:
SectionEnd
