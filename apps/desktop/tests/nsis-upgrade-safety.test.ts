/** @file 使用本机真实 makensis.exe 与真实 NTFS Junction 实盘验证升级防清数据、维护页分支与主动卸载双分支。 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/** hooksPath 为随安装包编译的 NSIS 自定义钩子绝对路径；makensisPath 为本机真实编译器。 */
const hooksPath = resolve('src-tauri/windows/installer-hooks.nsh');
const makensisPath = join(process.env.LOCALAPPDATA ?? '', 'tauri', 'NSIS', 'makensis.exe');

/** 编译带 UTF-8 BOM 的快速 NSIS 验证脚本并返回可执行文件路径。 */
function compileNsis(workRoot: string, name: string, blocks: readonly string[]): string {
  const nsiPath = join(workRoot, `${name}.nsi`);
  const exePath = join(workRoot, `${name}.exe`);
  const header = [
    'Unicode true',
    'SetCompress off',
    'RequestExecutionLevel user',
    'SilentInstall silent',
    `OutFile "${exePath}"`,
  ].join('\n');
  writeFileSync(
    nsiPath,
    `\uFEFF${[header, ...blocks].join('\n').replaceAll('\n', '\r\n')}`,
    'utf8',
  );
  execFileSync(makensisPath, ['/V2', nsiPath], { stdio: 'pipe', windowsHide: true });
  expect(existsSync(exePath), `makensis 必须生成 ${name}.exe`).toBe(true);
  return exePath;
}

/** 创建隔离外部金丝雀目录（模拟真实游戏目录与系统桌面），用于校验零穿透。 */
function seedCanary(workRoot: string) {
  const extGame = join(workRoot, 'ext-game');
  const extDesktop = join(workRoot, 'ext-desktop');
  mkdirSync(extGame, { recursive: true });
  mkdirSync(extDesktop, { recursive: true });
  const gameFile = join(extGame, 'onmyoji.exe');
  const deskFile = join(extDesktop, 'note.txt');
  writeFileSync(gameFile, 'GAME_BYTES_PROTECTED', 'utf8');
  writeFileSync(deskFile, 'DESKTOP_BYTES_PROTECTED', 'utf8');
  return { extGame, extDesktop, gameFile, deskFile };
}

/** 创建带真实 NTFS Junction 的隔离程序目录与 AppData 样本，返回关键路径。 */
function seedEnv(baseDir: string, extGame: string, extDesktop: string) {
  const instDir = join(baseDir, 'inst');
  const appData = join(baseDir, 'appdata');
  const profileGame = join(appData, 'multi-accounts', 'acc1', 'profile', 'game');
  mkdirSync(instDir, { recursive: true });
  mkdirSync(join(appData, 'multi-windows'), { recursive: true });
  mkdirSync(profileGame, { recursive: true });
  const appExe = join(instDir, '崽记.exe');
  const procJson = join(appData, 'multi-windows', 'processes.json');
  const mpayDb = join(appData, 'multi-accounts', 'acc1', 'profile', 'mpay.db');
  const readyFile = join(profileGame, '.pinganchong-ready');
  const jGame = join(profileGame, 'bin');
  const jDesktop = join(appData, 'multi-accounts', 'acc1', 'profile', 'Desktop');
  writeFileSync(appExe, 'stub-main-binary', 'utf8');
  writeFileSync(procJson, '{"processes":[{"pid":17976}]}', 'utf8');
  writeFileSync(mpayDb, 'SQLCIPHER_TOKEN_BYTES', 'utf8');
  writeFileSync(readyFile, '1', 'utf8');
  symlinkSync(extGame, jGame, 'junction');
  symlinkSync(extDesktop, jDesktop, 'junction');
  return { instDir, appData, appExe, procJson, mpayDb, readyFile, jGame, jDesktop };
}

/** 安全摘除测试残留联接并清理隔离临时目录。 */
function cleanupWorkRoot(workRoot: string, junctions: readonly string[]): void {
  for (const link of junctions) {
    if (existsSync(link)) {
      rmdirSync(link);
    }
  }
  rmSync(workRoot, { recursive: true, force: true });
}

/** 构造复刻 9a5b5ab 精确坏逻辑的 NSIS 模拟旧版卸载器脚本（直接由 makensis 编译，免 dropper 扫描卡顿）。 */
function buildBadUninstBlocks(): readonly string[] {
  return [
    `!include FileFunc.nsh\n!include WordFunc.nsh\n!include LogicLib.nsh\n!include "${hooksPath}"`,
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""',
    'Var PassiveMode\nVar UpdateMode\nVar DeleteAppDataCheckboxState',
    'Function .onInit\n  ${GetOptions} $CMDLINE "/P" $PassiveMode\n  ${IfNot} ${Errors}\n    StrCpy $PassiveMode 1\n  ${EndIf}',
    '  ${GetOptions} $CMDLINE "/UPDATE" $UpdateMode\n  ${IfNot} ${Errors}\n    StrCpy $UpdateMode 1\n  ${EndIf}',
    '  ${WordFind} "$CMDLINE" "_?=" "+2" $INSTDIR',
    '  ${If} $UpdateMode <> 1\n    StrCpy $DeleteAppDataCheckboxState 1\n  ${EndIf}\nFunctionEnd',
    'Section\n  Delete "$INSTDIR\\崽记.exe"\n  ${If} $UpdateMode <> 1\n    StrCpy $ZaijiUnlinkOnly 0\n    !insertmacro ZaijiSafeRmDirDir "" "$INSTDIR\\..\\appdata"\n  ${EndIf}\nSectionEnd',
  ];
}

describe('真实 makensis.exe 升级防清数据与维护页实盘验证', () => {
  it('复刻 9a5b5ab 坏卸载器：无 /UPDATE 会清数据，经 ZaijiAppendSafeOldUninstallArgs 100% 免疫且零穿透', () => {
    if (!existsSync(makensisPath)) {
      return;
    }
    const workRoot = mkdtempSync(join(tmpdir(), 'zaiji-nsis-upgrade-'));
    const canary = seedCanary(workRoot);
    const ctrl = seedEnv(join(workRoot, 'ctrl'), canary.extGame, canary.extDesktop);
    const exp = seedEnv(join(workRoot, 'exp'), canary.extGame, canary.extDesktop);
    const junctions = [ctrl.jGame, ctrl.jDesktop, exp.jGame, exp.jDesktop];

    try {
      const badUninst = compileNsis(workRoot, 'stub-124-uninst', buildBadUninstBlocks());

      /** 对照组：不传 /UPDATE，复现 9a5b5ab 坏卸载器清空隔离 AppData。 */
      execFileSync(badUninst, ['/P', `_?=${ctrl.instDir}`], { stdio: 'pipe', windowsHide: true });
      expect(existsSync(ctrl.appExe)).toBe(false);
      expect(existsSync(ctrl.procJson)).toBe(false);
      expect(existsSync(ctrl.mpayDb)).toBe(false);

      /** 实验组：经真实 ZaijiExecuteSafeOldUninstall 核验归属并强制传 /UPDATE /P，100% 保全数据。 */
      const expUninst = join(exp.instDir, 'uninstall.exe');
      copyFileSync(badUninst, expUninst);
      const exitFile = join(workRoot, 'caller-exit.txt');
      const caller = compileNsis(workRoot, 'caller-upgrade', [
        `!include LogicLib.nsh\n!define PRODUCTNAME "崽记"\n!define INSTALLDIRNAME "Zaiji"\n!define MAINBINARYNAME "Zaiji"\n!define MANUKEY "Software\\zaiji"\n!define MANUPRODUCTKEY "Software\\zaiji\\__test_nonexistent__"\n!define UNINSTKEY "Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\__test_nonexistent__"\nVar UpdateMode\n!include "${hooksPath}"\n!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""\nSection`,
        `  StrCpy $UpdateMode 0\n  StrCpy $4 "${exp.instDir}"\n  StrCpy $R1 '"${expUninst}"'`,
        '  !insertmacro ZaijiExecuteSafeOldUninstall',
        `  FileOpen $1 "${exitFile}" w\n  FileWrite $1 "$0"\n  FileClose $1\nSectionEnd`,
      ]);
      execFileSync(caller, ['/S'], { stdio: 'pipe', windowsHide: true });
      expect(readFileSync(exitFile, 'utf8').trim()).toBe('0');
      expect(existsSync(exp.appExe)).toBe(false);
      expect(readFileSync(exp.procJson, 'utf8')).toBe('{"processes":[{"pid":17976}]}');
      expect(readFileSync(exp.mpayDb, 'utf8')).toBe('SQLCIPHER_TOKEN_BYTES');
      expect(readFileSync(exp.readyFile, 'utf8')).toBe('1');
      expect(readFileSync(canary.gameFile, 'utf8')).toBe('GAME_BYTES_PROTECTED');
      expect(readFileSync(canary.deskFile, 'utf8')).toBe('DESKTOP_BYTES_PROTECTED');
    } finally {
      cleanupWorkRoot(workRoot, junctions);
    }
  }, 20_000);

  it('维护页分支与中文文案覆写、主动卸载勾选/不勾选双分支（含备份目录与联接）实盘验证通过', () => {
    if (!existsSync(makensisPath)) {
      return;
    }
    const workRoot = mkdtempSync(join(tmpdir(), 'zaiji-nsis-branch-'));
    const canary = seedCanary(workRoot);
    const backupKeep = join(workRoot, 'backup-keep');
    const backupPurge = join(workRoot, 'backup-purge');
    mkdirSync(backupKeep, { recursive: true });
    mkdirSync(backupPurge, { recursive: true });
    writeFileSync(join(backupKeep, 'snap.json'), '{"v":1}', 'utf8');
    writeFileSync(join(backupPurge, 'snap.json'), '{"v":1}', 'utf8');
    const keepEnv = seedEnv(join(workRoot, 'keep'), canary.extGame, canary.extDesktop);
    const purgeEnv = seedEnv(join(workRoot, 'purge'), canary.extGame, canary.extDesktop);
    const junctions = [keepEnv.jGame, keepEnv.jDesktop, purgeEnv.jGame, purgeEnv.jDesktop];

    try {
      const reportPath = join(workRoot, 'branch-report.txt');
      const exe = compileNsis(workRoot, 'verify-branches', [
        `!include MUI2.nsh\n!include nsDialogs.nsh\n!include LogicLib.nsh\n!define PRODUCTNAME "崽记"\n!define MAINBINARYNAME "崽记"\n!include "${hooksPath}"`,
        '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""\n!insertmacro MUI_LANGUAGE "SimpChinese"',
        'LangString olderOrUnknownVersionInstalled ${LANG_SIMPCHINESE} "old"\nLangString dontUninstall ${LANG_SIMPCHINESE} "old-dont"\nLangString uninstallBeforeInstalling ${LANG_SIMPCHINESE} "old-uninst"\n!insertmacro ZaijiOverrideZhCnStrings',
        'Var ReinstallPageCheck\nVar WixMode\nVar PassiveMode\nVar DeleteAppDataCheckboxState',
        'Section\n  StrCpy $WixMode 0\n  StrCpy $PassiveMode 1',
        '  StrCpy $ReinstallPageCheck ""\n  StrCpy $R0 1\n  !insertmacro ZaijiChooseDefaultMaintenanceOption\n  !insertmacro ZaijiReadMaintenanceOption\n  StrCpy $5 "up=$ReinstallPageCheck:$R1"',
        '  StrCpy $ReinstallPageCheck ""\n  StrCpy $R0 0\n  !insertmacro ZaijiChooseDefaultMaintenanceOption\n  !insertmacro ZaijiReadMaintenanceOption\n  StrCpy $5 "$5;same=$ReinstallPageCheck:$R1"',
        '  StrCpy $ReinstallPageCheck ""\n  StrCpy $R0 -1\n  !insertmacro ZaijiChooseDefaultMaintenanceOption\n  !insertmacro ZaijiReadMaintenanceOption\n  StrCpy $5 "$5;down=$ReinstallPageCheck:$R1"',
        `  FileOpen $6 "${reportPath}" w\n  FileWriteUTF16LE $6 "$5|$(dontUninstall)"\n  FileClose $6`,
        `  !insertmacro ZaijiPurgeAppProgramFiles "" "${keepEnv.instDir}"\n  StrCpy $DeleteAppDataCheckboxState 0\n  \${If} $DeleteAppDataCheckboxState = 1\n    !insertmacro ZaijiSafeRmDirDir "" "${keepEnv.appData}"\n    !insertmacro ZaijiSafeRmDirDir "" "${backupKeep}"\n  \${EndIf}`,
        `  !insertmacro ZaijiPurgeAppProgramFiles "" "${purgeEnv.instDir}"\n  StrCpy $DeleteAppDataCheckboxState 1\n  \${If} $DeleteAppDataCheckboxState = 1\n    StrCpy $ZaijiUnlinkOnly 0\n    !insertmacro ZaijiSafeRmDirDir "" "${purgeEnv.appData}"\n    !insertmacro ZaijiSafeRmDirDir "" "${backupPurge}"\n  \${EndIf}\nSectionEnd`,
      ]);
      execFileSync(exe, ['/S'], { stdio: 'pipe', windowsHide: true });
      const report = readFileSync(reportPath, 'utf16le');
      expect(report).toContain('up=2:0;same=1:1;down=1:1');
      expect(report).toContain('直接覆盖安装');
      expect(existsSync(keepEnv.appExe)).toBe(false);
      expect(existsSync(keepEnv.procJson)).toBe(true);
      expect(existsSync(keepEnv.jGame)).toBe(true);
      expect(existsSync(backupKeep)).toBe(true);
      expect(existsSync(purgeEnv.appExe)).toBe(false);
      expect(existsSync(purgeEnv.appData)).toBe(false);
      expect(existsSync(backupPurge)).toBe(false);
      expect(readFileSync(canary.gameFile, 'utf8')).toBe('GAME_BYTES_PROTECTED');
      expect(readFileSync(canary.deskFile, 'utf8')).toBe('DESKTOP_BYTES_PROTECTED');
    } finally {
      cleanupWorkRoot(workRoot, junctions);
    }
  }, 20_000);
});
