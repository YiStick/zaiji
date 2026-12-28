; 升级安装时维护页默认选择“直接覆盖安装（请勿卸载）”，保留运行中多开联接与用户数据；同版本默认覆盖重装，降级默认先卸旧程序。
; ZaijiUnlinkOnly 为 1 时仅摘除名代理重解析点（联接/符号链接）外壳、保留普通文件与 OneDrive 云占位文件；为 0 时执行完整清空。
Var /GLOBAL ZaijiUnlinkOnly
; ZaijiLegacyInstDir 记录升级前旧版安装目录（如 %LOCALAPPDATA%\Zaiji 或 E:\崽记），用于升级后迁移快捷方式并安全清理旧程序文件。
Var /GLOBAL ZaijiLegacyInstDir
; ZaijiPrevFromHkcu 标记 ZaijiReadPrevInstallLocation 读取到的旧安装路径是否源自非特权 HKCU（1 = 来自 HKCU，0 = 来自同特权 SHCTX/手动给定）。
Var /GLOBAL ZaijiPrevFromHkcu
; ZaijiOldUninstallResidual 记录维护页“安装前卸载”执行后旧安装目录 $4 中是否仍残留主程序文件（1 = 残留未卸净，0 = 已清理）。
Var /GLOBAL ZaijiOldUninstallResidual
; ZaijiVerifiedUninstallDir 记录卸载开始前（主程序尚未被 Section Uninstall 删除时）已通过崽记专属标记文件核实的 $INSTDIR。
Var /GLOBAL ZaijiVerifiedUninstallDir
; ZaijiMacroReturnTmp 与 ZaijiMacroPathTmp 供带输出寄存器的内部校验宏暂存返回值，确保全部保存寄存器 Pop 恢复后再写入任意调用方寄存器。
Var /GLOBAL ZaijiMacroReturnTmp
Var /GLOBAL ZaijiMacroPathTmp
; 进程内一次性缓存 CSIDL 真实系统与当前用户目录长路径（不受 SetShellVarContext all 切换影响且避免高频重复系统调用）。
Var /GLOBAL ZaijiCsidlReady
Var /GLOBAL ZaijiCsidlProfile
Var /GLOBAL ZaijiCsidlDesktop
Var /GLOBAL ZaijiCsidlDocs
Var /GLOBAL ZaijiCsidlRoaming
Var /GLOBAL ZaijiCsidlLocal
Var /GLOBAL ZaijiCsidlProgData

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

; 规范化本地盘符路径并严格拦截伪造绕过形态（OUT_INVALID_VAR: 0 = 合法，1 = 非法）：
; 1) 将全部 "/" 归一为 "\" 并剥离尾部斜杠；
; 2) 必须以 "[A-Za-z]:" 开头（长度 2 为裸盘符根，长度 > 2 时第 3 个字符原值须为 "\" 或 "/"），拒绝 UNC / 设备前缀；
; 3) 拒绝任何 "." / ".." 相对跳转段、连续空段（如 "C:\\Foo"）、段尾句点或空格别名（如 "C:\Windows.\Sub"）及通配符/ADS 冒号。
!macro ZaijiNormalizeWinPath PATH_VAR OUT_INVALID_VAR
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  StrCpy $1 ${PATH_VAR}
  !insertmacro ZaijiStripTrailingSeparators $1
  StrCpy $5 $1
  StrCpy $7 0
  StrLen $2 $1
  ${If} $2 < 2
    StrCpy $7 1
  ${Else}
    System::Call 'shlwapi::PathGetDriveNumberW(w r1) i .r4'
    StrCpy $3 $1 1 1
    ${If} $4 < 0
    ${OrIf} $3 != ":"
      StrCpy $7 1
    ${ElseIf} $2 > 2
      StrCpy $3 $1 1 2
      ${If} $3 != "\"
      ${AndIf} $3 != "/"
        StrCpy $7 1
      ${Else}
        StrCpy $5 $1 2
        StrCpy $6 ""
        StrCpy $4 3
        ${DoWhile} $4 <= $2
          StrCpy $3 "\"
          ${If} $4 < $2
            StrCpy $3 $1 1 $4
          ${EndIf}
          ${If} $3 == "\"
          ${OrIf} $3 == "/"
            ${If} $6 == ""
            ${OrIf} $6 == "."
            ${OrIf} $6 == ".."
              StrCpy $7 1
              ${ExitDo}
            ${EndIf}
            StrCpy $3 $6 "" -1
            ${If} $3 == "."
            ${OrIf} $3 == " "
              StrCpy $7 1
              ${ExitDo}
            ${EndIf}
            StrCpy $5 "$5\$6"
            StrCpy $6 ""
          ${ElseIf} $3 == ":"
          ${OrIf} $3 == "*"
          ${OrIf} $3 == "?"
          ${OrIf} $3 == '"'
          ${OrIf} $3 == "<"
          ${OrIf} $3 == ">"
          ${OrIf} $3 == "|"
            StrCpy $7 1
            ${ExitDo}
          ${Else}
            StrCpy $6 "$6$3"
          ${EndIf}
          IntOp $4 $4 + 1
        ${Loop}
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroPathTmp $5
  StrCpy $ZaijiMacroReturnTmp $7
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  StrCpy ${PATH_VAR} $ZaijiMacroPathTmp
  StrCpy ${OUT_INVALID_VAR} $ZaijiMacroReturnTmp
!macroend

; 对已规范化的本地路径自顶向下定位最长已存在前缀并调用 GetLongPathNameW 展开 8.3 短文件名（如 C:\PROGRA~3\Sub -> C:\ProgramData\Sub）。
!macro ZaijiExpandExistingLongPath CLEAN_PATH_VAR OUT_LONG_VAR
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  StrCpy $1 ${CLEAN_PATH_VAR}
  StrCpy $7 $1
  StrLen $6 $1
  ${If} $6 > 3
    StrCpy $5 0
    StrCpy $4 3
    ${DoWhile} $4 <= $6
      StrCpy $3 ""
      ${If} $4 < $6
        StrCpy $3 $1 1 $4
      ${EndIf}
      ${If} $4 = $6
      ${OrIf} $3 == "\"
        StrCpy $2 $1 $4
        System::Call 'kernel32::GetFileAttributesW(w r2) i .r3'
        ${If} $3 = -1
          ${ExitDo}
        ${EndIf}
        StrCpy $5 $4
      ${EndIf}
      IntOp $4 $4 + 1
    ${Loop}
    ${If} $5 > 3
      StrCpy $2 $1 $5
      StrCpy $3 $1 "" $5
      System::Call 'kernel32::GetLongPathNameW(w r2, w .r4, i 1024) i .r6'
      ${If} $6 > 0
      ${AndIf} $6 < 1024
        !insertmacro ZaijiStripTrailingSeparators $4
        StrCpy $7 "$4$3"
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroPathTmp $7
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  StrCpy ${OUT_LONG_VAR} $ZaijiMacroPathTmp
!macroend

; 通过 shell32::SHGetFolderPathW 读取真实系统/当前用户特殊目录至缓存（不受 SetShellVarContext all 影响，系统返回规范反斜杠路径）。
!macro ZaijiEnsureCsidlCache
  ${If} $ZaijiCsidlReady != "1"
    Push $1
    System::Call 'shell32::SHGetFolderPathW(p 0, i 40, p 0, i 0, w .r1) i'
    StrCpy $ZaijiCsidlProfile $1
    System::Call 'shell32::SHGetFolderPathW(p 0, i 16, p 0, i 0, w .r1) i'
    StrCpy $ZaijiCsidlDesktop $1
    System::Call 'shell32::SHGetFolderPathW(p 0, i 5, p 0, i 0, w .r1) i'
    StrCpy $ZaijiCsidlDocs $1
    System::Call 'shell32::SHGetFolderPathW(p 0, i 26, p 0, i 0, w .r1) i'
    StrCpy $ZaijiCsidlRoaming $1
    System::Call 'shell32::SHGetFolderPathW(p 0, i 28, p 0, i 0, w .r1) i'
    StrCpy $ZaijiCsidlLocal $1
    System::Call 'shell32::SHGetFolderPathW(p 0, i 35, p 0, i 0, w .r1) i'
    StrCpy $ZaijiCsidlProgData $1
    Pop $1
    StrCpy $ZaijiCsidlReady "1"
  ${EndIf}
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

  ${Do}
    StrCpy $1 $0 "" -1
    ${If} $1 != "\"
    ${AndIf} $1 != "/"
      ${ExitDo}
    ${EndIf}
    StrCpy $0 $0 -1
  ${Loop}

  StrLen $1 $0
  ${If} $1 <= 3
    Goto done
  ${EndIf}

  System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
  ${If} $1 = -1
    Goto done
  ${EndIf}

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
          DetailPrint "跳过占用中的目录联接：$0"
        ${EndIf}
      ${Else}
        System::Call 'kernel32::DeleteFileW(w r0) i .r2'
        ${If} $2 = 0
          DetailPrint "跳过占用中的符号链接：$0"
        ${EndIf}
      ${EndIf}
      Goto done
    ${ElseIf} $8 <> 2
      DetailPrint "跳过未知重解析点：$0"
      Goto done
    ${EndIf}
  ${EndIf}

  IntOp $2 $1 & 0x10
  ${If} $2 = 0
    ${If} $ZaijiUnlinkOnly <> 1
      ClearErrors
      Delete "$0"
      ${If} ${Errors}
        IntOp $7 $1 & 0x400
        ${If} $7 = 0
          SetFileAttributes "$0" NORMAL
          ClearErrors
          Delete "$0"
        ${EndIf}
        ${If} ${Errors}
          DetailPrint "跳过占用中的文件：$0"
        ${EndIf}
      ${EndIf}
    ${EndIf}
    Goto done
  ${EndIf}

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
      IntOp $7 $1 & 0x400
      ${If} $7 = 0
        SetFileAttributes "$0" NORMAL
        ClearErrors
        RMDir "$0"
      ${EndIf}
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

; 判定路径是否为禁止直接安装或禁止程序目录清理的顶层根路径（局部寄存器 $R6 承载结果，杜绝跨子宏污染 $ZaijiMacroReturnTmp）。
!macro ZaijiIsForbiddenRootDir CLEAN_PATH_VAR OUT_FORBIDDEN_VAR
  Push $R5
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  StrCpy $R9 ${CLEAN_PATH_VAR}
  !insertmacro ZaijiNormalizeWinPath $R9 $R5
  StrCpy $R6 0
  ${If} $R5 <> 0
    StrCpy $R6 1
  ${Else}
    !insertmacro ZaijiExpandExistingLongPath $R9 $R9
    StrLen $R8 $R9
    ${If} $R8 <= 3
      StrCpy $R6 1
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
      StrCpy $R6 1
    ${Else}
      StrCpy $R7 "$TEMP"
      !insertmacro ZaijiNormalizeWinPath $R7 $R5
      ${If} $R5 = 0
        !insertmacro ZaijiExpandExistingLongPath $R7 $R7
        ${If} $R9 == $R7
          StrCpy $R6 1
        ${EndIf}
      ${EndIf}
      ; 通过进程级 CSIDL 缓存精确覆盖 SetShellVarContext all 下被切到公共目录的当前用户顶层目录与 ProgramData。
      ${If} $R6 = 0
        !insertmacro ZaijiEnsureCsidlCache
        ${If} $ZaijiCsidlProfile != ""
        ${AndIf} $R9 == $ZaijiCsidlProfile
          StrCpy $R6 1
        ${ElseIf} $ZaijiCsidlDesktop != ""
        ${AndIf} $R9 == $ZaijiCsidlDesktop
          StrCpy $R6 1
        ${ElseIf} $ZaijiCsidlDocs != ""
        ${AndIf} $R9 == $ZaijiCsidlDocs
          StrCpy $R6 1
        ${ElseIf} $ZaijiCsidlRoaming != ""
        ${AndIf} $R9 == $ZaijiCsidlRoaming
          StrCpy $R6 1
        ${ElseIf} $ZaijiCsidlLocal != ""
        ${AndIf} $R9 == $ZaijiCsidlLocal
          StrCpy $R6 1
        ${ElseIf} $ZaijiCsidlProgData != ""
        ${AndIf} $R9 == $ZaijiCsidlProgData
          StrCpy $R6 1
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $R6
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
  StrCpy ${OUT_FORBIDDEN_VAR} $ZaijiMacroReturnTmp
!macroend

; 自顶向下逐段检查路径及其全祖先链（0 = 安全；1 = 非法语法/0-ACE 拒绝列表读取/包含目录联接或符号链接；2 = 命中已存在的同名普通文件）。
!macro ZaijiInspectPathChain CLEAN_PATH_VAR OUT_ISSUE_VAR
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  Push $8
  Push $9
  Push $R8
  StrCpy $R8 ${CLEAN_PATH_VAR}
  !insertmacro ZaijiNormalizeWinPath $R8 $9
  ${If} $9 = 0
    StrLen $6 $R8
    StrCpy $2 $R8 2
    StrCpy $2 "$2\"
    System::Call 'kernel32::GetFileAttributesW(w r2) i .r1 ?e'
    Pop $3
    ${If} $1 = -1
      ${If} $3 <> 3
      ${AndIf} $3 <> 15
      ${AndIf} $3 <> 2
        StrCpy $9 1
      ${EndIf}
    ${ElseIf} $6 > 3
      StrCpy $4 3
      ${DoWhile} $4 <= $6
        StrCpy $3 ""
        ${If} $4 < $6
          StrCpy $3 $R8 1 $4
        ${EndIf}
        ${If} $4 = $6
        ${OrIf} $3 == "\"
          StrCpy $2 $R8 $4
          System::Call 'kernel32::GetFileAttributesW(w r2) i .r1 ?e'
          Pop $3
          ${If} $1 = -1
            ${If} $3 <> 2
              StrCpy $9 1
            ${EndIf}
            ${ExitDo}
          ${EndIf}
          IntOp $3 $1 & 0x400
          ${If} $3 <> 0
            System::Alloc 608
            Pop $5
            ${If} $5 = 0
              StrCpy $9 1
              ${ExitDo}
            ${EndIf}
            System::Call 'kernel32::FindFirstFileW(w r2, p r5) p .r7'
            ${If} $7 = -1
            ${OrIf} $7 = 0
              System::Free $5
              StrCpy $9 1
              ${ExitDo}
            ${EndIf}
            IntOp $8 $5 + 36
            System::Call '*$8(i .r8)'
            System::Call 'kernel32::FindClose(p r7)'
            System::Free $5
            !insertmacro ZaijiClassifyReparseTag $8 $7
            ${If} $7 <> 2
              StrCpy $9 1
              ${ExitDo}
            ${EndIf}
          ${EndIf}
          IntOp $3 $1 & 0x10
          ${If} $3 = 0
            StrCpy $9 2
            ${ExitDo}
          ${EndIf}
          ; 验证当前实体目录具备列表读取权限（FILE_LIST_DIRECTORY=1），物理阻断借 SeChangeNotifyPrivilege 穿过 0-ACE 空 DACL 目录的盲遍历联接攻击。
          System::Call 'kernel32::CreateFileW(w r2, i 1, i 7, p 0, i 3, i 0x02200000, p 0) p .r7'
          ${If} $7 = -1
            StrCpy $9 1
            ${ExitDo}
          ${EndIf}
          System::Call 'kernel32::CloseHandle(p r7)'
        ${EndIf}
        IntOp $4 $4 + 1
      ${Loop}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $9
  Pop $R8
  Pop $9
  Pop $8
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  StrCpy ${OUT_ISSUE_VAR} $ZaijiMacroReturnTmp
!macroend

; 判断已规范化并展开长路径的候选目录是否等于基准目录或位于其子目录下（局部寄存器 $R5 承载结果，轻量级零嵌套展开）。
!macro ZaijiIsSubpathOrEqual CLEAN_CANDIDATE_VAR BASE_TEXT OUT_MATCH_VAR
  Push $R5
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  StrCpy $R8 ${CLEAN_CANDIDATE_VAR}
  StrCpy $R7 "${BASE_TEXT}"
  !insertmacro ZaijiStripTrailingSeparators $R7
  StrCpy $R5 0
  ${If} $R7 != ""
    ${If} $R8 == $R7
      StrCpy $R5 1
    ${Else}
      StrLen $R6 $R7
      StrLen $R9 $R8
      ${If} $R9 > $R6
        StrCpy $R9 $R8 $R6
        ${If} $R9 == $R7
          StrCpy $R9 $R8 1 $R6
          ${If} $R9 == "\"
            StrCpy $R5 1
          ${EndIf}
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $R5
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
  StrCpy ${OUT_MATCH_VAR} $ZaijiMacroReturnTmp
!macroend

; 判定目标安装路径是否属于硬性禁装位置（覆盖 SetShellVarContext all 与 CSIDL 当前用户 AppData\Roaming 树、Windows/System32/ProgramData、TEMP 顶层、0-ACE、联接及同名普通文件）。
!macro ZaijiIsHardBlockedInstDir CLEAN_PATH_VAR OUT_BLOCKED_VAR
  Push $R5
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  StrCpy $R8 ${CLEAN_PATH_VAR}
  !insertmacro ZaijiNormalizeWinPath $R8 $R9
  ${If} $R9 = 0
    !insertmacro ZaijiExpandExistingLongPath $R8 $R6
    !insertmacro ZaijiIsSubpathOrEqual $R6 "$WINDIR" $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiIsSubpathOrEqual $R6 "$SYSDIR" $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiIsSubpathOrEqual $R6 "$APPDATA" $R9
  ${EndIf}
  ; CSIDL_APPDATA 与环境变量双重覆盖当前用户 AppData\Roaming（含 Windows Startup 启动目录），不受 SetShellVarContext all 影响。
  ${If} $R9 = 0
    !insertmacro ZaijiEnsureCsidlCache
    ${If} $ZaijiCsidlRoaming != ""
      !insertmacro ZaijiIsSubpathOrEqual $R6 "$ZaijiCsidlRoaming" $R9
    ${EndIf}
  ${EndIf}
  ${If} $R9 = 0
    ReadEnvStr $R7 "APPDATA"
    ${If} $R7 != ""
      !insertmacro ZaijiIsSubpathOrEqual $R6 "$R7" $R9
    ${EndIf}
  ${EndIf}
  ; CSIDL_COMMON_APPDATA 与环境变量双重覆盖 C:\ProgramData 全子树。
  ${If} $R9 = 0
  ${AndIf} $ZaijiCsidlProgData != ""
    !insertmacro ZaijiIsSubpathOrEqual $R6 "$ZaijiCsidlProgData" $R9
  ${EndIf}
  ${If} $R9 = 0
    ReadEnvStr $R7 "ProgramData"
    ${If} $R7 != ""
      !insertmacro ZaijiIsSubpathOrEqual $R6 "$R7" $R9
    ${EndIf}
  ${EndIf}
  ${If} $R9 = 0
    StrCpy $R7 "$TEMP"
    !insertmacro ZaijiNormalizeWinPath $R7 $R5
    ${If} $R5 = 0
      !insertmacro ZaijiExpandExistingLongPath $R7 $R7
      ${If} $R6 == $R7
        StrCpy $R9 1
      ${EndIf}
    ${EndIf}
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiInspectPathChain $R8 $R7
    ${If} $R7 <> 0
      StrCpy $R9 1
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $R9
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
  StrCpy ${OUT_BLOCKED_VAR} $ZaijiMacroReturnTmp
!macroend

; 检查路径是否为真实存在的非目录、非重解析普通文件（防同名子目录或符号链接伪造崽记标记文件）。
!macro ZaijiIsPlainRegularFile FILE_PATH OUT_IS_FILE_VAR
  Push $1
  Push $2
  StrCpy $ZaijiMacroReturnTmp 0
  System::Call 'kernel32::GetFileAttributesW(w "${FILE_PATH}") i .r1'
  ${If} $1 <> -1
    IntOp $2 $1 & 0x410
    ${If} $2 = 0
      StrCpy $ZaijiMacroReturnTmp 1
    ${EndIf}
  ${EndIf}
  Pop $2
  Pop $1
  StrCpy ${OUT_IS_FILE_VAR} $ZaijiMacroReturnTmp
!macroend

; 检查已确认存在的目录是否为空目录（不含任何除 . 与 .. 以外的子项）。
!macro ZaijiIsDirectoryEmpty DIR_VAR OUT_EMPTY_VAR
  Push $R7
  Push $R8
  Push $R9
  StrCpy $R9 ${DIR_VAR}
  StrCpy $ZaijiMacroReturnTmp 1
  ClearErrors
  FindFirst $R7 $R8 "$R9\*"
  ${IfNot} ${Errors}
    ${DoWhile} $R8 != ""
      ${If} $R8 != "."
      ${AndIf} $R8 != ".."
        StrCpy $ZaijiMacroReturnTmp 0
        ${ExitDo}
      ${EndIf}
      ClearErrors
      FindNext $R7 $R8
      ${If} ${Errors}
        StrCpy $R8 ""
      ${EndIf}
    ${Loop}
    FindClose $R7
  ${EndIf}
  Pop $R9
  Pop $R8
  Pop $R7
  StrCpy ${OUT_EMPTY_VAR} $ZaijiMacroReturnTmp
!macroend

; 在已确认为实体目录的路径内扁平检测是否包含至少一项崽记专属非重解析普通文件（零重复路径链展开）。
!macro ZaijiProbeMarkerFilesFlat DIR_VAR OUT_FOUND_VAR
  StrCpy ${OUT_FOUND_VAR} 0
  !ifdef MAINBINARYNAME
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\${MAINBINARYNAME}.exe" ${OUT_FOUND_VAR}
  !endif
  ${If} ${OUT_FOUND_VAR} = 0
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\Zaiji.exe" ${OUT_FOUND_VAR}
  ${EndIf}
  ${If} ${OUT_FOUND_VAR} = 0
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\崽记.exe" ${OUT_FOUND_VAR}
  ${EndIf}
  ${If} ${OUT_FOUND_VAR} = 0
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\yys-helper.exe" ${OUT_FOUND_VAR}
  ${EndIf}
  ${If} ${OUT_FOUND_VAR} = 0
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\yys-helper-tauri.exe" ${OUT_FOUND_VAR}
  ${EndIf}
  ${If} ${OUT_FOUND_VAR} = 0
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\zaiji-desktop.exe" ${OUT_FOUND_VAR}
  ${EndIf}
  ${If} ${OUT_FOUND_VAR} = 0
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\readers\zaiji-live-launcher.exe" ${OUT_FOUND_VAR}
  ${EndIf}
  ${If} ${OUT_FOUND_VAR} = 0
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\readers\yys-live-launcher.exe" ${OUT_FOUND_VAR}
  ${EndIf}
  ${If} ${OUT_FOUND_VAR} = 0
    !insertmacro ZaijiIsPlainRegularFile "${DIR_VAR}\pet-models\shiranui\shiranui.glb" ${OUT_FOUND_VAR}
  ${EndIf}
!macroend

; 严格核验目标目录是否同时满足“全链安全实体目录 + 真实存在至少一项崽记专属普通文件标记”（不含空目录放行，专供 HKCU 存量核验）。
!macro ZaijiHasPlainZaijiMarkerFile TARGET_PATH OUT_HAS_MARKER_VAR
  Push $R4
  Push $R5
  Push $R6
  Push $R8
  Push $R9
  StrCpy $R8 "${TARGET_PATH}"
  StrCpy $R5 0
  !insertmacro ZaijiNormalizeWinPath $R8 $R9
  ${If} $R9 = 0
    !insertmacro ZaijiIsForbiddenRootDir $R8 $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiIsHardBlockedInstDir $R8 $R9
  ${EndIf}
  ${If} $R9 = 0
    Push $0
    Push $1
    StrCpy $0 $R8
    System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
    StrCpy $R4 $1
    Pop $1
    Pop $0
    ${If} $R4 <> -1
      IntOp $R6 $R4 & 0x10
      ${If} $R6 <> 0
        !insertmacro ZaijiProbeMarkerFilesFlat $R8 $R5
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $R5
  Pop $R9
  Pop $R8
  Pop $R6
  Pop $R5
  Pop $R4
  StrCpy ${OUT_HAS_MARKER_VAR} $ZaijiMacroReturnTmp
!macroend

; 校验目标目录是否确属安全的崽记安装目录（绝不信任任何注册表字符串无标记放行非空目录）：
; 在满足全链安全实体目录的前提下，仅当命中 ZaijiProbeMarkerFilesFlat、匹配已核实 $ZaijiVerifiedUninstallDir，或末级名为 \Zaiji/\崽记 且当前为空目录时放行。
!macro ZaijiIsSafeZaijiAppDir TARGET_PATH OUT_SAFE_VAR
  Push $R4
  Push $R5
  Push $R6
  Push $R7
  Push $R8
  Push $R9
  StrCpy $R8 "${TARGET_PATH}"
  StrCpy $R5 0
  !insertmacro ZaijiNormalizeWinPath $R8 $R9
  ${If} $R9 = 0
    !insertmacro ZaijiIsForbiddenRootDir $R8 $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiIsHardBlockedInstDir $R8 $R9
  ${EndIf}
  ${If} $R9 = 0
    Push $0
    Push $1
    StrCpy $0 $R8
    System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
    StrCpy $R4 $1
    Pop $1
    Pop $0
    ${If} $R4 <> -1
      IntOp $R6 $R4 & 0x10
      ${If} $R6 <> 0
        !insertmacro ZaijiProbeMarkerFilesFlat $R8 $R5
        ${If} $R5 = 0
        ${AndIf} $ZaijiVerifiedUninstallDir != ""
        ${AndIf} $R8 == $ZaijiVerifiedUninstallDir
          StrCpy $R5 1
        ${EndIf}
        ${If} $R5 = 0
          !insertmacro ZaijiIsDirectoryEmpty $R8 $R4
          ${If} $R4 = 1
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
          ${EndIf}
        ${EndIf}
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $R5
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R6
  Pop $R5
  Pop $R4
  StrCpy ${OUT_SAFE_VAR} $ZaijiMacroReturnTmp
!macroend

; 检测已规范化目标目录是否属于受禁顶层根目录或已包含非崽记文件的混放目录（1 = 需收敛至 \${INSTALLDIRNAME} 子目录，0 = 安全可用）。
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

; 静默（/S）、被动（/P）或命令行 /D= 直装兜底安全守卫：
; 先规范化路径并直接拦截系统目录、相对跳转、0-ACE、联接及同名普通文件，再将盘符根或非空非崽记目录收敛至独立 \Zaiji 子目录并二次核验。
!macro ZaijiNormalizeSafeInstDirSilent
  Push $8
  Push $9
  StrCpy $8 "$INSTDIR"
  !insertmacro ZaijiNormalizeWinPath $8 $9
  ${If} $9 = 0
    !insertmacro ZaijiIsHardBlockedInstDir $8 $9
  ${EndIf}
  ${If} $9 <> 0
    Pop $9
    Pop $8
    Abort "安全限制：目标安装目录位于系统受保护路径、包含重解析联接或已存在同名普通文件。"
  ${EndIf}
  !insertmacro ZaijiDetectUnsafeCoHabitationDir $8 $9
  ${If} $9 = 1
    StrCpy $8 "$8\${INSTALLDIRNAME}"
    !insertmacro ZaijiIsHardBlockedInstDir $8 $9
    ${If} $9 <> 0
      Pop $9
      Pop $8
      Abort "安全限制：收敛后的目标安装子目录包含重解析联接或已存在同名普通文件。"
    ${EndIf}
  ${EndIf}
  StrCpy $INSTDIR $8
  SetOutPath "$INSTDIR"
  Pop $9
  Pop $8
!macroend

; 目录选择页离开回调：直接拦截系统受保护目录、联接与同名普通文件；对裸盘符根（如 D:\）或非空共享目录（如 D:\Games）引导收敛至独立 \Zaiji 子目录。
!macro DEFINE_ZAIJI_DIRECTORY_PAGE_LEAVE
Function ZaijiDirectoryPageLeave
  Push $8
  Push $9

  StrCpy $8 $INSTDIR
  !insertmacro ZaijiNormalizeWinPath $8 $9
  ${If} $9 = 0
    !insertmacro ZaijiIsHardBlockedInstDir $8 $9
  ${EndIf}
  ${If} $9 <> 0
    ${IfNot} ${Silent}
    ${AndIf} $PassiveMode <> 1
    ${AndIf} $UpdateMode <> 1
      MessageBox MB_ICONSTOP|MB_OK "安全限制：所选路径位于系统受保护目录、包含目录联接/符号链接或已存在同名文件，无法安装到此位置，请重新选择其他目录。"
    ${EndIf}
    Pop $9
    Pop $8
    Abort
  ${EndIf}

  !insertmacro ZaijiDetectUnsafeCoHabitationDir $8 $9
  ${If} $9 = 1
    StrCpy $8 "$8\${INSTALLDIRNAME}"
    !insertmacro ZaijiIsHardBlockedInstDir $8 $9
    ${If} $9 <> 0
      ${IfNot} ${Silent}
      ${AndIf} $PassiveMode <> 1
      ${AndIf} $UpdateMode <> 1
        MessageBox MB_ICONSTOP|MB_OK "安全限制：目标子目录 $8 包含目录联接/符号链接或已存在同名文件，请重新选择其他目录。"
      ${EndIf}
      Pop $9
      Pop $8
      Abort
    ${EndIf}
    ${If} ${Silent}
    ${OrIf} $PassiveMode = 1
    ${OrIf} $UpdateMode = 1
      StrCpy $INSTDIR $8
    ${Else}
      MessageBox MB_ICONQUESTION|MB_OKCANCEL "所选目录为磁盘根路径或已包含其他文件。为保护您的现有文件不被混放影响，${PRODUCTNAME} 将安装至独立子目录：$\r$\n$8$\r$\n$\r$\n点击“确定”使用该子目录继续安装，或点击“取消”重新选择。" IDOK zaiji_dir_accept IDCANCEL zaiji_dir_cancel
      zaiji_dir_cancel:
      Pop $9
      Pop $8
      Abort
      zaiji_dir_accept:
      StrCpy $INSTDIR $8
    ${EndIf}
  ${Else}
    StrCpy $INSTDIR $8
  ${EndIf}

  Pop $9
  Pop $8
FunctionEnd
!macroend

; 在安装前卸载调用旧版 uninstall.exe 前，先仅摘除全部应用数据目录中的 NTFS 联接外壳（保留用户配置与 OneDrive 云占位文件）。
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
    !ifmacrodef SetContext
      !insertmacro SetContext
    !endif
    StrCpy $ZaijiUnlinkOnly 0
  ${EndIf}
!macroend

; 读取历史安装路径至 $4 并记录来源特权级（$ZaijiPrevFromHkcu: 0 = 同特权 SHCTX，1 = 已通过真实普通文件标记核验的存量 HKCU；伪造无标记 HKCU 直接丢弃）。
!macro ZaijiReadPrevInstallLocation
  StrCpy $ZaijiPrevFromHkcu 0
  ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""
  ${If} $4 == ""
    ReadRegStr $4 SHCTX "Software\stick\${PRODUCTNAME}" ""
  ${EndIf}
  ${If} $4 == ""
    Push $R8
    Push $R9
    ReadRegStr $R8 HKCU "${MANUPRODUCTKEY}" ""
    ${If} $R8 == ""
      ReadRegStr $R8 HKCU "Software\com.zaiji.desktop\${PRODUCTNAME}" ""
    ${EndIf}
    ${If} $R8 == ""
      ReadRegStr $R8 HKCU "Software\stick\${PRODUCTNAME}" ""
    ${EndIf}
    ${If} $R8 != ""
      !insertmacro ZaijiHasPlainZaijiMarkerFile "$R8" $R9
      ${If} $R9 = 1
        StrCpy $4 $R8
        StrCpy $ZaijiPrevFromHkcu 1
      ${EndIf}
    ${EndIf}
    Pop $R9
    Pop $R8
  ${EndIf}
!macroend

; 探测既有安装记录：优先同特权级 SHCTX（HKLM）；仅当存量 HKCU 记录对应目录真实存在崽记专属普通文件标记（非空目录伪装）时才纳入回查。
!macro ZaijiDetectExistingUninstallEntry
  ReadRegStr $R0 SHCTX "${UNINSTKEY}" ""
  ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"
  ${If} "$R0$R1" == ""
    Push $4
    !insertmacro ZaijiReadPrevInstallLocation
    ${If} $4 != ""
      ReadRegStr $R0 HKCU "${UNINSTKEY}" ""
      ReadRegStr $R1 HKCU "${UNINSTKEY}" "UninstallString"
    ${EndIf}
    Pop $4
  ${EndIf}
!macroend

; 读取既有已装版本号：优先同特权级 SHCTX（HKLM）；仅当存量 HKCU 目录经 ZaijiHasPlainZaijiMarkerFile 核验通过时才采信 HKCU 版本号。
!macro ZaijiReadExistingDisplayVersion
  ReadRegStr $R0 SHCTX "${UNINSTKEY}" "DisplayVersion"
  ${If} $R0 == ""
    Push $4
    !insertmacro ZaijiReadPrevInstallLocation
    ${If} $4 != ""
      ReadRegStr $R0 HKCU "${UNINSTKEY}" "DisplayVersion"
    ${EndIf}
    Pop $4
  ${EndIf}
!macroend

; 将历史安装目录 $4 规范化应用至 $INSTDIR（方案 1B 特权隔离与迁移契约）：
; 1) 规范化并展开 8.3 短名，拦截禁装路径（绝不污染 $ZaijiLegacyInstDir 或 $INSTDIR）；
; 2) 凡源自非特权 HKCU（$ZaijiPrevFromHkcu = 1 且 perMachine 模式）或位于任何用户配置树（?:\Users\*、CSIDL Profile/LocalAppData），一律记录 $ZaijiLegacyInstDir 并强制迁移至受保护 "$PROGRAMFILES64\${INSTALLDIRNAME}"，彻底阻断借 HKCU 重定向管理员安装目录提权；
; 3) 仅同特权级 SHCTX（HKLM）登记的非用户目录自定义路径允许保留（末尾为 \崽记 时自动迁移为同级 \Zaiji）。
!macro ZaijiApplyRestoredInstallLocation
  StrCpy $ZaijiLegacyInstDir ""
  ${If} $4 != ""
    Push $3
    Push $5
    Push $6
    Push $7
    Push $8
    Push $9
    StrCpy $5 $4
    !insertmacro ZaijiNormalizeWinPath $5 $9
    ${If} $9 = 0
      !insertmacro ZaijiExpandExistingLongPath $5 $5
      !insertmacro ZaijiIsHardBlockedInstDir $5 $9
    ${EndIf}
    ${If} $9 = 0
      StrCpy $3 0
      !ifdef INSTALLMODE
        !if "${INSTALLMODE}" == "perMachine"
          ${If} $ZaijiPrevFromHkcu = 1
            StrCpy $3 1
          ${EndIf}
        !endif
      !endif
      ${If} $3 = 0
        StrLen $8 $5
        ${If} $8 > 9
          StrCpy $6 $5 7 2
          ${If} $6 == "\Users\"
            StrCpy $3 1
          ${EndIf}
        ${EndIf}
      ${EndIf}
      ${If} $3 = 0
        !insertmacro ZaijiEnsureCsidlCache
        ${If} $ZaijiCsidlProfile != ""
          !insertmacro ZaijiIsSubpathOrEqual $5 "$ZaijiCsidlProfile" $3
        ${EndIf}
      ${EndIf}
      ${If} $3 = 0
      ${AndIf} $ZaijiCsidlLocal != ""
        !insertmacro ZaijiIsSubpathOrEqual $5 "$ZaijiCsidlLocal" $3
      ${EndIf}

      ${If} $3 = 1
        StrCpy $ZaijiLegacyInstDir $5
        StrCpy $INSTDIR "$PROGRAMFILES64\${INSTALLDIRNAME}"
      ${Else}
        StrCpy $7 ""
        StrLen $8 $5
        StrCpy $6 "\${PRODUCTNAME}"
        StrLen $9 $6
        ${If} $8 > $9
          IntOp $9 0 - $9
          StrCpy $8 $5 "" $9
          ${If} $8 == $6
            StrCpy $7 $5
            StrCpy $5 $5 $9
            StrCpy $5 "$5\${INSTALLDIRNAME}"
          ${EndIf}
        ${EndIf}
        !insertmacro ZaijiIsHardBlockedInstDir $5 $9
        ${If} $9 = 0
          StrCpy $ZaijiLegacyInstDir $7
          StrCpy $INSTDIR $5
        ${EndIf}
      ${EndIf}
    ${EndIf}
    Pop $9
    Pop $8
    Pop $7
    Pop $6
    Pop $5
    Pop $3
  ${EndIf}
  StrCpy $ZaijiPrevFromHkcu 0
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

; 仅在目标目录通过崽记专属标记与非根目录校验时，清理已知主程序文件与独占子目录（readers、pet-models）；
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

; 无损探测普通可执行文件当前是否正被运行中进程锁定（1 = 占用锁定中，0 = 未运行或不存在；用独立寄存器 $3 隔离结果防子宏覆盖 $ZaijiMacroReturnTmp）。
!macro ZaijiIsRegularExeWriteLocked EXE_PATH OUT_LOCKED_VAR
  Push $1
  Push $2
  Push $3
  StrCpy $3 0
  !insertmacro ZaijiIsPlainRegularFile "${EXE_PATH}" $1
  ${If} $1 = 1
    System::Call 'kernel32::CreateFileW(w "${EXE_PATH}", i 0x40000000, i 1, p 0, i 3, i 0x80, p 0) p .r1 ?e'
    Pop $2
    ${If} $1 <> -1
      System::Call 'kernel32::CloseHandle(p r1)'
    ${ElseIf} $2 = 32
    ${OrIf} $2 = 5
      StrCpy $3 1
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $3
  Pop $3
  Pop $2
  Pop $1
  StrCpy ${OUT_LOCKED_VAR} $ZaijiMacroReturnTmp
!macroend

; 维护页走“安装前卸载”（reinst_uninstall）的同特权级 SHCTX 参数读取宏（绝不从不可信 HKCU 读取 UninstallString）。
!macro ZaijiAppendSafeOldUninstallArgs
  ReadRegStr $4 SHCTX "${MANUPRODUCTKEY}" ""
  ${If} $4 == ""
    ReadRegStr $4 SHCTX "Software\stick\${PRODUCTNAME}" ""
  ${EndIf}
  ReadRegStr $R1 SHCTX "${UNINSTKEY}" "UninstallString"
!macroend

; 维护页走“安装前卸载”（reinst_uninstall）的特权源隔离执行器（全程保护 PageReinstall 的 $R0/$R2/$R3 控件句柄且绝不在 HideWindow 下直接 Abort）：
; 1) 仅当同特权级 SHCTX（HKLM）登记的目录经核验且存在普通文件 uninstall.exe 时，按固定双引号路径启动；
; 2) 若仅检出历史 HKCU（currentUser）安装，严禁 ExecWait 用户目录二进制或 HKCU UninstallString；先无损检测旧进程是否占用（占用则置 $0 = 2 交由上游 BringToFront 后友好提示），未占用时进程内安全清理旧程序与 HKCU 卸载键。
!macro ZaijiExecuteSafeOldUninstall
  Push $R0
  Push $R2
  Push $R3
  Push $R7
  Push $R8
  Push $R9
  ${If} $4 != ""
  ${AndIf} $R1 != ""
    !insertmacro ZaijiNormalizeWinPath $4 $R9
    ${If} $R9 = 0
      !insertmacro ZaijiHasPlainZaijiMarkerFile "$4" $R9
      ${If} $R9 = 1
        !insertmacro ZaijiIsPlainRegularFile "$4\uninstall.exe" $R8
        ${If} $R8 = 1
          ClearErrors
          ExecWait '"$4\uninstall.exe" /UPDATE /P _?=$4' $0
        ${Else}
          !insertmacro ZaijiPurgeAppProgramFiles "" "$4"
          !insertmacro ZaijiCheckReinstallUninstallResidual
          StrCpy $4 ""
          ClearErrors
          ${If} $ZaijiOldUninstallResidual <> 0
            StrCpy $0 2
          ${Else}
            StrCpy $0 0
          ${EndIf}
        ${EndIf}
      ${Else}
        Push $0
        Push $1
        StrCpy $0 $4
        System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
        StrCpy $R8 $1
        Pop $1
        Pop $0
        !insertmacro ZaijiIsSafeZaijiAppDir "$4" $R7
        StrCpy $4 ""
        ClearErrors
        ${If} $R8 = -1
        ${OrIf} $R7 = 1
          StrCpy $0 0
        ${Else}
          StrCpy $0 2
        ${EndIf}
      ${EndIf}
    ${Else}
      StrCpy $4 ""
      ClearErrors
      StrCpy $0 2
    ${EndIf}
  ${Else}
    !insertmacro ZaijiReadPrevInstallLocation
    StrCpy $ZaijiPrevFromHkcu 0
    StrCpy $0 0
    ${If} $4 != ""
      !insertmacro ZaijiStripTrailingSeparators $4
      !insertmacro ZaijiHasPlainZaijiMarkerFile "$4" $R9
      ${If} $R9 = 1
        !insertmacro ZaijiWaitExeExitIfUpdating "$4\${MAINBINARYNAME}.exe"
        !insertmacro ZaijiWaitExeExitIfUpdating "$4\崽记.exe"
        !insertmacro ZaijiIsRegularExeWriteLocked "$4\${MAINBINARYNAME}.exe" $R8
        !insertmacro ZaijiIsRegularExeWriteLocked "$4\崽记.exe" $R7
        ${If} $R8 = 1
        ${OrIf} $R7 = 1
          StrCpy $0 2
        ${Else}
          !insertmacro ZaijiPurgeAppProgramFiles "" "$4"
          !insertmacro ZaijiCheckReinstallUninstallResidual
          ${If} $ZaijiOldUninstallResidual <> 0
            StrCpy $0 2
          ${EndIf}
        ${EndIf}
      ${Else}
        Push $0
        Push $1
        StrCpy $0 $4
        System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
        StrCpy $R8 $1
        Pop $1
        Pop $0
        !insertmacro ZaijiIsSafeZaijiAppDir "$4" $R7
        ${If} $R8 = -1
        ${OrIf} $R7 = 1
          StrCpy $0 0
        ${Else}
          StrCpy $0 2
        ${EndIf}
      ${EndIf}
      ; 进程内处理完毕后一律清空 $4，阻断上游 BringToFront 窗口期用户可写路径被抢建联接后误删其他 uninstall.exe。
      StrCpy $4 ""
    ${EndIf}
    ${If} $0 = 0
      !ifdef UNINSTKEY
        DeleteRegKey HKCU "${UNINSTKEY}"
      !endif
      DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\yys-helper"
      !ifdef MANUPRODUCTKEY
        DeleteRegValue HKCU "${MANUPRODUCTKEY}" ""
        DeleteRegKey /ifempty HKCU "${MANUPRODUCTKEY}"
      !endif
      !ifdef MANUKEY
        DeleteRegKey /ifempty HKCU "${MANUKEY}"
      !endif
      DeleteRegValue HKCU "Software\stick\${PRODUCTNAME}" ""
      DeleteRegKey /ifempty HKCU "Software\stick\${PRODUCTNAME}"
      DeleteRegKey /ifempty HKCU "Software\stick"
    ${EndIf}
    ClearErrors
  ${EndIf}
  Pop $R9
  Pop $R8
  Pop $R7
  Pop $R3
  Pop $R2
  Pop $R0
!macroend

; 幂等移除精确名称的 Windows 开机自启计划任务 ZaijiAutostart（使用单返回值 nsExec::Exec 保证成功/异常分支堆栈恒平衡）。
!macro ZaijiRemoveAutostartTask
  Push $R8
  ${If} ${FileExists} "$SYSDIR\schtasks.exe"
    nsExec::Exec '/TIMEOUT=5000' '"$SYSDIR\schtasks.exe" /Delete /TN "ZaijiAutostart" /F'
    Pop $R8
  ${EndIf}
  Pop $R8
!macroend

; 仅在用户显式勾选“删除应用程序数据”时调用：安全清空当前与历史版本崽记用户数据、注册表项与开机自启计划任务，绝不穿透 NTFS 联接。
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
  !ifmacrodef SetContext
    !insertmacro SetContext
  !endif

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
  !ifdef UNINSTKEY
    DeleteRegKey HKCU "${UNINSTKEY}"
  !endif
  !insertmacro ZaijiRemoveAutostartTask
!macroend

; 安装向导执行“安装前卸载”之后（reinst_uninstall 末尾）：仅清理旧版安装目录下的程序残留，绝不绕过复选框删用户数据。
!macro ZaijiPurgeAfterReinstallUninstall
  ${If} $UpdateMode <> 1
    !insertmacro ZaijiPurgeAppProgramFiles "" "$4"
  ${EndIf}
!macroend

; 判断给定快捷方式是否指向任意当前或历史崽记可执行路径（OUT_MATCH_VAR: 1 = 匹配崽记，0 = 其他应用）。
!macro ZaijiIsAnyZaijiShortcut LNK_PATH OUT_MATCH_VAR
  StrCpy ${OUT_MATCH_VAR} 0
  !ifmacrodef IsShortcutTarget
    ${If} ${FileExists} "${LNK_PATH}"
      ${If} $ZaijiLegacyInstDir != ""
        !insertmacro IsShortcutTarget "${LNK_PATH}" "$ZaijiLegacyInstDir\${MAINBINARYNAME}.exe"
        Pop $0
        ${If} $0 = 1
          StrCpy ${OUT_MATCH_VAR} 1
        ${EndIf}
        ${If} ${OUT_MATCH_VAR} = 0
          !insertmacro IsShortcutTarget "${LNK_PATH}" "$ZaijiLegacyInstDir\崽记.exe"
          Pop $0
          ${If} $0 = 1
            StrCpy ${OUT_MATCH_VAR} 1
          ${EndIf}
        ${EndIf}
        ${If} ${OUT_MATCH_VAR} = 0
          !insertmacro IsShortcutTarget "${LNK_PATH}" "$ZaijiLegacyInstDir\yys-helper.exe"
          Pop $0
          ${If} $0 = 1
            StrCpy ${OUT_MATCH_VAR} 1
          ${EndIf}
        ${EndIf}
      ${EndIf}
      ${If} ${OUT_MATCH_VAR} = 0
        !insertmacro IsShortcutTarget "${LNK_PATH}" "$INSTDIR\${MAINBINARYNAME}.exe"
        Pop $0
        ${If} $0 = 1
          StrCpy ${OUT_MATCH_VAR} 1
        ${EndIf}
      ${EndIf}
      ${If} ${OUT_MATCH_VAR} = 0
        !insertmacro IsShortcutTarget "${LNK_PATH}" "$INSTDIR\崽记.exe"
        Pop $0
        ${If} $0 = 1
          StrCpy ${OUT_MATCH_VAR} 1
        ${EndIf}
      ${EndIf}
      ${If} ${OUT_MATCH_VAR} = 0
        !insertmacro IsShortcutTarget "${LNK_PATH}" "$INSTDIR\yys-helper.exe"
        Pop $0
        ${If} $0 = 1
          StrCpy ${OUT_MATCH_VAR} 1
        ${EndIf}
      ${EndIf}
    ${EndIf}
  !endif
!macroend

; 检查单个快捷方式是否仍指向旧安装目录（$ZaijiLegacyInstDir）或历史主程序名（崽记.exe / yys-helper.exe），
; 命中时原地重建为指向新版 "$INSTDIR\${MAINBINARYNAME}.exe" 并刷新 AppUserModelId。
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

; 将 current 用户上下文中的旧版崽记快捷方式统一收敛迁移至 perMachine 的 all 公共上下文并移除 current 副本（杜绝 GUI 完成页产生双桌面图标与卸载残留死快捷方式）。
!macro ZaijiRelocateUserShortcutToAll USER_LNK ALL_LNK
  !ifmacrodef IsShortcutTarget
    !insertmacro ZaijiIsAnyZaijiShortcut "${USER_LNK}" $R8
    ${If} $R8 = 1
      SetOutPath "$INSTDIR"
      CreateShortcut "${ALL_LNK}" "$INSTDIR\${MAINBINARYNAME}.exe"
      !ifmacrodef SetLnkAppUserModelId
        !insertmacro SetLnkAppUserModelId "${ALL_LNK}"
      !endif
      Delete "${USER_LNK}"
    ${EndIf}
  !endif
!macroend

; 迁移全用户与当前用户桌面/开始菜单中的历史快捷方式（perMachine 下将存量 current 快捷方式统一提升至 all 上下文去重）。
!macro ZaijiMigrateLegacyShortcuts
  !ifmacrodef IsShortcutTarget
    Push $0
    Push $1
    Push $2
    Push $3
    Push $4
    Push $5
    Push $R6
    Push $R7
    Push $R8
    SetShellVarContext all
    StrCpy $R6 "$DESKTOP"
    StrCpy $R7 "$SMPROGRAMS"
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
    SetShellVarContext current
    !ifdef INSTALLMODE
      !if "${INSTALLMODE}" == "perMachine"
        ${If} "$DESKTOP" != "$R6"
          !insertmacro ZaijiRelocateUserShortcutToAll "$DESKTOP\${PRODUCTNAME}.lnk" "$R6\${PRODUCTNAME}.lnk"
        ${EndIf}
        ${If} "$SMPROGRAMS" != "$R7"
          !insertmacro ZaijiRelocateUserShortcutToAll "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$R7\${PRODUCTNAME}.lnk"
          !insertmacro ZaijiRelocateUserShortcutToAll "$SMPROGRAMS\${PRODUCTNAME}\${PRODUCTNAME}.lnk" "$R7\${PRODUCTNAME}.lnk"
          RMDir "$SMPROGRAMS\${PRODUCTNAME}"
          !ifdef STARTMENUFOLDER
            !if "${STARTMENUFOLDER}" != ""
              ${If} $AppStartMenuFolder != ""
                CreateDirectory "$R7\$AppStartMenuFolder"
                !insertmacro ZaijiRelocateUserShortcutToAll "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk" "$R7\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
                RMDir "$SMPROGRAMS\$AppStartMenuFolder"
              ${EndIf}
            !endif
          !endif
        ${EndIf}
      !else
        !insertmacro ZaijiMigrateSingleLegacyShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
        !insertmacro ZaijiMigrateSingleLegacyShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
        !insertmacro ZaijiMigrateSingleLegacyShortcut "$SMPROGRAMS\${PRODUCTNAME}\${PRODUCTNAME}.lnk"
      !endif
    !else
      !insertmacro ZaijiMigrateSingleLegacyShortcut "$DESKTOP\${PRODUCTNAME}.lnk"
      !insertmacro ZaijiMigrateSingleLegacyShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk"
      !insertmacro ZaijiMigrateSingleLegacyShortcut "$SMPROGRAMS\${PRODUCTNAME}\${PRODUCTNAME}.lnk"
    !endif
    !ifmacrodef SetContext
      !insertmacro SetContext
    !endif
    Pop $R8
    Pop $R7
    Pop $R6
    Pop $5
    Pop $4
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  !endif
!macroend

; 卸载时核验并清理指向当前安装主程序的单个快捷方式（兼容清理存量 current 用户上下文残留）。
!macro un.ZaijiDeleteShortcutIfTargetsApp LNK_PATH
  !ifmacrodef IsShortcutTarget
    ${If} ${FileExists} "${LNK_PATH}"
      !insertmacro IsShortcutTarget "${LNK_PATH}" "$INSTDIR\${MAINBINARYNAME}.exe"
      Pop $0
      ${If} $0 = 1
        !ifmacrodef UnpinShortcut
          !insertmacro UnpinShortcut "${LNK_PATH}"
        !endif
        Delete "${LNK_PATH}"
      ${EndIf}
    ${EndIf}
  !endif
!macroend

; 卸载收尾阶段额外扫描 current 用户桌面与开始菜单，确保升级遗留或手工创建的当前用户快捷方式不残留为死链接。
!macro un.ZaijiCleanupCurrentUserShortcuts
  !ifmacrodef IsShortcutTarget
    Push $0
    Push $1
    Push $2
    Push $3
    SetShellVarContext current
    !insertmacro un.ZaijiDeleteShortcutIfTargetsApp "$DESKTOP\${PRODUCTNAME}.lnk"
    !insertmacro un.ZaijiDeleteShortcutIfTargetsApp "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    !insertmacro un.ZaijiDeleteShortcutIfTargetsApp "$SMPROGRAMS\${PRODUCTNAME}\${PRODUCTNAME}.lnk"
    RMDir "$SMPROGRAMS\${PRODUCTNAME}"
    !ifdef STARTMENUFOLDER
      !if "${STARTMENUFOLDER}" != ""
        ${If} $AppStartMenuFolder != ""
          !insertmacro un.ZaijiDeleteShortcutIfTargetsApp "$SMPROGRAMS\$AppStartMenuFolder\${PRODUCTNAME}.lnk"
          RMDir "$SMPROGRAMS\$AppStartMenuFolder"
        ${EndIf}
      !endif
    !endif
    !ifmacrodef SetContext
      !insertmacro SetContext
    !endif
    Pop $3
    Pop $2
    Pop $1
    Pop $0
  !endif
!macroend

; 在 /UPDATE 应用内自动覆盖升级时，仅对已确认为非重解析普通文件的目标程序温和等待退出并释放映像锁（最长 10 秒，?e 原子捕获 LastError）。
!macro ZaijiWaitExeExitIfUpdating EXE_PATH
  ${If} $UpdateMode = 1
    Push $1
    Push $2
    Push $3
    !insertmacro ZaijiIsPlainRegularFile "${EXE_PATH}" $1
    ${If} $1 = 1
      StrCpy $3 0
      ${DoWhile} $3 < 40
        System::Call 'kernel32::CreateFileW(w "${EXE_PATH}", i 0x40000000, i 1, p 0, i 3, i 0x80, p 0) p .r1 ?e'
        Pop $2
        ${If} $1 <> -1
          System::Call 'kernel32::CloseHandle(p r1)'
          ${ExitDo}
        ${EndIf}
        ${If} $2 <> 32
        ${AndIf} $2 <> 5
          ${ExitDo}
        ${EndIf}
        Sleep 250
        IntOp $3 $3 + 1
      ${Loop}
    ${EndIf}
    Pop $3
    Pop $2
    Pop $1
  ${EndIf}
!macroend

; 仅当目标目录全祖先链无联接且指定可执行文件确认为非重解析普通文件时，才等待退出并调用 CheckIfAppIsRunning（调用前清空临时栈槽，防 Abort 泄漏堆栈或穿透符号链接误杀进程）。
!macro ZaijiSafeWaitAndCheckRunningExe DIR_PATH EXE_FILE
  Push $R8
  Push $R9
  !insertmacro ZaijiHasPlainZaijiMarkerFile "${DIR_PATH}" $R9
  StrCpy $R8 0
  ${If} $R9 = 1
    !insertmacro ZaijiIsPlainRegularFile "${DIR_PATH}\${EXE_FILE}" $R8
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $R8
  Pop $R9
  Pop $R8
  ${If} $ZaijiMacroReturnTmp = 1
    !insertmacro ZaijiWaitExeExitIfUpdating "${DIR_PATH}\${EXE_FILE}"
    !insertmacro CheckIfAppIsRunning "${DIR_PATH}\${EXE_FILE}" "${PRODUCTNAME}"
  ${EndIf}
!macroend

; 检查目标写出文件路径若已存在于磁盘，则必须为普通文件（拒绝符号链接/重解析点或同名子目录占位防提权覆写）。
!macro ZaijiAssertTargetSlotNotReparseOrDir FILE_PATH OUT_BAD_VAR
  Push $1
  Push $2
  StrCpy $2 0
  System::Call 'kernel32::GetFileAttributesW(w "${FILE_PATH}") i .r1'
  ${If} $1 <> -1
    IntOp $1 $1 & 0x410
    ${If} $1 <> 0
      StrCpy $2 1
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $2
  Pop $2
  Pop $1
  StrCpy ${OUT_BAD_VAR} $ZaijiMacroReturnTmp
!macroend

; 扫描已存在捆绑目标目录的直接子项：拦截任何文件符号链接/名代理重解析点及非法同名子目录占位（MODE: 0 = 仅允许普通文件，1 = shiranui 目录仅允许 backdrop/butterfly 子目录）。
!macro ZaijiAssertBundleDirChildrenSafe DIR_PATH MODE OUT_BAD_VAR
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  Push $8
  StrCpy $0 "${DIR_PATH}"
  StrCpy $8 0
  System::Call 'kernel32::GetFileAttributesW(w r0) i .r1'
  ${If} $1 <> -1
    IntOp $2 $1 & 0x10
    ${If} $2 = 0
      StrCpy $8 1
    ${Else}
      ClearErrors
      FindFirst $3 $4 "$0\*"
      ${IfNot} ${Errors}
        ${DoWhile} $4 != ""
          ${If} $4 != "."
          ${AndIf} $4 != ".."
            StrCpy $2 "$0\$4"
            System::Call 'kernel32::GetFileAttributesW(w r2) i .r1'
            ${If} $1 = -1
              StrCpy $8 1
              ${ExitDo}
            ${EndIf}
            IntOp $5 $1 & 0x400
            ${If} $5 <> 0
              System::Alloc 608
              Pop $5
              ${If} $5 = 0
                StrCpy $8 1
                ${ExitDo}
              ${EndIf}
              System::Call 'kernel32::FindFirstFileW(w r2, p r5) p .r6'
              ${If} $6 = -1
              ${OrIf} $6 = 0
                System::Free $5
                StrCpy $8 1
                ${ExitDo}
              ${EndIf}
              IntOp $7 $5 + 36
              System::Call '*$7(i .r7)'
              System::Call 'kernel32::FindClose(p r6)'
              System::Free $5
              !insertmacro ZaijiClassifyReparseTag $7 $6
              ${If} $6 <> 2
                StrCpy $8 1
                ${ExitDo}
              ${EndIf}
            ${EndIf}
            IntOp $5 $1 & 0x10
            ${If} $5 <> 0
              ${If} "${MODE}" == "0"
                StrCpy $8 1
                ${ExitDo}
              ${ElseIf} $4 != "backdrop"
              ${AndIf} $4 != "butterfly"
                StrCpy $8 1
                ${ExitDo}
              ${EndIf}
            ${EndIf}
          ${EndIf}
          ClearErrors
          FindNext $3 $4
          ${If} ${Errors}
            StrCpy $4 ""
          ${EndIf}
        ${Loop}
        FindClose $3
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $8
  Pop $8
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
  StrCpy ${OUT_BAD_VAR} $ZaijiMacroReturnTmp
!macroend

; 核验最终 $INSTDIR 内所有即将写入的子目录链（readers、pet-models）与全部核心二进制/模型资源文件槽位不含任何目录联接、符号链接或异构占位（0 = 安全，1 = 拦截）。
!macro ZaijiVerifyBundleTargetsInInstDir BASE_DIR_TEXT OUT_BAD_VAR
  Push $R7
  Push $R8
  Push $R9
  StrCpy $R9 0
  StrCpy $R8 "${BASE_DIR_TEXT}\readers"
  !insertmacro ZaijiInspectPathChain $R8 $R7
  ${If} $R7 <> 0
    StrCpy $R9 1
  ${EndIf}
  ${If} $R9 = 0
    StrCpy $R8 "${BASE_DIR_TEXT}\pet-models\shiranui\backdrop"
    !insertmacro ZaijiInspectPathChain $R8 $R7
    ${If} $R7 <> 0
      StrCpy $R9 1
    ${EndIf}
  ${EndIf}
  ${If} $R9 = 0
    StrCpy $R8 "${BASE_DIR_TEXT}\pet-models\shiranui\butterfly"
    !insertmacro ZaijiInspectPathChain $R8 $R7
    ${If} $R7 <> 0
      StrCpy $R9 1
    ${EndIf}
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiAssertTargetSlotNotReparseOrDir "${BASE_DIR_TEXT}\${MAINBINARYNAME}.exe" $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiAssertTargetSlotNotReparseOrDir "${BASE_DIR_TEXT}\uninstall.exe" $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiAssertBundleDirChildrenSafe "${BASE_DIR_TEXT}\readers" "0" $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiAssertBundleDirChildrenSafe "${BASE_DIR_TEXT}\pet-models\shiranui" "1" $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiAssertBundleDirChildrenSafe "${BASE_DIR_TEXT}\pet-models\shiranui\backdrop" "0" $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiAssertBundleDirChildrenSafe "${BASE_DIR_TEXT}\pet-models\shiranui\butterfly" "0" $R9
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $R9
  Pop $R9
  Pop $R8
  Pop $R7
  StrCpy ${OUT_BAD_VAR} $ZaijiMacroReturnTmp
!macroend

; 收口上游 Section Install 的 CheckIfAppIsRunning：若主程序槽位被符号链接或目录篡改则直接阻断，仅对真实普通文件执行运行态检测。
!macro ZaijiCheckMainBinaryRunningInstall
  Push $R9
  !insertmacro ZaijiAssertTargetSlotNotReparseOrDir "$INSTDIR\${MAINBINARYNAME}.exe" $R9
  StrCpy $ZaijiMacroReturnTmp $R9
  Pop $R9
  ${If} $ZaijiMacroReturnTmp <> 0
    Abort "安全限制：安装目录内的主程序位置已被符号链接或同名目录占用，拒绝覆盖。"
  ${EndIf}
  Push $R9
  !insertmacro ZaijiIsPlainRegularFile "$INSTDIR\${MAINBINARYNAME}.exe" $R9
  StrCpy $ZaijiMacroReturnTmp $R9
  Pop $R9
  ${If} $ZaijiMacroReturnTmp = 1
    !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  ${EndIf}
!macroend

; 收口上游 Section Uninstall 的 CheckIfAppIsRunning：仅在 $ZaijiVerifiedUninstallDir 已核实且主程序为普通文件时检测运行态；若主程序被替换为符号链接则仅摘除链接外壳。
!macro un.ZaijiCheckMainBinaryRunningUninstall
  Push $1
  Push $2
  StrCpy $2 0
  ${If} $ZaijiVerifiedUninstallDir != ""
    System::Call 'kernel32::GetFileAttributesW(w "$INSTDIR\${MAINBINARYNAME}.exe") i .r1'
    ${If} $1 <> -1
      IntOp $2 $1 & 0x410
      ${If} $2 = 0
        StrCpy $2 1
      ${Else}
        IntOp $2 $1 & 0x410
        ${If} $2 = 0x400
          System::Call 'kernel32::DeleteFileW(w "$INSTDIR\${MAINBINARYNAME}.exe") i'
        ${EndIf}
        StrCpy $2 0
      ${EndIf}
    ${EndIf}
  ${EndIf}
  StrCpy $ZaijiMacroReturnTmp $2
  Pop $2
  Pop $1
  ${If} $ZaijiMacroReturnTmp = 1
    !insertmacro CheckIfAppIsRunning "$INSTDIR\${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  ${EndIf}
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; 包内主程序和读取组件均为必需文件；先对静默/被动及 /D= 路径执行系统目录拦截与防混放收敛，再核验包内释放槽位零联接/零符号链接，最后温和等待旧实例退出。
  AllowSkipFiles off
  !insertmacro ZaijiNormalizeSafeInstDirSilent
  Push $R9
  !insertmacro ZaijiVerifyBundleTargetsInInstDir "$INSTDIR" $R9
  StrCpy $ZaijiMacroReturnTmp $R9
  Pop $R9
  ${If} $ZaijiMacroReturnTmp <> 0
    Abort "安全限制：目标安装目录内部包含目录联接、符号链接或非法同名文件占位，已拒绝写入。"
  ${EndIf}
  !insertmacro ZaijiWaitExeExitIfUpdating "$INSTDIR\${MAINBINARYNAME}.exe"
  !insertmacro ZaijiSafeWaitAndCheckRunningExe "$INSTDIR" "崽记.exe"
  ${If} $ZaijiLegacyInstDir != ""
  ${AndIf} $ZaijiLegacyInstDir != "$INSTDIR"
    !insertmacro ZaijiSafeWaitAndCheckRunningExe "$ZaijiLegacyInstDir" "崽记.exe"
    !insertmacro ZaijiSafeWaitAndCheckRunningExe "$ZaijiLegacyInstDir" "${MAINBINARYNAME}.exe"
  ${EndIf}
  ReadRegStr $9 SHCTX "Software\stick\${PRODUCTNAME}" ""
  ${If} $9 == ""
    ReadRegStr $9 HKCU "Software\stick\${PRODUCTNAME}" ""
  ${EndIf}
  ${If} $9 == ""
    ReadRegStr $9 HKCU "${MANUPRODUCTKEY}" ""
  ${EndIf}
  !insertmacro ZaijiStripTrailingSeparators $9
  ${If} $9 != ""
  ${AndIf} $9 != "$INSTDIR"
  ${AndIf} $9 != "$ZaijiLegacyInstDir"
    ; 严格核验 $9 非 UNC/非联接且确含真实崽记普通文件后才探测 "$9\崽记.exe" 与 "$9\${MAINBINARYNAME}.exe"，阻断伪造 HKCU 触发 SMB 泄露或符号链接强杀进程。
    !insertmacro ZaijiSafeWaitAndCheckRunningExe "$9" "崽记.exe"
    !insertmacro ZaijiSafeWaitAndCheckRunningExe "$9" "${MAINBINARYNAME}.exe"
  ${EndIf}
!macroend

; 安装完成后先将指向旧目录/旧主程序的快捷方式平滑迁移至新目录，再清理历史遗留主程序、%LOCALAPPDATA%\Zaiji 旧程序副本与旧 HKCU 卸载项。
; 当前读取组件在 LocalAppData 的 reader-runtime 中使用受锁运行副本，安装目录里的旧文件名不再被任何代码引用；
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
  DeleteRegValue HKCU "Software\stick\${PRODUCTNAME}" ""
  DeleteRegKey /ifempty HKCU "Software\stick\${PRODUCTNAME}"
  DeleteRegKey /ifempty HKCU "Software\stick"
  !ifdef INSTALLMODE
    !if "${INSTALLMODE}" == "perMachine"
      !ifdef UNINSTKEY
        DeleteRegKey HKCU "${UNINSTKEY}"
      !endif
      !ifdef MANUPRODUCTKEY
        DeleteRegValue HKCU "${MANUPRODUCTKEY}" ""
        DeleteRegKey /ifempty HKCU "${MANUPRODUCTKEY}"
      !endif
      !ifdef MANUKEY
        DeleteRegKey /ifempty HKCU "${MANUKEY}"
      !endif
    !endif
  !endif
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

; 卸载起始阶段（Section Uninstall 删除主程序前）：强制阻断 _?= 传入禁装系统路径或含目录联接/符号链接的 $INSTDIR，预摘子目录联接外壳并记录归属核验状态。
!macro NSIS_HOOK_PREUNINSTALL
  Push $R8
  Push $R9
  StrCpy $ZaijiVerifiedUninstallDir ""
  StrCpy $R8 "$INSTDIR"
  !insertmacro ZaijiNormalizeWinPath $R8 $R9
  ${If} $R9 = 0
    !insertmacro ZaijiIsForbiddenRootDir $R8 $R9
  ${EndIf}
  ${If} $R9 = 0
    !insertmacro ZaijiIsHardBlockedInstDir $R8 $R9
  ${EndIf}
  ${If} $R9 <> 0
    Pop $R9
    Pop $R8
    Abort "安全限制：卸载目标目录位于系统受保护路径或包含重解析联接，已拒绝执行卸载。"
  ${EndIf}
  StrCpy $INSTDIR $R8
  !insertmacro ZaijiHasPlainZaijiMarkerFile "$R8" $R9
  ${If} $R9 = 1
    StrCpy $ZaijiVerifiedUninstallDir $R8
  ${EndIf}
  StrCpy $ZaijiUnlinkOnly 1
  !insertmacro ZaijiSafeRmDirDir "un." "$INSTDIR\readers"
  !insertmacro ZaijiSafeRmDirDir "un." "$INSTDIR\pet-models"
  StrCpy $ZaijiUnlinkOnly 0
  Pop $R9
  Pop $R8
!macroend

; 卸载完成后清理程序残留、当前用户残留快捷方式与开机自启计划任务；严格遵循卸载页“删除应用程序数据”勾选状态，仅勾选且非 /UPDATE 更新时才清空用户数据。
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    !insertmacro ZaijiRemoveAutostartTask
    !insertmacro un.ZaijiCleanupCurrentUserShortcuts
    !insertmacro ZaijiPurgeAppProgramFiles "un." "$INSTDIR"
    ${If} $DeleteAppDataCheckboxState = 1
      !insertmacro ZaijiPurgeUserData "un."
    ${EndIf}
  ${EndIf}
!macroend