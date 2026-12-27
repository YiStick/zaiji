/**
 * @file 批次 6 回归测试：覆盖 H-15 NSIS 静默防混放守卫、发版 UNK/SemVer/公私钥强校验与 M-06 私钥联接防逃逸、ACL 及发布审计规则。
 */
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { classifyChangedFiles } from '../../../tools/ci-change-scope.ts';
import { parseRemotePetCatalog } from '../src/features/desktop-pet/model/pet-shikigami-catalog';
import { packPetModels } from '../tools/pack-pet-models.ts';
import {
  formatPubkeyFileContent,
  generateUpdaterKeypair,
  writePrivateKeySecurely,
} from '../tools/updater/keygen.ts';
import { packUpdateRelease } from '../tools/updater/pack-update.ts';
import { verifyNsisSafeContractWith } from '../tools/verify-safe-deletion-nsis.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zaiji-batch6-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Batch 6 — NSIS 静默防混放、发版打包强校验、私钥联接防逃逸与发布审计', () => {
  const repoRoot = resolve(process.cwd(), '../..');

  it('H-15(NSIS): NSIS 钩子包含静默/被动前置防混放收敛、SetOutPath 刷新与旧注册表尾斜杠剥离', () => {
    const violations = verifyNsisSafeContractWith(repoRoot, (_rel, content) =>
      /rmdir(?:\s+\/rebootok)*\s+\/r\b/i.test(content)
        ? [{ file: _rel, reason: '残留 RMDir /r' }]
        : [],
    );
    expect(violations).toEqual([]);

    const hooksText = readFileSync(
      join(repoRoot, 'apps/desktop/src-tauri/windows/installer-hooks.nsh'),
      'utf8',
    );
    const preinstall = /!macro NSIS_HOOK_PREINSTALL[\s\S]*?!macroend/.exec(hooksText)?.[0] ?? '';
    expect(preinstall).toContain('!insertmacro ZaijiNormalizeSafeInstDirSilent');
    expect(preinstall).toContain('!insertmacro ZaijiStripTrailingSeparators $9');
    expect(preinstall).toContain('"$9\\${MAINBINARYNAME}.exe"');
    expect(hooksText).toContain('SetOutPath "$INSTDIR"');

    const makensisPath = join(process.env.LOCALAPPDATA ?? '', 'tauri', 'NSIS', 'makensis.exe');
    if (existsSync(makensisPath)) {
      const work = makeTempDir();
      const gamesDir = join(work, 'Games');
      const existingDir = join(work, 'ExistingZaiji');
      mkdirSync(gamesDir, { recursive: true });
      writeFileSync(join(gamesDir, 'other.exe'), 'game');
      mkdirSync(existingDir, { recursive: true });
      writeFileSync(join(existingDir, 'Zaiji.exe'), 'zaiji');
      const reportFile = join(work, 'silent-report.txt');
      const nsiPath = join(work, 'test-silent.nsi');
      const exePath = join(work, 'test-silent.exe');
      const hooksPath = join(repoRoot, 'apps/desktop/src-tauri/windows/installer-hooks.nsh');
      const script = [
        'Unicode true',
        'SetCompress off',
        'RequestExecutionLevel user',
        'SilentInstall silent',
        `OutFile "${exePath}"`,
        '!include LogicLib.nsh',
        '!define PRODUCTNAME "崽记"',
        '!define INSTALLDIRNAME "Zaiji"',
        '!define MAINBINARYNAME "Zaiji"',
        `!include "${hooksPath}"`,
        'Section',
        `  StrCpy $INSTDIR "${gamesDir}\\"`,
        '  !insertmacro ZaijiNormalizeSafeInstDirSilent',
        '  StrCpy $R1 "$INSTDIR|$OUTDIR"',
        `  StrCpy $INSTDIR "${existingDir}"`,
        '  !insertmacro ZaijiNormalizeSafeInstDirSilent',
        '  StrCpy $R2 "$INSTDIR|$OUTDIR"',
        `  FileOpen $0 "${reportFile}" w`,
        '  FileWriteUTF16LE $0 "$R1|$R2"',
        '  FileClose $0',
        'SectionEnd',
      ].join('\r\n');
      writeFileSync(nsiPath, `\uFEFF${script}`, 'utf8');
      execFileSync(makensisPath, ['/V2', nsiPath], { stdio: 'pipe', windowsHide: true });
      execFileSync(exePath, ['/S'], { stdio: 'pipe', windowsHide: true });
      const out = readFileSync(reportFile, 'utf16le').replace(/^\uFEFF/, '');
      expect(out).toBe(`${gamesDir}\\Zaiji|${gamesDir}\\Zaiji|${existingDir}|${existingDir}`);
    }
  }, 20_000);

  it('H-15(打包): 拦截前导 v、错配私钥、未封装 UNK 二进制并注入签名域分离 kind', () => {
    const dir = makeTempDir();
    const newDir = join(dir, 'new');
    const unkDir = join(dir, 'unk');
    const setupPath = join(dir, 'setup.exe');
    mkdirSync(newDir, { recursive: true });
    mkdirSync(unkDir, { recursive: true });
    writeFileSync(join(newDir, 'Zaiji.exe'), Buffer.from('MZ__TAURI_BUNDLE_TYPE_VAR_NSS'));
    writeFileSync(join(unkDir, 'Zaiji.exe'), Buffer.from('MZ__TAURI_BUNDLE_TYPE_VAR_UNK'));
    writeFileSync(setupPath, Buffer.from('MZ_SETUP'));

    const pair = generateUpdaterKeypair();
    const wrongPair = generateUpdaterKeypair();
    const pubPath = join(dir, 'updater.pub');
    writeFileSync(pubPath, formatPubkeyFileContent(pair.publicKeyBase64), 'utf8');

    const baseOpts = {
      version: '0.1.2',
      releaseTag: 'v0.1.2',
      notes: 'x',
      newDir,
      fullInstallerPath: setupPath,
      previousDirs: [],
      privateKeyPem: pair.privateKeyPem,
      pubkeyPath: pubPath,
      outDir: join(dir, 'o1'),
    };
    expect(() => packUpdateRelease({ ...baseOpts, version: 'v0.1.2' })).toThrow(/前导 v/);
    expect(() => packUpdateRelease({ ...baseOpts, newDir: unkDir })).toThrow(
      /__TAURI_BUNDLE_TYPE_VAR_UNK/,
    );
    expect(() =>
      packUpdateRelease({ ...baseOpts, privateKeyPem: wrongPair.privateKeyPem }),
    ).toThrow(/不匹配/);

    const petSrc = join(dir, 'pets', 'shiranui-3d');
    mkdirSync(petSrc, { recursive: true });
    writeFileSync(join(petSrc, 'shiranui.glb'), Buffer.from('glTF'));
    expect(() =>
      packPetModels({
        sourceDir: join(dir, 'pets'),
        outDir: join(dir, 'pout'),
        privateKeyPem: wrongPair.privateKeyPem,
        pubkeyPath: pubPath,
      }),
    ).toThrow(/不匹配/);
    expect(() =>
      parseRemotePetCatalog({ kind: 'zaiji-app-update', version: 1, models: [] }),
    ).toThrow(/类型标识不匹配/);
  });

  it('M-06: 私钥生成拦截外部目录联接逃逸回仓库内、锁定 Windows ACL，发布工作流与 CI 规则对齐', () => {
    const fakeRepo = join(makeTempDir(), 'repo');
    const insideSub = join(fakeRepo, 'sub');
    mkdirSync(insideSub, { recursive: true });
    const outsideDir = makeTempDir();
    const pair = generateUpdaterKeypair();

    if (process.platform === 'win32') {
      const junction = join(outsideDir, 'repo-junction');
      execFileSync('cmd', ['/c', 'mklink', '/J', junction, insideSub], { stdio: 'ignore' });
      try {
        expect(() =>
          writePrivateKeySecurely(join(junction, 'nested', 'leak.pem'), pair.privateKeyPem, {
            repoRoot: fakeRepo,
          }),
        ).toThrow('安全红线');
      } finally {
        rmdirSync(junction);
      }

      const safePem = join(outsideDir, 'safe-key.pem');
      writePrivateKeySecurely(safePem, pair.privateKeyPem, { repoRoot: fakeRepo });
      expect(readFileSync(safePem, 'utf8')).toBe(pair.privateKeyPem);
      const aclText = execFileSync('icacls', [safePem], { encoding: 'utf8' });
      expect(aclText).not.toMatch(/BUILTIN\\Users/i);
    }

    const releaseYml = readFileSync(join(repoRoot, '.github/workflows/release.yml'), 'utf8');
    expect(releaseYml).toContain('cargo-audit@0.23.0');
    expect(releaseYml).toContain('tools/check-cargo-audit.ps1 -RequireOnline');

    const petScope = classifyChangedFiles(['apps/desktop/public/assets/pets/ootengu-3d/a.glb']);
    expect(petScope.forceAll).toBe(false);
    expect(petScope.runFrontend).toBe(true);
    expect(petScope.runDesktop).toBe(true);
    expect(petScope.runRustDesktopNative).toBe(true);
  });
});
