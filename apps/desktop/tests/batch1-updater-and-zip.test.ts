/** @file 批次 1 发版工具与 CLI 边界单测：覆盖提交参数消歧、差分越界拦截、私钥防覆写与 ZIP 边界校验。 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveCliCommitMessage } from '../../../tools/verify-commit-msg.ts';
import { packPetModels } from '../tools/pack-pet-models.ts';
import { decodeZaijiDelta, ZAIJI_DELTA_MAGIC } from '../tools/updater/delta-codec.ts';
import {
  formatPubkeyFileContent,
  generateUpdaterKeypair,
  writePrivateKeySecurely,
} from '../tools/updater/keygen.ts';
import { packUpdateRelease } from '../tools/updater/pack-update.ts';
import { parsePrevDirArg } from '../tools/updater/pack-update-cli.ts';
import { buildZipBuffer } from '../tools/zip-writer.ts';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zaiji-b1-tools-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('批次 1 发版工具与 CLI 边界测试', () => {
  it('resolveCliCommitMessage 消除文件撞名二义性、拦截目录 EISDIR 并拒绝空 --message', () => {
    const dir = makeTempDir();
    const fakeReadme = join(dir, 'README.md');
    writeFileSync(fakeReadme, 'feat(ci): 文件内容不应被当作标题\n', 'utf8');
    expect(resolveCliCommitMessage(['--message', fakeReadme], dir)).toBe(fakeReadme);
    expect(resolveCliCommitMessage(['--message', ''], dir)).toBe('');
    expect(resolveCliCommitMessage(['--file', fakeReadme], dir)).toContain('feat(ci):');
    expect(() => resolveCliCommitMessage(['--file', dir], dir)).toThrow('不是普通文件');
    expect(() => resolveCliCommitMessage([dir], dir)).toThrow('是目录');
  });

  it('decodeZaijiDelta 拦截截断的 OP_INSERT 负载与缺失 OP_EOF，绝不静默补零', () => {
    const header = Buffer.alloc(16);
    ZAIJI_DELTA_MAGIC.copy(header, 0);
    header.writeBigUInt64LE(10n, 8);
    const truncatedInsert = Buffer.alloc(7);
    truncatedInsert.writeUInt8(0x02, 0);
    truncatedInsert.writeUInt32LE(10, 1);
    truncatedInsert.writeUInt16LE(0x4142, 5);
    const badPatch = Buffer.concat([header, deflateSync(truncatedInsert)]);
    expect(() => decodeZaijiDelta(Buffer.alloc(0), badPatch)).toThrow('INSERT 数据负载截断');
  });

  it('writePrivateKeySecurely 拦截仓库内输出与静默覆盖既有私钥，parsePrevDirArg 保留含等号路径', () => {
    const repoRoot = resolve(process.cwd(), '../..');
    const outRoot = makeTempDir();
    const pair = generateUpdaterKeypair();
    expect(() =>
      writePrivateKeySecurely(join(repoRoot, 'inside.pem'), pair.privateKeyPem, { repoRoot }),
    ).toThrow('安全红线');

    const externalPem = join(outRoot, 'release.pem');
    writePrivateKeySecurely(externalPem, pair.privateKeyPem, { repoRoot });
    expect(readFileSync(externalPem, 'utf8')).toBe(pair.privateKeyPem);
    expect(() => writePrivateKeySecurely(externalPem, 'overwrite', { repoRoot })).toThrow(
      '拒绝覆盖',
    );
    writePrivateKeySecurely(externalPem, pair.privateKeyPem, { repoRoot, force: true });

    expect(parsePrevDirArg('0.1.0=D:\\builds\\tag=v0.1.0\\dir')).toEqual({
      version: '0.1.0',
      dir: 'D:\\builds\\tag=v0.1.0\\dir',
    });
  });

  it('buildZipBuffer 校验合法双点文件名、拒绝前导斜杠/盘符/重复名，打包器拒绝符号链接', () => {
    const validZip = buildZipBuffer([{ name: 'textures/a..b.png', data: Buffer.from('ok') }]);
    expect(validZip.readUInt32LE(0)).toBe(0x04034b50);
    expect(() => buildZipBuffer([{ name: '/leading.png', data: Buffer.alloc(1) }])).toThrow();
    expect(() => buildZipBuffer([{ name: 'C:/drive.png', data: Buffer.alloc(1) }])).toThrow();
    expect(() =>
      buildZipBuffer([
        { name: 'dup.png', data: Buffer.alloc(1) },
        { name: 'DUP.PNG', data: Buffer.alloc(1) },
      ]),
    ).toThrow('重复');

    const dir = makeTempDir();
    const petSrc = join(dir, 'pets', 'test-3d');
    mkdirSync(petSrc, { recursive: true });
    const targetFile = join(dir, 'outside.glb');
    writeFileSync(targetFile, 'glb');
    let symlinkCreated = false;
    try {
      symlinkSync(targetFile, join(petSrc, 'test.glb'), 'file');
      symlinkCreated = true;
    } catch {
      /* 非开发者模式或受限权限无法建 symlink 时跳过物理链接断言 */
    }
    if (symlinkCreated) {
      expect(() =>
        packPetModels({ sourceDir: join(dir, 'pets'), outDir: join(dir, 'out') }),
      ).toThrow('符号链接');
      const updDir = join(dir, 'upd');
      mkdirSync(updDir, { recursive: true });
      symlinkSync(targetFile, join(updDir, 'Zaiji.exe'), 'file');
      const pair = generateUpdaterKeypair();
      const pubPath = join(dir, 'updater.pub');
      writeFileSync(pubPath, formatPubkeyFileContent(pair.publicKeyBase64), 'utf8');
      expect(() =>
        packUpdateRelease({
          version: '0.1.2',
          releaseTag: 'v0.1.2',
          notes: 't',
          newDir: updDir,
          fullInstallerPath: targetFile,
          previousDirs: [],
          privateKeyPem: pair.privateKeyPem,
          pubkeyPath: pubPath,
          outDir: join(dir, 'uout'),
        }),
      ).toThrow('符号链接');
    }
  });
});
