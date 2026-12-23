; 升级安装时维护页默认选择“直接覆盖安装（请勿卸载）”，保留运行中多开联接与用户数据；同版本默认覆盖重装，降级默认先卸旧程序。
; ZaijiUnlinkOnly 为 1 时仅摘除重解析点/联接外壳、保留普通文件与普通目录；为 0 时执行完整清空。
Var /GLOBAL ZaijiUnlinkOnly
; ZaijiLegacyInstDir 记录升级前末尾为 \崽记 的旧版安装目录（如 E:\崽记），用于升级后安全清理旧程序文件。
Var /GLOBAL ZaijiLegacyInstDir

; $ReinstallPageCheck 为 1 表示第一项、2 表示第二项，只在首次进入该页时设置，返回此页时保留用户选择。
; 升级页（$R0 = 1）默认选第二项（直接覆盖安装，不调旧版卸载器、不摘运行中多开联接）；
; 同版本页（$R0 = 0）默认选第一项（覆盖重装），降级页（$R0 = -1）默认选第一项（安全卸载旧程序）；$WixMode 为 1 时沿用 MSI 迁移流程。
!macro ZaijiChooseDefaultMaintenanceOption
  ${If} $ReinstallPageCheck == ""
  ${AndIf} $WixMode <> 1
    ${If} $R0 = 1
      StrCpy $ReinstallPageCheck 2
    ${Else}
      StrCpy $ReinstallPageCheck 1
    ${EndIf}
  ${EndIf}
!macroend

; $R2、$R3 分别为第一、第二项的控件句柄。焦点落到当前所选操作。
!macro ZaijiFocusMaintenanceOption
  ${If} $ReinstallPageCheck = 2
    ${NSD_SetFocus} $R3
  ${Else}
    ${NSD_SetFocus} $R2
  ${EndIf}
!macroend

; $R1 返回第一项是否选中。被动模式没有控件，从记录的选择还原；默认与界面一致选第一项。
!macro ZaijiReadMaintenanceOption
  ${If} $PassiveMode = 1
    StrCpy $R1 ${BST_CHECKED}
    ${If} $ReinstallPageCheck = 2
      StrCpy $R1 ${BST_UNCHECKED}
    ${EndIf}
  ${Else}
    ${NSD_GetState} $R2 $R1
  ${EndIf}
!macroend

; 生成纯 Win32 重解析点安全递归删除函数（UN 为 "" 生成安装段版本，为 "un." 生成卸载段版本）。
; 遇到任何 NTFS Junction、符号链接或挂载点时仅摘除联接外壳并立即返回，绝不遍历或修改外部目标目录。
!macro DEFINE_ZAIJI_SAFE_RMDIR_TREE UN
Function ${UN}ZaijiSafeRmDirTree
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4

  ; 剥离尾部反斜杠，避免 GetFileAttributesW 对带尾斜杠的联接路径解析到目标目录属性。
  ${Do}
    StrCpy $1 $0 "" -1
    ${If} $1 != "\"
      ${ExitDo}
    ${EndIf}
    StrCpy $0 $0 -1
  ${Loop}

  ; 防御空路径与盘符根（如 C: / C:\），绝不触碰长度 <= 3 的顶层路径。
  StrLen $1 $0
  ${If} $1 <= 3
    Goto done
  ${EndIf}

  ; 读取目标路径 Win32 属性，-1（INVALID_FILE_ATTRIBUTES）表示目标不存在。
  System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
  ${If} $1 = -1
    Goto done
  ${EndIf}

  ; 检查 FILE_ATTRIBUTE_REPARSE_POINT（0x400）：无论模式 0/1 一律仅摘除联接外壳并立即返回。
  IntOp $2 $1 & 0x400
  ${If} $2 <> 0
    IntOp $2 $1 & 0x10
    ${If} $2 <> 0
      System::Call 'kernel32::RemoveDirectoryW(w r0) i .r2'
      ${If} $2 = 0
        System::Call 'kernel32::SetFileAttributesW(w r0, i 0x80)'
        System::Call 'kernel32::RemoveDirectoryW(w r0) i .r2'
        ${If} $2 = 0
          RMDir /REBOOTOK "$0"
        ${EndIf}
      ${EndIf}
    ${Else}
      System::Call 'kernel32::DeleteFileW(w r0) i .r2'
      ${If} $2 = 0
        System::Call 'kernel32::SetFileAttributesW(w r0, i 0x80)'
        System::Call 'kernel32::DeleteFileW(w r0) i .r2'
        ${If} $2 = 0
          Delete /REBOOTOK "$0"
        ${EndIf}
      ${EndIf}
    ${EndIf}
    Goto done
  ${EndIf}

  ; 检查 FILE_ATTRIBUTE_DIRECTORY（0x10）：普通文件仅在非仅摘联接模式下删除。
  IntOp $2 $1 & 0x10
  ${If} $2 = 0
    ${If} $ZaijiUnlinkOnly <> 1
      SetFileAttributes "$0" NORMAL
      Delete /REBOOTOK "$0"
    ${EndIf}
    Goto done
  ${EndIf}

  ; 普通目录（已确认非重解析点）：递归遍历子项；仅在非仅摘联接模式下移除空目录本身。
  ClearErrors
  FindFirst $3 $4 "$0\*"
  ${IfNot} ${Errors}
    ${DoWhile} $4 != ""
      ${If} $4 != "."
      ${AndIf} $4 != ".."
        Push "$0\$4"
        Call ${UN}ZaijiSafeRmDirTree
      ${EndIf}
      ClearErrors
      FindNext $3 $4
      ${If} ${Errors}
        StrCpy $4 ""
      ${EndIf}
    ${Loop}
    FindClose $3
  ${EndIf}

  ${If} $ZaijiUnlinkOnly <> 1
    SetFileAttributes "$0" NORMAL
    RMDir /REBOOTOK "$0"
  ${EndIf}

  done:
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd
!macroend

; 安全递归删除目录封装：按 UN 前缀调用对应版本的重解析点安全删除函数。
!macro ZaijiSafeRmDirDir UN DIR_PATH
  Push "${DIR_PATH}"
  Call ${UN}ZaijiSafeRmDirTree
!macroend

; 在安装前卸载调用旧版 uninstall.exe 前，先仅摘除全部应用数据目录中的 NTFS 联接外壳（保留用户配置文件），
; 防止旧版卸载器自带的递归删除穿透联接误删游戏目录或桌面文件。
!macro ZaijiPrepareSafeOldUninstall
  ${If} $UpdateMode <> 1
    StrCpy $ZaijiUnlinkOnly 1
    SetShellVarContext current
    !insertmacro ZaijiSafeRmDirDir "" "$APPDATA\${BUNDLEID}"
    !insertmacro ZaijiSafeRmDirDir "" "$LOCALAPPDATA\${BUNDLEID}"
    !insertmacro ZaijiSafeRmDirDir "" "$APPDATA\yys-helper"
    !insertmacro ZaijiSafeRmDirDir "" "$LOCALAPPDATA\yys-helper"
    !insertmacro ZaijiSafeRmDirDir "" "$APPDATA\com.zaiji.desktop"
    !insertmacro ZaijiSafeRmDirDir "" "$LOCALAPPDATA\com.zaiji.desktop"
    !insertmacro ZaijiSafeRmDirDir "" "$APPDATA\com.stick.yys-tauri-smoke"
    !insertmacro ZaijiSafeRmDirDir "" "$LOCALAPPDATA\com.stick.yys-tauri-smoke"
    !insertmacro SetContext
    StrCpy $ZaijiUnlinkOnly 0
  ${EndIf}
!macroend

; 维护页走“安装前卸载”（reinst_uninstall）调用旧版 uninstall.exe 时，统一在 _?=$4 之前追加 /UPDATE /P：
; 彻底阻断旧版卸载器（含 9a5b5ab 等无条件清数据版本）删除 AppData/LocalAppData、原安装路径及自启项，并跳过恐吓性已勾选确认页。
; 读取当前或历史厂商键（Software\stick\崽记）记录的安装目录至 $4；兼容标识符从 com.stick.yys-tauri-smoke 迁移至 com.zaiji.desktop。
!macro ZaijiReadPrevInstallLocation
  ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""
  ${If} $4 == ""
    ReadRegStr $4 SHCTX "Software\stick\${PRODUCTNAME}" ""
  ${EndIf}
!macroend

; 将注册表读取到的旧安装目录 $4 规范化应用至 $INSTDIR：
; 若末尾为 \${PRODUCTNAME}（如 E:\崽记 或 %LOCALAPPDATA%\崽记），自动迁移为同级英文目录 \${INSTALLDIRNAME}（如 E:\Zaiji），
; 并将原旧目录保存到 $ZaijiLegacyInstDir，便于安装完成后清理旧目录程序文件；其他自定义目录保持不变。
!macro ZaijiApplyRestoredInstallLocation
  StrCpy $ZaijiLegacyInstDir ""
  ${If} $4 != ""
    Push $5
    Push $6
    Push $7
    Push $8
    Push $9
    StrCpy $5 $4
    ${Do}
      StrCpy $6 $5 "" -1
      ${If} $6 != "\"
        ${ExitDo}
      ${EndIf}
      StrCpy $5 $5 -1
    ${Loop}
    StrCpy $6 "\${PRODUCTNAME}"
    StrLen $7 $6
    StrLen $8 $5
    ${If} $8 > $7
      IntOp $9 0 - $7
      StrCpy $8 $5 "" $9
      ${If} $8 == $6
        StrCpy $ZaijiLegacyInstDir $5
        StrCpy $5 $5 $9
        StrCpy $5 "$5\${INSTALLDIRNAME}"
      ${EndIf}
    ${EndIf}
    StrCpy $INSTDIR $5
    Pop $9
    Pop $8
    Pop $7
    Pop $6
    Pop $5
  ${EndIf}
!macroend

!macro ZaijiAppendSafeOldUninstallArgs
  StrCpy $R1 "$R1 /UPDATE /P"
!macroend

; 覆写上游 Tauri 简体中文升级维护页文案，消除“推荐先卸载当前版本”的反向误导，明确推荐保留数据直接覆盖安装。
!macro ZaijiOverrideZhCnStrings
  !ifdef LANG_SIMPCHINESE
    LangString olderOrUnknownVersionInstalled ${LANG_SIMPCHINESE} "系统中已存在版本为 $R4 的 ${PRODUCTNAME}。推荐直接覆盖安装（完整保留账号配置、用户数据与运行中的多开窗口）。选择操作后点击下一步继续。"
    LangString dontUninstall ${LANG_SIMPCHINESE} "直接覆盖安装（保留用户数据与运行中多开，推荐）"
    LangString uninstallBeforeInstalling ${LANG_SIMPCHINESE} "先卸载旧程序再安装（同样保留用户数据）"
  !endif
!macroend

; 仅清理本项目已知安装程序文件与独占资源子目录（绝不触碰任何用户数据目录）。
; UN 在安装段传 ""、在卸载段传 "un."；TARGET_DIR 在卸载段传 "$INSTDIR"、在安装前卸载段传 "$4"。
!macro ZaijiPurgeAppProgramFiles UN TARGET_DIR
  StrCpy $ZaijiUnlinkOnly 0
  ${If} "${TARGET_DIR}" != ""
    Delete /REBOOTOK "${TARGET_DIR}\${MAINBINARYNAME}.exe"
    Delete /REBOOTOK "${TARGET_DIR}\崽记.exe"
    Delete /REBOOTOK "${TARGET_DIR}\uninstall.exe"
    Delete /REBOOTOK "${TARGET_DIR}\yys-helper.exe"
    Delete /REBOOTOK "${TARGET_DIR}\yys-helper-tauri.exe"
    Delete /REBOOTOK "${TARGET_DIR}\zaiji-desktop.exe"

    !insertmacro ZaijiSafeRmDirDir "${UN}" "${TARGET_DIR}\readers"
    !insertmacro ZaijiSafeRmDirDir "${UN}" "${TARGET_DIR}\pet-models"
    !insertmacro ZaijiSafeRmDirDir "${UN}" "${TARGET_DIR}\resources"
    RMDir /REBOOTOK "${TARGET_DIR}"
  ${EndIf}
!macroend

; 仅在用户显式勾选“删除应用程序数据”时调用：安全清空当前与历史版本崽记用户数据及注册表项，绝不穿透 NTFS 联接。
!macro ZaijiPurgeUserData UN
  StrCpy $ZaijiUnlinkOnly 0
  SetShellVarContext current
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$APPDATA\${BUNDLEID}"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$LOCALAPPDATA\${BUNDLEID}"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$LOCALAPPDATA\ZaijiRecoveryBackup\${BUNDLEID}"
  RMDir "$LOCALAPPDATA\ZaijiRecoveryBackup"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$APPDATA\yys-helper"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$LOCALAPPDATA\yys-helper"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$APPDATA\com.zaiji.desktop"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$LOCALAPPDATA\com.zaiji.desktop"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$APPDATA\com.stick.yys-tauri-smoke"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$LOCALAPPDATA\com.stick.yys-tauri-smoke"
  !insertmacro ZaijiSafeRmDirDir "${UN}" "$LOCALAPPDATA\ZaijiRecoveryBackup\com.stick.yys-tauri-smoke"
  RMDir "$LOCALAPPDATA\ZaijiRecoveryBackup"
  !insertmacro SetContext

  DeleteRegKey SHCTX "${MANUPRODUCTKEY}"
  DeleteRegKey /ifempty SHCTX "${MANUKEY}"
  DeleteRegKey SHCTX "Software\stick\${PRODUCTNAME}"
  DeleteRegKey /ifempty SHCTX "Software\stick"
  DeleteRegValue HKCU "${MANUPRODUCTKEY}" "Installer Language"
  DeleteRegKey /ifempty HKCU "${MANUPRODUCTKEY}"
  DeleteRegKey /ifempty HKCU "${MANUKEY}"
  DeleteRegValue HKCU "Software\stick\${PRODUCTNAME}" "Installer Language"
  DeleteRegKey /ifempty HKCU "Software\stick\${PRODUCTNAME}"
  DeleteRegKey /ifempty HKCU "Software\stick"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\yys-helper"
!macroend

; 安装向导执行“安装前卸载”之后（reinst_uninstall 末尾）：仅清理旧版安装目录下的程序残留，绝不绕过复选框删用户数据。
!macro ZaijiPurgeAfterReinstallUninstall
  ${If} $UpdateMode <> 1
    !insertmacro ZaijiPurgeAppProgramFiles "" "$4"
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; 包内主程序和读取组件均为必需文件；覆盖升级前使用 LogicLib 检测当前及历史安装目录中运行中的旧版主程序。
  AllowSkipFiles off
  ${If} ${FileExists} "$INSTDIR\崽记.exe"
    !insertmacro CheckIfAppIsRunning "$INSTDIR\崽记.exe" "${PRODUCTNAME}"
  ${EndIf}
  ${If} $ZaijiLegacyInstDir != ""
  ${AndIf} $ZaijiLegacyInstDir != "$INSTDIR"
  ${AndIf} ${FileExists} "$ZaijiLegacyInstDir\崽记.exe"
    !insertmacro CheckIfAppIsRunning "$ZaijiLegacyInstDir\崽记.exe" "${PRODUCTNAME}"
  ${EndIf}
  ${If} $ZaijiLegacyInstDir != ""
  ${AndIf} $ZaijiLegacyInstDir != "$INSTDIR"
  ${AndIf} ${FileExists} "$ZaijiLegacyInstDir\${MAINBINARYNAME}.exe"
    !insertmacro CheckIfAppIsRunning "$ZaijiLegacyInstDir\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  ${EndIf}
  ReadRegStr $9 SHCTX "Software\stick\${PRODUCTNAME}" ""
  ${If} $9 != ""
  ${AndIf} $9 != "$INSTDIR"
  ${AndIf} $9 != "$ZaijiLegacyInstDir"
  ${AndIf} ${FileExists} "$9\崽记.exe"
    !insertmacro CheckIfAppIsRunning "$9\崽记.exe" "${PRODUCTNAME}"
  ${EndIf}
!macroend

; 安装完成后清理历史版本遗留主程序与读取组件，并将指向旧版主程序/旧目录的开机自启注册表项平滑改指新版主程序。
; 当前读取组件在 LocalAppData 的 reader-runtime 中使用运行副本，安装目录里的旧文件名不再被任何代码引用；
; 旧版仍被游戏进程占用时 Delete 会失败，忽略即可，不阻断安装。
; 淘汰读取组件版本号时，把旧文件名加到这里；这里绝不能出现 reader_paths.rs 中的当前文件名。
!macro NSIS_HOOK_POSTINSTALL
  Delete "$INSTDIR\崽记.exe"
  Delete "$INSTDIR\yys-helper.exe"
  Delete "$INSTDIR\readers\yys_identity_agent_v5.dll"
  Delete "$INSTDIR\readers\yys_live_agent_v48.dll"
  Delete "$INSTDIR\readers\yys_live_agent_v50.dll"
  Delete "$INSTDIR\readers\yys_identity_agent_v6.dll"
  Delete "$INSTDIR\readers\yys_location_agent_v1.dll"
  Delete "$INSTDIR\readers\yys-live-launcher.exe"
  Delete "$INSTDIR\readers\zaiji_live_agent_v50.dll"
  Delete "$INSTDIR\readers\zaiji_identity_agent_v6.dll"
  ${If} $ZaijiLegacyInstDir != ""
  ${AndIf} $ZaijiLegacyInstDir != "$INSTDIR"
    !insertmacro ZaijiPurgeAppProgramFiles "" "$ZaijiLegacyInstDir"
  ${EndIf}
  DeleteRegKey SHCTX "Software\stick\${PRODUCTNAME}"
  DeleteRegKey /ifempty SHCTX "Software\stick"
  ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
  ${If} $0 != ""
    StrCpy $1 $0 6 -6
    StrCpy $2 $0 7 -7
    ${If} $1 == "崽记.exe"
    ${OrIf} $2 == '崽记.exe"'
    ${OrIf} $0 == '"$ZaijiLegacyInstDir\${MAINBINARYNAME}.exe"'
    ${OrIf} $0 == "$ZaijiLegacyInstDir\${MAINBINARYNAME}.exe"
      WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}" '"$INSTDIR\${MAINBINARYNAME}.exe"'
    ${EndIf}
  ${EndIf}
!macroend

; 卸载完成后清理程序残留；严格遵循卸载页“删除应用程序数据”勾选状态，仅勾选且非 /UPDATE 更新时才清空用户数据。
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro ZaijiPurgeAppProgramFiles "un." "$INSTDIR"
    ${If} $DeleteAppDataCheckboxState = 1
      !insertmacro ZaijiPurgeUserData "un."
    ${EndIf}
  ${EndIf}
!macroend
