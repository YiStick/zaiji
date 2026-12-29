/** @file 核对 NSIS LZMA 配置不变量、模板固实压缩词法/分支守卫与安装包体积预算门禁的正反边界。 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EXPECTED_PET_ASSETS,
  INSTALLER_SIZE_BUDGETS,
  assertInstallerSizeBudgets,
  evaluateInstallerSizeBudgets,
} from '../tools/installer-size-budgets.ts';
import { assertNsisLzmaScript, auditNsisLzmaScript } from '../tools/nsis-lzma-guard.ts';
import { prepareNsisTemplate } from '../tools/prepare-nsis-template.ts';
import { auditConfigInvariants } from '../tools/verify-config-invariants.ts';

const MIB = 1024 * 1024;
const tempDirs: string[] = [];

/** 创建隔离临时仓库根并在用例后清理。 */
function makeTempRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zaiji-nsis-budget-'));
  tempDirs.push(dir);
  return dir;
}

/** 构造最小合法组件体积样本。 */
function sampleComponents(overrides?: { main?: number; pet?: number; reader?: number }) {
  return [
    { name: 'Zaiji.exe', bytes: overrides?.main ?? 107 * MIB },
    { name: 'pet-models/shiranui/shiranui.glb', bytes: overrides?.pet ?? 10 * MIB },
    { name: 'readers/zaiji-live-launcher.exe', bytes: overrides?.reader ?? 1 * MIB },
  ];
}

/** 构造 Tauri 窗口打包配置片段。 */
function tauriBundle(nsis: unknown) {
  return { bundle: { windows: { nsis, webviewInstallMode: { type: 'embedBootstrapper' } } } };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('NSIS LZMA 压缩不变量与安装包体积预算门禁', () => {
  it('正式与测试 Tauri 配置均启用 lzma；缺失测试配置、非对象字段、大写或退回 zlib/bzip2/none 均阻断', () => {
    for (const rel of ['src-tauri/tauri.conf.json', 'src-tauri/tauri.test.conf.json']) {
      const conf = JSON.parse(readFileSync(rel, 'utf8')) as {
        bundle?: { windows?: { nsis?: { compression?: string } } };
      };
      expect(conf.bundle?.windows?.nsis?.compression).toBe('lzma');
    }
    const dir = makeTempRepo();
    mkdirSync(join(dir, 'apps/desktop/src-tauri'), { recursive: true });
    mkdirSync(join(dir, 'crates/multi-launch'), { recursive: true });
    writeFileSync(
      join(dir, 'apps/desktop/vite.config.ts'),
      "export default { optimizeDeps: { exclude: ['@zaiji/logger', '@zaiji/ui', '@zaiji/game-assets', '@zaiji/stage3d'] } };",
    );
    writeFileSync(join(dir, 'crates/multi-launch/Cargo.toml'), '[package]\nname = "ml"\n');

    const mainFile = join(dir, 'apps/desktop/src-tauri/tauri.conf.json');
    const testFile = join(dir, 'apps/desktop/src-tauri/tauri.test.conf.json');
    writeFileSync(
      mainFile,
      JSON.stringify({
        identifier: 'com.zaiji.desktop',
        mainBinaryName: 'Zaiji',
        productName: '崽记',
        ...tauriBundle({ compression: 'lzma' }),
      }),
    );
    // 反向：缺少 tauri.test.conf.json 必须 fail-closed 阻断。
    expect(
      auditConfigInvariants(dir, []).some((v) => v.file.endsWith('tauri.test.conf.json')),
    ).toBe(true);
    // 正向：两份配置均合法时零违规。
    writeFileSync(testFile, JSON.stringify(tauriBundle({ compression: 'lzma' })));
    expect(auditConfigInvariants(dir, [])).toEqual([]);
    // 反向：非法压缩枚举、大写 LZMA 与非对象 nsis 均阻断。
    for (const badNsis of [
      { compression: 'zlib' },
      { compression: 'bzip2' },
      { compression: 'none' },
      { compression: 'LZMA' },
      null,
    ]) {
      writeFileSync(testFile, JSON.stringify(tauriBundle(badNsis)));
      expect(
        auditConfigInvariants(dir, []).some((v) => v.reason.includes('nsis.compression')),
      ).toBe(true);
    }
  });

  it('NSIS 脚本词法/分支审计放行模板 lzma、/FINAL 与行尾 # 注释，阻断块注释伪造、SetCompress off 与死分支', () => {
    const upstream = readFileSync('references/tauri-nsis-2.12.4/installer.nsi', 'utf8');
    const renderedLzma = prepareNsisTemplate(upstream).replaceAll('{{compression}}', 'lzma');
    expect(auditNsisLzmaScript(renderedLzma)).toEqual([]);
    expect(() => assertNsisLzmaScript(renderedLzma)).not.toThrow();
    for (const okScript of [
      'SetCompressor /SOLID "lzma" # trailing',
      'SetCompressor /FINAL /SOLID "lzma"',
      'SetCompressor /SOLID /FINAL lzma',
      '/*\nSetCompressor /SOLID "zlib"\n*/\nSetCompressor /SOLID "lzma"',
    ]) {
      expect(auditNsisLzmaScript(okScript), okScript).toEqual([]);
    }
    for (const badScript of [
      '/*\nSetCompressor /SOLID "lzma"\n*/\nName "Zaiji"',
      'SetCompressor /SOLID "lzma"\nSetCompress off',
      'SetCompressor /SOLID "lzma"\nSetCompress "off"',
      '!if "lzma" == "none"\n  SetCompress off\n!else if 0\n  SetCompressor /SOLID "lzma"\n!endif',
      '!if "none" == "none"\n  SetCompress off\n!else\n  SetCompressor /SOLID "lzma"\n!endif',
      'SetCompressor "lzma"',
      '; SetCompressor /SOLID "lzma"\nName "Zaiji"',
    ]) {
      expect(auditNsisLzmaScript(badScript).length, badScript).toBeGreaterThan(0);
    }
    expect(() => assertNsisLzmaScript('SetCompressor /SOLID "zlib"')).toThrow(/lzma/);
  });

  it('体积预算门禁校验单发与瘦身放行、精确阈值边界、重复条目、未归类路径与非法上限', () => {
    expect(EXPECTED_PET_ASSETS).toContain('pet-models/shiranui/shiranui.glb');
    const check = (
      installerBytes: number,
      components = sampleComponents(),
      budgets = INSTALLER_SIZE_BUDGETS,
    ) =>
      evaluateInstallerSizeBudgets(
        { installerBytes, mainBinaryName: 'Zaiji.exe', components },
        budgets,
      );

    // 正向：全量瘦身态（104 MiB）、单发 LZMA 实测态（131.8 MiB）及精确红线（133 MiB / 1_000_001）放行。
    const shrunk = assertInstallerSizeBudgets({
      installerBytes: 104 * MIB,
      mainBinaryName: 'Zaiji.exe',
      components: sampleComponents(),
    });
    expect(shrunk.installerMaxBytes).toBe(INSTALLER_SIZE_BUDGETS.installerMaxBytes);
    expect(
      check(133 * MIB, sampleComponents({ main: 126 * MIB, pet: 17 * MIB, reader: 1 * MIB }))
        .violations,
    ).toEqual([]);
    expect(check(1_000_001).violations).toEqual([]);

    // 反向：各维度精确超 1 字节均抛错阻断。
    const assertOver = (
      installerBytes: number,
      overrides?: { main?: number; pet?: number; reader?: number },
    ) =>
      assertInstallerSizeBudgets({
        installerBytes,
        mainBinaryName: 'Zaiji.exe',
        components: sampleComponents(overrides),
      });
    expect(() => assertOver(133 * MIB + 1)).toThrow(/安装包体积/);
    expect(() => assertOver(110 * MIB, { main: 128 * MIB + 1 })).toThrow(/主程序 Zaiji\.exe/);
    expect(() => assertOver(110 * MIB, { pet: 18 * MIB + 1 })).toThrow(/内置桌崽资源/);
    expect(() => assertOver(110 * MIB, { reader: 3 * MIB + 1 })).toThrow(/读取组件/);

    // 反向：下限 1_000_000、浮点字节、重复主程序、未归类路径与非法 budgets。
    expect(check(1_000_000).violations.length).toBeGreaterThan(0);
    expect(check(100 * MIB + 0.5).violations.length).toBeGreaterThan(0);
    expect(
      check(110 * MIB, [
        ...sampleComponents(),
        { name: 'Zaiji.exe', bytes: 10 * MIB },
      ]).violations.some((v) => v.includes('重复条目')),
    ).toBe(true);
    expect(
      check(110 * MIB, [
        ...sampleComponents(),
        { name: 'unknown/bloat.bin', bytes: 500 * MIB },
      ]).violations.some((v) => v.includes('未归类')),
    ).toBe(true);
    expect(
      check(104 * MIB, sampleComponents(), {
        ...INSTALLER_SIZE_BUDGETS,
        installerMaxBytes: Number.NaN,
      }).violations.some((v) => v.includes('预算上限非法')),
    ).toBe(true);
  });
});
