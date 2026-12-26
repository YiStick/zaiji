/** @file 使用本机真实 makensis.exe 与真实 NTFS Junction 实盘验证重解析点安全删除双模式行为。 */
import { execFileSync } from 'node:child_process';
import {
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
import { expect, it } from 'vitest';

/** hooksPath 为随安装包编译的 NSIS 自定义安装与卸载钩子绝对路径。 */
const hooksPath = resolve('src-tauri/windows/installer-hooks.nsh');

/**
 * 编译并静默运行一段引用真实 installer-hooks.nsh 的 NSIS 验证脚本。
 * @param makensisPath 本机 makensis.exe 路径。
 * @param workRoot 独占临时目录。
 * @param name 本次验证可执行文件名（不含扩展名）。
 * @param sectionBody 放入 Section 内的 NSIS 指令列表。
 * @returns 无返回值。
 */
function runNsisHarness(
  makensisPath: string,
  workRoot: string,
  name: string,
  sectionBody: readonly string[],
): void {
  const nsiPath = join(workRoot, `${name}.nsi`);
  const exePath = join(workRoot, `${name}.exe`);
  const content = [
    'Unicode true',
    'RequestExecutionLevel user',
    'SilentInstall silent',
    '!include LogicLib.nsh',
    `!include "${hooksPath}"`,
    '!insertmacro DEFINE_ZAIJI_SAFE_RMDIR_TREE ""',
    `OutFile "${exePath}"`,
    'Section',
    ...sectionBody.map((line) => `  ${line}`),
    'SectionEnd',
  ].join('\r\n');
  writeFileSync(nsiPath, content, 'utf8');
  execFileSync(makensisPath, ['/V2', nsiPath], { stdio: 'pipe', windowsHide: true });
  expect(existsSync(exePath), `makensis 必须生成 ${name}.exe`).toBe(true);
  execFileSync(exePath, ['/S'], { stdio: 'pipe', windowsHide: true });
}

it('真实 makensis 实盘验证模式 1（仅摘联接保配置）与模式 0（含尾斜杠全清空）均 100% 保护外部目录', () => {
  const makensisPath = join(process.env.LOCALAPPDATA ?? '', 'tauri', 'NSIS', 'makensis.exe');
  if (!existsSync(makensisPath)) return;

  const workRoot = mkdtempSync(join(tmpdir(), 'zaiji-nsis-junction-'));
  const externalGameBin = join(workRoot, 'external-game', 'bin');
  const externalGameRes = join(workRoot, 'external-game', 'res');
  const externalDesktop = join(workRoot, 'external-desktop');
  const appdataTarget = join(workRoot, 'appdata-target');
  const profileGame = join(appdataTarget, 'multi-accounts', 'acc1', 'profile', 'game');
  const junctionBin = join(profileGame, 'bin');
  const junctionRes = join(profileGame, 'res');
  const junctionDesktop = join(appdataTarget, 'multi-accounts', 'acc1', 'profile', 'Desktop');
  const junctionDirect = join(workRoot, 'direct-trailing-junction');
  const junctionForwardSlash = join(workRoot, 'direct-forward-slash-junction');

  try {
    mkdirSync(externalGameBin, { recursive: true });
    mkdirSync(externalGameRes, { recursive: true });
    mkdirSync(externalDesktop, { recursive: true });
    mkdirSync(profileGame, { recursive: true });
    mkdirSync(join(appdataTarget, 'nested', 'deep'), { recursive: true });

    const gameExePath = join(externalGameBin, 'onmyoji.exe');
    const gameNpkPath = join(externalGameRes, 'data.npk');
    const desktopFilePath = join(externalDesktop, 'important.txt');
    const settingsPath = join(appdataTarget, 'settings.json');
    const cachePath = join(appdataTarget, 'nested', 'deep', 'cache.dat');
    writeFileSync(gameExePath, 'REAL_GAME_BINARY_BYTES_0123456789', 'utf8');
    writeFileSync(gameNpkPath, 'REAL_GAME_RES_PAYLOAD_ABCDEFGHIJ', 'utf8');
    writeFileSync(desktopFilePath, 'USER_DESKTOP_IMPORTANT_NOTE_中文保护', 'utf8');
    writeFileSync(settingsPath, '{"theme":"heian"}', 'utf8');
    writeFileSync(cachePath, 'cache-data', 'utf8');

    symlinkSync(externalGameBin, junctionBin, 'junction');
    symlinkSync(externalGameRes, junctionRes, 'junction');
    symlinkSync(externalDesktop, junctionDesktop, 'junction');
    symlinkSync(externalGameBin, junctionDirect, 'junction');

    /** 阶段 1：模式 1（$ZaijiUnlinkOnly = 1）先摘除全部联接外壳，同时 100% 保留用户配置与外部目录。 */
    runNsisHarness(makensisPath, workRoot, 'test-unlink-only', [
      'StrCpy $ZaijiUnlinkOnly 1',
      `!insertmacro ZaijiSafeRmDirDir "" "${appdataTarget}"`,
    ]);
    expect(existsSync(junctionBin)).toBe(false);
    expect(existsSync(junctionRes)).toBe(false);
    expect(existsSync(junctionDesktop)).toBe(false);
    expect(readFileSync(settingsPath, 'utf8')).toBe('{"theme":"heian"}');
    expect(readFileSync(cachePath, 'utf8')).toBe('cache-data');
    expect(readFileSync(gameExePath, 'utf8')).toBe('REAL_GAME_BINARY_BYTES_0123456789');
    expect(readFileSync(gameNpkPath, 'utf8')).toBe('REAL_GAME_RES_PAYLOAD_ABCDEFGHIJ');
    expect(readFileSync(desktopFilePath, 'utf8')).toBe('USER_DESKTOP_IMPORTANT_NOTE_中文保护');

    /** 阶段 2：模式 0（$ZaijiUnlinkOnly = 0）传入带尾部反斜杠与正斜杠的联接路径，全量清空且外部无损。 */
    symlinkSync(externalGameRes, junctionRes, 'junction');
    symlinkSync(externalDesktop, junctionForwardSlash, 'junction');
    runNsisHarness(makensisPath, workRoot, 'test-full-purge', [
      'StrCpy $ZaijiUnlinkOnly 0',
      `!insertmacro ZaijiSafeRmDirDir "" "${junctionDirect}\\\\"`,
      `!insertmacro ZaijiSafeRmDirDir "" "${junctionForwardSlash}///"`,
      `!insertmacro ZaijiSafeRmDirDir "" "${appdataTarget}\\/"`,
    ]);
    expect(existsSync(junctionDirect)).toBe(false);
    expect(existsSync(junctionForwardSlash)).toBe(false);
    expect(existsSync(appdataTarget)).toBe(false);
    expect(readFileSync(gameExePath, 'utf8')).toBe('REAL_GAME_BINARY_BYTES_0123456789');
    expect(readFileSync(gameNpkPath, 'utf8')).toBe('REAL_GAME_RES_PAYLOAD_ABCDEFGHIJ');
    expect(readFileSync(desktopFilePath, 'utf8')).toBe('USER_DESKTOP_IMPORTANT_NOTE_中文保护');
  } finally {
    for (const p of [
      junctionBin,
      junctionRes,
      junctionDesktop,
      junctionDirect,
      junctionForwardSlash,
    ]) {
      if (existsSync(p)) rmdirSync(p);
    }
    rmSync(workRoot, { recursive: true, force: true });
  }
});
