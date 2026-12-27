; 升级安装时维护页默认选择“直接覆盖安装（请勿卸载）”，保留运行中多开联接与用户数据；同版本默认覆盖重装，降级默认先卸旧程序。
; ZaijiUnlinkOnly 为 1 时仅摘除名代理重解析点（联接/符号链接）外壳、保留普通文件与 OneDrive 云占位文件；为 0 时执行完整清空。
Var /GLOBAL ZaijiUnlinkOnly
; ZaijiLegacyInstDir 记录升级前末尾为 \崽记 的旧版安装目录（如 E:\崽记），用于升级后迁移快捷方式并安全清理旧程序文件。
Var /GLOBAL ZaijiLegacyInstDir
; ZaijiOldUninstallResidual 记录维护页“安装前卸载”执行后旧安装目录 $4 中是否仍残留主程序文件（1 = 残留未卸净，0 = 已清理）。
Var /GLOBAL ZaijiOldUninstallResidual
; ZaijiVerifiedUninstallDir 记录卸载开始前（主程序尚未被 Section Uninstall 删除时）已通过崽记归属校验的 $INSTDIR。
Var /GLOBAL ZaijiVerifiedUninstallDir
; ZaijiMacroReturnTmp 供带输出寄存器的内部校验宏暂存返回值，确保全部暂存寄存器 Pop 恢复后再写入任意目标寄存器。
Var /GLOBAL ZaijiMacroReturnTmp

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

; 剥离路径变量末尾所有 "\" 与 "/" 分隔符，统一目录比较与 Win32 属性读取口径。
!macro ZaijiStripTrailingSeparators PATH_VAR
  Push $R9
  ${Do}
    StrCpy $R9 ${PATH_VAR} "" -1
    ${If} $R9 != "\"
    ${AndIf} $R9 != "/"
      ${ExitDo}
    ${EndIf}
    StrCpy ${PATH_VAR} ${PATH_VAR} -1
  ${Loop}
  Pop $R9
!macroend

; 按 Win32 IO_REPARSE_TAG_* 精确分类重解析标签（与 Rust protocol_utils.rs 严格同构，全部掩码限制在 31 位正整数内规避符号溢出）：
; 1 = 名代理重解析点（IsReparseTagNameSurrogate: bit 29 = 0x20000000，含目录联接 0xA0000003 与符号链接 0xA000000C）；
; 2 = Windows Cloud Files / OneDrive 云同步节点（0x8000001A、0x80000021、(tag & 0xFFFF0FFF) == 0x9000001A）；
; 0 = 其他未知重解析标签（严格 fail-closed 跳过）。
!macro ZaijiClassifyReparseTag TAG_VAR OUT_KIND_VAR
  Push $R8
  Push $R9
  StrCpy $R8 ${TAG_VAR}
  StrCpy $ZaijiMacroReturnTmp 0
  IntOp $R9 $R8 & 0x20000000
  ${If} $R9 <> 0
    StrCpy $ZaijiMacroReturnTmp 1
  ${ElseIf} $R8 < 0
    IntOp $R9 $R8 & 0x7FFFFFFF
    ${If} $R9 = 0x0000001A
    ${OrIf} $R9 = 0x00000021
      StrCpy $ZaijiMacroReturnTmp 2
    ${Else}
      IntOp $R9 $R8 & 0x7FFF0FFF
      ${If} $R9 = 0x1000001A
        StrCpy $ZaijiMacroReturnTmp 2
      ${EndIf}
    ${EndIf}
  ${EndIf}
  Pop $R9
  Pop $R8
  StrCpy ${OUT_KIND_VAR} $ZaijiMacroReturnTmp
!macroend

; 生成纯 Win32 重解析点安全递归删除函数（UN 为 "" 生成安装段版本，为 "un." 生成卸载段版本）。
; 名代理联接/符号链接仅摘除联接外壳并立即返回；OneDrive 云文件在模式 1 严格保留不删，未知重解析标签安全跳过。
!macro DEFINE_ZAIJI_SAFE_RMDIR_TREE UN
Function ${UN}ZaijiSafeRmDirTree
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  Push $8

  ; 同时剥离尾部反斜杠 "\" 与正斜杠 "/"，避免尾分隔符绕过 GetFileAttributesW 与 FindFirstFileW 解析到联接目标。
  ${Do}
    StrCpy $1 $0 "" -1
    ${If} $1 != "\"
    ${AndIf} $1 != "/"
      ${ExitDo}
    ${EndIf}
    StrCpy $0 $0 -1
  ${Loop}

  ; 防御空路径与盘符根（如 C: / C:\ / D:/），绝不触碰长度 <= 3 的顶层路径。
  StrLen $1 $0
  ${If} $1 <= 3
    Goto done
  ${EndIf}

  ; 读取目标路径 Win32 属性，-1（INVALID_FILE_ATTRIBUTES）表示目标不存在。
  System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
  ${If} $1 = -1
    Goto done
  ${EndIf}

  ; 检查 FILE_ATTRIBUTE_REPARSE_POINT（0x400）：通过 FindFirstFileW 读取 WIN32_FIND_DATAW 偏移 36 字节处的 dwReserved0 标签。
  IntOp $2 $1 & 0x400
  ${If} $2 <> 0
    System::Alloc 608
    Pop $5
    ${If} $5 = 0
      Goto done
    ${EndIf}
    System::Call 'kernel32::FindFirstFileW(w r0, p r5) p .r6'
    ${If} $6 = -1
    ${OrIf} $6 = 0
      System::Free $5
      Goto done
    ${EndIf}
    IntOp $7 $5 + 36
    System::Call '*$7(i .r7)'
    System::Call 'kernel32::FindClose(p r6)'
    System::Free $5

    !insertmacro ZaijiClassifyReparseTag $7 $8
    ${If} $8 = 1
      IntOp $2 $1 & 0x10
      ${If} $2 <> 0
        System::Call 'kernel32::RemoveDirectoryW(w r0) i .r2'
        ${If} $2 = 0
          System::Call 'kernel32::SetFileAttributesW(w r0, i 0x80)'
          System::Call 'kernel32::RemoveDirectoryW(w r0) i .r2'
          ${If} $2 = 0
            DetailPrint "跳过占用中的目录联接：$0"
          ${EndIf}
        ${EndIf}
      ${Else}
        System::Call 'kernel32::DeleteFileW(w r0) i .r2'
        ${If} $2 = 0
          System::Call 'kernel32::SetFileAttributesW(w r0, i 0x80)'
          System::Call 'kernel32::DeleteFileW(w r0) i .r2'
          ${If} $2 = 0
            DetailPrint "跳过占用中的符号链接：$0"
          ${EndIf}
        ${EndIf}
      ${EndIf}
      Goto done
    ${ElseIf} $8 <> 2
      DetailPrint "跳过未知重解析点：$0"
      Goto done
    ${EndIf}
  ${EndIf}

  ; 检查 FILE_ATTRIBUTE_DIRECTORY（0x10）：普通文件与 OneDrive 云占位文件在仅摘联接模式（$ZaijiUnlinkOnly = 1）下严格保留。
  IntOp $2 $1 & 0x10
  ${If} $2 = 0
    ${If} $ZaijiUnlinkOnly <> 1
      ClearErrors
      Delete "$0"
      ${If} ${Errors}
        SetFileAttributes "$0" NORMAL
        ClearErrors
        Delete "$0"
        ${If} ${Errors}
          DetailPrint "跳过占用中的文件：$0"
        ${EndIf}
      ${EndIf}
    ${EndIf}
    Goto done
  ${EndIf}

  ; 普通目录或 OneDrive 云同步目录：递归遍历子项；仅在非仅摘联接模式下移除空目录本身。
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
    ClearErrors
    RMDir "$0"
    ${If} ${Errors}
      SetFileAttributes "$0" NORMAL
      ClearErrors
      RMDir "$0"
      ${If} ${Errors}
        DetailPrint "跳过非空或占用中的目录：$0"
      ${EndIf}
    ${EndIf}
  ${EndIf}

  done:
  Pop $8
  Pop $7
  Pop $6
  Pop $5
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

; 判定已剥离尾斜杠的路径是否为禁止直接安装或禁止程序目录清理的顶层根路径（盘符根、系统目录、用户主目录顶层）。
!macro ZaijiIsForbiddenRootDir CLEAN_PATH_VAR OUT_FORBIDDEN_VAR
  Push $R8
  Push $R9
  StrCpy $R9 ${CLEAN_PATH_VAR}
  StrCpy $ZaijiMacroReturnTmp 0
  StrLen $R8 $R9
  ${If} $R8 <= 3
    StrCpy $ZaijiMacroReturnTmp 1
  ${ElseIf} $R9 == "$WINDIR"
  ${OrIf} $R9 == "$SYSDIR"
  ${OrIf} $R9 == "$PROGRAMFILES"
  ${OrIf} $R9 == "$PROGRAMFILES32"
  ${OrIf} $R9 == "$PROGRAMFILES64"
  ${OrIf} $R9 == "$PROFILE"
  ${OrIf} $R9 == "$DESKTOP"
  ${OrIf} $R9 == "$DOCUMENTS"
  ${OrIf} $R9 == "$APPDATA"
  ${OrIf} $R9 == "$LOCALAPPDATA"
  ${OrIf} $R9 == "$TEMP"
    StrCpy $ZaijiMacroReturnTmp 1
  ${EndIf}
  Pop $R9
  Pop $R8
  StrCpy ${OUT_FORBIDDEN_VAR} $ZaijiMacroReturnTmp
!macroend

; 校验目标目录是否确属崽记安装目录（通过非根黑名单，且末级目录名为 Zaiji/崽记、或含崽记专属二进制/资源标记、或匹配已登记安装路径）。
!macro ZaijiIsSafeZaijiAppDir TARGET_PATH OUT_SAFE_VAR
  Push $R5
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  StrCpy $R8 "${TARGET_PATH}"
  StrCpy $R5 0
  !insertmacro ZaijiStripTrailingSeparators $R8
  !insertmacro ZaijiIsForbiddenRootDir $R8 $R9
  ${If} $R9 = 0
    StrLen $R6 $R8
    !ifdef INSTALLDIRNAME
      StrCpy $R7 "\${INSTALLDIRNAME}"
    !else
      StrCpy $R7 "\Zaiji"
    !endif
    StrLen $R9 $R7
    ${If} $R6 > $R9
      IntOp $R9 0 - $R9
      StrCpy $R9 $R8 "" $R9
      ${If} $R9 == $R7
        StrCpy $R5 1
      ${EndIf}
    ${EndIf}
    ${If} $R5 = 0
      !ifdef PRODUCTNAME
        StrCpy $R7 "\${PRODUCTNAME}"
      !else
        StrCpy $R7 "\崽记"
      !endif
      StrLen $R9 $R7
      ${If} $R6 > $R9
        IntOp $R9 0 - $R9
        StrCpy $R9 $R8 "" $R9
        ${If} $R9 == $R7
          StrCpy $R5 1
        ${EndIf}
      ${EndIf}
    ${EndIf}
    ${If} $R5 = 0
      !ifdef MAINBINARYNAME
        ${If} ${FileExists} "$R8\${MAINBINARYNAME}.exe"
          StrCpy $R5 1
        ${EndIf}
      !endif
    ${EndIf}
    ${If} $R5 = 0
      ${If} ${FileExists} "$R8\Zaiji.exe"
      ${OrIf} ${FileExists} "$R8\崽记.exe"
      ${OrIf} ${FileExists} "$R8\yys-helper.exe"
      ${OrIf} ${FileExists} "$R8\yys-helper-tauri.exe"
      ${OrIf} ${FileExists} "$R8\zaiji-desktop.exe"
      ${OrIf} ${FileExists} "$R8\readers\zaiji-live-launcher.exe"
      ${OrIf} ${FileExists} "$R8\readers\yys-live-launcher.exe"
      ${OrIf} ${FileExists} "$R8\pet-models\shiranui\shiranui.glb"
        StrCpy $R5 1
      ${EndIf}
    ${EndIf}
    ${If} $R5 = 0
    ${AndIf} $ZaijiVerifiedUninstallDir != ""
    ${AndIf} $R8 == $ZaijiVerifiedUninstallDir
      StrCpy $R5 1
    ${EndIf}
    !ifdef MANUPRODUCTKEY
      ${If} $R5 = 0
        ReadRegStr $R7 SHCTX "${MANUPRODUCTKEY}" ""
        !insertmacro ZaijiStripTrailingSeparators $R7
        ${If} $R7 != ""
        ${AndIf} $R8 == $R7
          StrCpy $R5 1
        ${EndIf}
      ${EndIf}
    !endif
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $R5
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
  StrCpy ${OUT_SAFE_VAR} $ZaijiMacroReturnTmp
!macroend

; 检测已剥离尾斜杠的目标目录是否属于受禁顶层根目录或已包含非崽记文件的混放目录（1 = 需收敛至 \${INSTALLDIRNAME} 子目录，0 = 安全可用）。
!macro ZaijiDetectUnsafeCoHabitationDir CLEAN_DIR_VAR OUT_NEEDS_SUBDIR_VAR
  Push $6
  Push $7
  Push $8
  Push $9
  Push $R8
  Push $R9
  StrCpy $8 ${CLEAN_DIR_VAR}
  StrCpy $9 0
  !insertmacro ZaijiIsForbiddenRootDir $8 $R9
  ${If} $R9 <> 0
    StrCpy $9 1
  ${Else}
    !insertmacro ZaijiIsSafeZaijiAppDir $8 $R8
    ${If} $R8 = 0
      System::Call 'kernel32::GetFileAttributesW(w r8) i .r6'
      ${If} $6 <> -1
        IntOp $7 $6 & 0x10
        ${If} $7 = 0
          StrCpy $9 1
        ${Else}
          ClearErrors
          FindFirst $6 $7 "$8\*"
          ${IfNot} ${Errors}
            ${DoWhile} $7 != ""
              ${If} $7 != "."
              ${AndIf} $7 != ".."
                StrCpy $9 1
                ${ExitDo}
              ${EndIf}
              ClearErrors
              FindNext $6 $7
              ${If} ${Errors}
                StrCpy $7 ""
              ${EndIf}
            ${Loop}
            FindClose $6
          ${EndIf}
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $9
  Pop $R9
  Pop $R8
  Pop $9
  Pop $8
  Pop $7
  Pop $6
  StrCpy ${OUT_NEEDS_SUBDIR_VAR} $ZaijiMacroReturnTmp
!macroend

; 静默（/S）、被动（/P）或命令行 /D= 直装兜底防混放守卫：
; 当界面目录页被跳过时，在释放任何文件与写入卸载注册表前自动将盘符根或非空非崽记目录收敛至 "$8\${INSTALLDIRNAME}" 并同步 $OUTDIR。
!macro ZaijiNormalizeSafeInstDirSilent
  Push $8
  Push $9
  StrCpy $8 "$INSTDIR"
  !insertmacro ZaijiStripTrailingSeparators $8
  !insertmacro ZaijiDetectUnsafeCoHabitationDir $8 $9
  ${If} $9 = 1
    StrCpy $INSTDIR "$8\${INSTALLDIRNAME}"
  ${Else}
    StrCpy $INSTDIR $8
  ${EndIf}
  SetOutPath "$INSTDIR"
  Pop $9
  Pop $8
!macroend

; 目录选择页离开回调：拦截裸盘符根（如 D:\）或不含崽记标识的非空共享目录（如 D:\Games），自动引导安装至独立 \Zaiji 子目录。
!macro DEFINE_ZAIJI_DIRECTORY_PAGE_LEAVE
Function ZaijiDirectoryPageLeave
  Push $8
  Push $9

  StrCpy $8 $INSTDIR
  !insertmacro ZaijiStripTrailingSeparators $8
  !insertmacro ZaijiDetectUnsafeCoHabitationDir $8 $9

  ${If} $9 = 1
    ${If} ${Silent}
    ${OrIf} $PassiveMode = 1
    ${OrIf} $UpdateMode = 1
      StrCpy $INSTDIR "$8\${INSTALLDIRNAME}"
    ${Else}
      MessageBox MB_ICONQUESTION|MB_OKCANCEL "所选目录为磁盘根路径或已包含其他文件。为保护您的现有文件不被混放影响，${PRODUCTNAME} 将安装至独立子目录：$\r$\n$8\${INSTALLDIRNAME}$\r$\n$\r$\n点击“确定”使用该子目录继续安装，或点击“取消”重新选择。" IDOK zaiji_dir_accept IDCANCEL zaiji_dir_cancel
      zaiji_dir_cancel:
      Pop $9
      Pop $8
      Abort
      zaiji_dir_accept:
      StrCpy $INSTDIR "$8\${INSTALLDIRNAME}"
    ${EndIf}
  ${Else}
    StrCpy $INSTDIR $8
  ${EndIf}

  Pop $9
  Pop $8
FunctionEnd
!macroend

; 在安装前卸载调用旧版 uninstall.exe 前，先仅摘除全部应用数据目录中的 NTFS 联接外壳（保留用户配置与 OneDrive 云占位文件），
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

; 读取当前或历史厂商键（Software\stick\崽记）记录的安装目录至 $4；兼容标识符从 com.stick.yys-tauri-smoke 迁移至 com.zaiji.desktop。
!macro ZaijiReadPrevInstallLocation
  ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""
  ${If} $4 == ""
    ReadRegStr $4 SHCTX "Software\stick\${PRODUCTNAME}" ""
  ${EndIf}
!macroend

; 将注册表读取到的旧安装目录 $4 规范化应用至 $INSTDIR：
; 若末尾为 \${PRODUCTNAME}（如 E:\崽记 或 %LOCALAPPDATA%\崽记），自动迁移为同级英文目录 \${INSTALLDIRNAME}（如 E:\Zaiji），
; 并将原旧目录保存到 $ZaijiLegacyInstDir，便于安装完成后迁移快捷方式并清理旧目录程序文件；其他自定义目录保持不变。
!macro ZaijiApplyRestoredInstallLocation
  StrCpy $ZaijiLegacyInstDir ""
  ${If} $4 != ""
    Push $5
    Push $6
    Push $7
    Push $8
    Push $9
    StrCpy $5 $4
    !insertmacro ZaijiStripTrailingSeparators $5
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

; 维护页走“安装前卸载”（reinst_uninstall）调用旧版 uninstall.exe 时，统一在 _?=$4 之前追加 /UPDATE /P。
!macro ZaijiAppendSafeOldUninstallArgs
  StrCpy $R1 "$R1 /UPDATE /P"
!macroend

; 维护页“安装前卸载”执行后，核验真实旧安装目录 $4（而非已迁移为新路径的 $INSTDIR）是否仍残留主程序文件；零寄存器污染。
!macro ZaijiCheckReinstallUninstallResidual
  Push $R8
  StrCpy $ZaijiOldUninstallResidual 0
  ${If} $WixMode = 1
    ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
      StrCpy $ZaijiOldUninstallResidual 1
    ${EndIf}
  ${ElseIf} $4 != ""
    StrCpy $R8 $4
    !insertmacro ZaijiStripTrailingSeparators $R8
    ${If} ${FileExists} "$R8\${MAINBINARYNAME}.exe"
    ${OrIf} ${FileExists} "$R8\崽记.exe"
      StrCpy $ZaijiOldUninstallResidual 1
    ${EndIf}
  ${EndIf}
  Pop $R8
!macroend

; 覆写上游 Tauri 简体中文升级维护页文案，消除“推荐先卸载当前版本”的反向误导，明确推荐保留数据直接覆盖安装。
!macro ZaijiOverrideZhCnStrings
  !ifdef LANG_SIMPCHINESE
    LangString olderOrUnknownVersionInstalled ${LANG_SIMPCHINESE} "系统中已存在版本为 $R4 的 ${PRODUCTNAME}。推荐直接覆盖安装（完整保留账号配置、用户数据与运行中的多开窗口）。选择操作后点击下一步继续。"
    LangString dontUninstall ${LANG_SIMPCHINESE} "直接覆盖安装（保留用户数据与运行中多开，推荐）"
    LangString uninstallBeforeInstalling ${LANG_SIMPCHINESE} "先卸载旧程序再安装（同样保留用户数据）"
  !endif
!macroend

; 仅在目标目录通过崽记归属与非根目录校验时，清理已知主程序文件与独占子目录（readers、pet-models）；
; 绝不触碰任何用户数据目录，且绝不删除非 Tauri 产物的通用 resources 目录以保护历史混放目录中的其他文件。
!macro ZaijiPurgeAppProgramFiles UN TARGET_DIR
  Push $R7
  Push $R9
  StrCpy $ZaijiUnlinkOnly 0
  StrCpy $R7 "${TARGET_DIR}"
  !insertmacro ZaijiStripTrailingSeparators $R7
  ${If} $R7 != ""
    !insertmacro ZaijiIsSafeZaijiAppDir $R7 $R9
    ${If} $R9 = 1
      Delete "$R7\${MAINBINARYNAME}.exe"
      Delete "$R7\崽记.exe"
      Delete "$R7\uninstall.exe"
      Delete "$R7\yys-helper.exe"
      Delete "$R7\yys-helper-tauri.exe"
      Delete "$R7\zaiji-desktop.exe"

      !insertmacro ZaijiSafeRmDirDir "${UN}" "$R7\readers"
      !insertmacro ZaijiSafeRmDirDir "${UN}" "$R7\pet-models"
      RMDir "$R7"
    ${EndIf}
  ${EndIf}
  Pop $R9
  Pop $R7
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

; 检查单个快捷方式是否仍指向旧中文安装目录（$ZaijiLegacyInstDir）或历史主程序名（崽记.exe / yys-helper.exe），
; 命中时重建为指向新版 "$INSTDIR\${MAINBINARYNAME}.exe"（同步更新起始目录与图标）并刷新 AppUserModelId，修复 /UPDATE 升级死快捷方式。
!macro ZaijiMigrateSingleLegacyShortcut LNK_PATH
  !ifmacrodef IsShortcutTarget
    ${If} ${FileExists} "${LNK_PATH}"
      StrCpy $R8 0
      ${If} $ZaijiLegacyInstDir != ""
        !insertmacro IsShortcutTarget "${LNK_PATH}" "$ZaijiLegacyInstDir\${MAINBINARYNAME}.exe"
        Pop $0
        ${If} $0 = 1
          StrCpy $R8 1
        ${EndIf}
        ${If} $R8 = 0
          !insertmacro IsShortcutTarget "${LNK_PATH}" "$ZaijiLegacyInstDir\崽记.exe"
          Pop $0
          ${If} $0 = 1
            StrCpy $R8 1
          ${EndIf}
        ${EndIf}
        ${If} $R8 = 0
          !insertmacro IsShortcutTarget "${LNK_PATH}" "$ZaijiLegacyInstDir\yys-helper.exe"
          Pop $0
          ${If} $0 = 1
            StrCpy $R8 1
          ${EndIf}
        ${EndIf}
      ${EndIf}
      ${If} $R8 = 0
        !insertmacro IsShortcutTarget "${LNK_PATH}" "$INSTDIR\崽记.exe"
        Pop $0
        ${If} $0 = 1
          StrCpy $R8 1
        ${EndIf}
      ${EndIf}
      ${If} $R8 = 0
        !insertmacro IsShortcutTarget "${LNK_PATH}" "$INSTDIR\yys-helper.exe"
        Pop $0
        ${If} $0 = 1
          StrCpy $R8 1
        ${EndIf}
      ${EndIf}
      ${If} $R8 = 1
        SetOutPath "$INSTDIR"
        CreateShortcut "${LNK_PATH}" "$INSTDIR\${MAINBINARYNAME}.exe"
        !ifmacrodef SetLnkAppUserModelId
          !insertmacro SetLnkAppUserModelId "${LNK_PATH}"
        !endif
      ${EndIf}
    ${EndIf}
  !endif
!macroend

; 迁移桌面与开始菜单中指向旧目录或旧文件名的历史快捷方式（覆盖 /UPDATE、被动与界面升级全路径）。
!macro ZaijiMigrateLegacyShortcuts
  !ifmacrodef IsShortcutTarget
    Push $0
    Push $1
    Push $2
    Push $3
    Push $4
    Push $5
    Push $R8
    !insertmacro ZaijiMigrateSingleLegacyShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
    !insertmacro ZaijiMigrateSingleLegacyShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    !insertmacro ZaijiMigrateSingleLegacyShortcut "$SMPROGRAMS\${PRODUCTNAME}\${PRODUCTNAME}.lnk"
    !ifdef STARTMENUFOLDER
      !if "${STARTMENUFOLDER}" != ""
        ${If} $AppStartMenuFolder != ""
          !insertmacro ZaijiMigrateSingleLegacyShortcut "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
        ${EndIf}
      !endif
    !endif
    Pop $R8
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  !endif
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; 包内主程序和读取组件均为必需文件；先对静默/被动及 /D= 路径执行防混放收敛，再检测当前及历史安装目录运行态。
  AllowSkipFiles off
  !insertmacro ZaijiNormalizeSafeInstDirSilent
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
  !insertmacro ZaijiStripTrailingSeparators $9
  ${If} $9 != ""
  ${AndIf} $9 != "$INSTDIR"
  ${AndIf} $9 != "$ZaijiLegacyInstDir"
    ${If} ${FileExists} "$9\崽记.exe"
      !insertmacro CheckIfAppIsRunning "$9\崽记.exe" "${PRODUCTNAME}"
    ${EndIf}
    ${If} ${FileExists} "$9\${MAINBINARYNAME}.exe"
      !insertmacro CheckIfAppIsRunning "$9\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
    ${EndIf}
  ${EndIf}
!macroend

; 安装完成后先将指向旧目录/旧主程序的快捷方式平滑迁移至新目录，再清理历史遗留主程序、读取组件与自启项。
; 当前读取组件在 LocalAppData 的 reader-runtime 中使用运行副本，安装目录里的旧文件名不再被任何代码引用；
; 旧版仍被游戏进程占用时 Delete 会失败，忽略即可，不阻断安装。
; 淘汰读取组件版本号时，把旧文件名加到这里；这里绝不能出现 reader_paths.rs 中的当前文件名。
!macro NSIS_HOOK_POSTINSTALL
  !insertmacro ZaijiMigrateLegacyShortcuts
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

; 卸载起始阶段（Section Uninstall 删除主程序前）预先核验 $INSTDIR 是否确属崽记目录并记录，供卸载收尾清理安全放行。
!macro NSIS_HOOK_PREUNINSTALL
  Push $R8
  Push $R9
  StrCpy $ZaijiVerifiedUninstallDir ""
  StrCpy $R8 "$INSTDIR"
  !insertmacro ZaijiStripTrailingSeparators $R8
  !insertmacro ZaijiIsSafeZaijiAppDir $R8 $R9
  ${If} $R9 = 1
    StrCpy $ZaijiVerifiedUninstallDir $R8
  ${EndIf}
  Pop $R9
  Pop $R8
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
