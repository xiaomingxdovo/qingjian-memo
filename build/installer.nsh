!macro customInit
  # Older Qingjian installers shipped an uninstaller whose process check could
  # mistake the uninstaller itself for the running app. Replace that binary
  # before electron-builder invokes it during an in-place upgrade.
  ReadRegStr $R8 HKLM "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  ${if} $R8 != ""
  ${andIf} ${FileExists} "$R8\${UNINSTALL_FILENAME}"
    InitPluginsDir
    File \
      "/oname=$PLUGINSDIR\qingjian-fixed-uninstaller.exe" \
      "${UNINSTALLER_OUT_FILE}"
    ClearErrors
    CopyFiles \
      /SILENT \
      "$PLUGINSDIR\qingjian-fixed-uninstaller.exe" \
      "$R8\${UNINSTALL_FILENAME}"
    IfErrors 0 qingjian_uninstaller_replaced
      MessageBox MB_OK|MB_ICONSTOP \
        "无法更新旧版卸载组件，请关闭其他安装窗口后重新运行安装包。"
      SetErrorLevel 5
      Quit
    qingjian_uninstaller_replaced:
  ${endif}
!macroend

!macro customCheckAppRunning
  qingjian_check_running:
    !insertmacro nsProcess::FindProcess "${APP_EXECUTABLE_FILENAME}" $R0
    ${if} $R0 == 0
      DetailPrint "正在关闭运行中的${PRODUCT_NAME}..."
      !insertmacro nsProcess::CloseProcess "${APP_EXECUTABLE_FILENAME}" $R0
      Sleep 1200
      !insertmacro nsProcess::FindProcess "${APP_EXECUTABLE_FILENAME}" $R0
      ${if} $R0 == 0
        !insertmacro nsProcess::KillProcess "${APP_EXECUTABLE_FILENAME}" $R0
        Sleep 800
        !insertmacro nsProcess::FindProcess "${APP_EXECUTABLE_FILENAME}" $R0
      ${endif}

      ${if} $R0 == 0
        MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION \
          "$(appCannotBeClosed)" \
          /SD IDCANCEL \
          IDRETRY qingjian_check_running \
          IDCANCEL qingjian_cancel_install
      ${endif}
    ${endif}
    Goto qingjian_check_done

  qingjian_cancel_install:
    SetErrorLevel 1223
    Quit

  qingjian_check_done:
!macroend
