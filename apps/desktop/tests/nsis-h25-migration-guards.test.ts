/** @file 验证批次 7 H-25：/UPDATE 旧中文目录快捷方式迁移、$4 卸载残留核验、保留 resources 与目录页防混放。 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const hooksPath = resolve('src-tauri/windows/installer-hooks.nsh');
const makensisPath = join(process.env.LOCALAPPDATA ?? '', 'tauri', 'NSIS', 'makensis.exe');

/** 编译并静默执行一段 UTF-8 BOM NSIS 测试脚本。 */
function runNsisScript(workRoot: string, name: string, lines: readonly string[]): void {
  const nsiPath = join(workRoot, `${name}.nsi`);
  const exePath = join(workRoot, `${name}.exe`);
  const full = [
    'Unicode true',
    'SetCompress off',
    'RequestExecutionLevel user',
    'SilentInstall silent',
    `OutFile "${exePath}"`,
    ...lines,
  ].join('\r\n');
  writeFileSync(nsiPath, `\uFEFF${full}`, 'utf8');
  execFileSync(makensisPath, ['/V2', nsiPath], { stdio: 'pipe', windowsHide: true });
  execFileSync(exePath, ['/S'], { stdio: 'pipe', windowsHide: true });
}

describe('批次 7 H-25 旧版快捷方式迁移与共享目录保护回归', () => {
  it('真实 makensis 验证快捷方式原地迁移、$4 卸载核验、保留 resources 与目录页防混放', () => {
    if (!existsSync(makensisPath)) return;
    const workRoot = mkdtempSync(join(tmpdir(), 'zaiji-nsis-h25-'));
    const legacyDir = join(workRoot, '崽记');
    const newInstDir = join(workRoot, 'Zaiji');
    const sharedWithZaiji = join(workRoot, 'SharedLegacy');
    const unrelatedShared = join(workRoot, 'UnrelatedTools');
    const populatedNonZaiji = join(workRoot, 'GamesFolder');
    const emptyCustom = join(workRoot, 'EmptyCustom');
    const existingCustom = join(workRoot, 'MyZaijiCustom');
    const lnkLegacy = join(workRoot, '崽记-legacy.lnk');
    const lnkOther = join(workRoot, '其他应用.lnk');
    const reportPath = join(workRoot, 'h25-report.txt');

    try {
      mkdirSync(legacyDir, { recursive: true });
      mkdirSync(newInstDir, { recursive: true });
      writeFileSync(join(newInstDir, 'Zaiji.exe'), 'new-binary', 'utf8');

      mkdirSync(join(sharedWithZaiji, 'readers'), { recursive: true });
      mkdirSync(join(sharedWithZaiji, 'pet-models'), { recursive: true });
      mkdirSync(join(sharedWithZaiji, 'resources'), { recursive: true });
      writeFileSync(join(sharedWithZaiji, 'Zaiji.exe'), 'zaiji-bin', 'utf8');
      writeFileSync(join(sharedWithZaiji, 'readers', 'zaiji-live-launcher.exe'), 'r', 'utf8');
      writeFileSync(join(sharedWithZaiji, 'pet-models', 'm.glb'), 'm', 'utf8');
      writeFileSync(join(sharedWithZaiji, 'resources', 'user-important.pak'), 'KEEP_ME', 'utf8');

      mkdirSync(join(unrelatedShared, 'readers'), { recursive: true });
      writeFileSync(join(unrelatedShared, 'uninstall.exe'), 'other-nsis-uninst', 'utf8');
      writeFileSync(join(unrelatedShared, 'readers', 'pdf-reader.exe'), 'KEEP_PDF', 'utf8');

      mkdirSync(populatedNonZaiji, { recursive: true });
      writeFileSync(join(populatedNonZaiji, 'other-game.exe'), 'game', 'utf8');
      mkdirSync(emptyCustom, { recursive: true });
      mkdirSync(existingCustom, { recursive: true });
      writeFileSync(join(existingCustom, 'Zaiji.exe'), 'zaiji', 'utf8');

      runNsisScript(workRoot, 'verify-h25', [
        '!include LogicLib.nsh',
        '!include "Win\\COM.nsh"',
        '!define /ifndef MAX_PATH 260',
        '!define /ifndef SLGP_RAWPATH 0x4',
        '!macro IsShortcutTarget shortcut target',
        '  StrCpy $3 0',
        '  !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r0 ""',
        '  ${If} $0 P<> 0',
        '    ${IUnknown::QueryInterface} $0 \'("${IID_IPersistFile}", .r1)\'',
        '    ${If} $1 P<> 0',
        '      ${IPersistFile::Load} $1 \'("${shortcut}", ${STGM_READ})\'',
        '      System::Alloc ${MAX_PATH}',
        '      Pop $2',
        '      ${IShellLink::GetPath} $0 "(.r2, ${MAX_PATH}, 0, ${SLGP_RAWPATH})"',
        '      ${If} $2 == "${target}"',
        '        StrCpy $3 1',
        '      ${EndIf}',
        '      System::Free $2',
        '      ${IUnknown::Release} $1 ""',
        '    ${EndIf}',
        '    ${IUnknown::Release} $0 ""',
        '  ${EndIf}',
        '  Push $3',
        '!macroend',
        '!define PRODUCTNAME "崽记"',
        '!define INSTALLDIRNAME "Zaiji"',
        '!define MAINBINARYNAME "Zaiji"',
        'Var WixMode',
        'Var PassiveMode',
        'Var UpdateMode',
        `!include "${hooksPath}"`,
        '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""',
        '!insertmacro DEFINE_ZAIJI_DIRECTORY_PAGE_LEAVE',
        'Section',
        `  CreateShortcut "${lnkLegacy}" "${legacyDir}\\崽记.exe"`,
        `  CreateShortcut "${lnkOther}" "${unrelatedShared}\\uninstall.exe"`,
        `  StrCpy $ZaijiLegacyInstDir "${legacyDir}"`,
        `  StrCpy $INSTDIR "${newInstDir}"`,
        `  !insertmacro ZaijiMigrateSingleLegacyShortcut "${lnkLegacy}"`,
        `  !insertmacro ZaijiMigrateSingleLegacyShortcut "${lnkOther}"`,
        `  !insertmacro IsShortcutTarget "${lnkLegacy}" "${newInstDir}\\Zaiji.exe"`,
        '  Pop $R1',
        `  !insertmacro IsShortcutTarget "${lnkOther}" "${unrelatedShared}\\uninstall.exe"`,
        '  Pop $R2',
        '  StrCpy $WixMode 0',
        `  StrCpy $4 "${legacyDir}\\"`,
        '  !insertmacro ZaijiCheckReinstallUninstallResidual',
        '  StrCpy $R3 $ZaijiOldUninstallResidual',
        `  FileOpen $0 "${legacyDir}\\崽记.exe" w`,
        '  FileWrite $0 "still-there"',
        '  FileClose $0',
        '  !insertmacro ZaijiCheckReinstallUninstallResidual',
        '  StrCpy $R4 $ZaijiOldUninstallResidual',
        `  !insertmacro ZaijiPurgeAppProgramFiles "" "${sharedWithZaiji}"`,
        `  !insertmacro ZaijiPurgeAppProgramFiles "" "${unrelatedShared}"`,
        '  StrCpy $PassiveMode 1',
        '  StrCpy $UpdateMode 0',
        '  StrCpy $INSTDIR "D:\\"',
        '  Call ZaijiDirectoryPageLeave',
        '  StrCpy $R5 $INSTDIR',
        `  StrCpy $INSTDIR "${populatedNonZaiji}"`,
        '  Call ZaijiDirectoryPageLeave',
        '  StrCpy $R6 $INSTDIR',
        `  StrCpy $INSTDIR "${emptyCustom}"`,
        '  Call ZaijiDirectoryPageLeave',
        '  StrCpy $R7 $INSTDIR',
        `  StrCpy $INSTDIR "${existingCustom}"`,
        '  Call ZaijiDirectoryPageLeave',
        `  FileOpen $0 "${reportPath}" w`,
        '  FileWriteUTF16LE $0 "$R1|$R2|$R3|$R4|$R5|$R6|$R7|$INSTDIR"',
        '  FileClose $0',
        'SectionEnd',
      ]);

      const report = readFileSync(reportPath, 'utf16le').replace(/^\uFEFF/, '');
      expect(report).toBe(
        [
          '1',
          '1',
          '0',
          '1',
          'D:\\Zaiji',
          `${populatedNonZaiji}\\Zaiji`,
          emptyCustom,
          existingCustom,
        ].join('|'),
      );
      expect(existsSync(join(sharedWithZaiji, 'Zaiji.exe'))).toBe(false);
      expect(existsSync(join(sharedWithZaiji, 'readers'))).toBe(false);
      expect(existsSync(join(sharedWithZaiji, 'pet-models'))).toBe(false);
      expect(readFileSync(join(sharedWithZaiji, 'resources', 'user-important.pak'), 'utf8')).toBe(
        'KEEP_ME',
      );
      expect(readFileSync(join(unrelatedShared, 'uninstall.exe'), 'utf8')).toBe(
        'other-nsis-uninst',
      );
      expect(readFileSync(join(unrelatedShared, 'readers', 'pdf-reader.exe'), 'utf8')).toBe(
        'KEEP_PDF',
      );
    } finally {
      rmSync(workRoot, { recursive: true, force: true });
    }
  }, 25_000);
});
