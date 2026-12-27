/** @file 验证 ZJDELTA1 差分编解码压缩收益、Ed25519 密钥生成、发版增量打包签名与更新配置 Schema 边界。 */
import { createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateAppUpdaterConfigPayload } from '../src/shared/preferences/app-updater-schema';
import { decodeZaijiDelta, encodeZaijiDelta } from '../tools/updater/delta-codec';
import { formatPubkeyFileContent, generateUpdaterKeypair } from '../tools/updater/keygen';
import { packUpdateRelease } from '../tools/updater/pack-update';
import { assertPrivateKeyMatchesPubkey } from '../tools/updater/pack-update-cli';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createTempWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'zaiji-update-pack-'));
  tempDirs.push(dir);
  return dir;
}

/** 构造模拟大体积伪随机二进制块（确保不可被纯 deflate 轻松压缩，真实测试 CDC 跨偏移拷贝）。 */
function deterministicBytes(length: number, seed: number): Buffer {
  const out = Buffer.allocUnsafe(length);
  let x = seed >>> 0;
  for (let i = 0; i < length; i++) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out[i] = (x >>> 24) & 0xff;
  }
  return out;
}

describe('ZJDELTA1 差分编解码与发版签名打包工具', () => {
  it('CDC 差分在头部插入位移后仍高效复用大块未变主体并字节级无损还原', () => {
    const unchangedBody = deterministicBytes(320 * 1024, 0x12345678);
    const oldExe = Buffer.concat([deterministicBytes(8 * 1024, 1), unchangedBody]);
    const newExe = Buffer.concat([deterministicBytes(11 * 1024, 2), unchangedBody]);

    const patch = encodeZaijiDelta(oldExe, newExe);
    const restored = decodeZaijiDelta(oldExe, patch);

    expect(restored.equals(newExe)).toBe(true);
    // 331 KB 目标文件在仅改动 11 KB 头部后，差分补丁体积应远小于完整文件。
    expect(patch.length).toBeLessThan(newExe.length * 0.35);
    expect(() => decodeZaijiDelta(oldExe, Buffer.from('BADMAGIC'))).toThrow('ZJDELTA1');
  });

  it('packUpdateRelease 生成合法 Ed25519 签名信封、增量 ZIP 与完整包副本', () => {
    const root = createTempWorkspace();
    const prevDir = join(root, 'prev-0.1.0');
    const newDir = join(root, 'new-0.1.1');
    const outDir = join(root, 'out');
    mkdirSync(join(prevDir, 'readers'), { recursive: true });
    mkdirSync(join(newDir, 'readers'), { recursive: true });

    const sharedBody = deterministicBytes(240 * 1024, 0xabcdef01);
    writeFileSync(
      join(prevDir, 'Zaiji.exe'),
      Buffer.concat([Buffer.from('OLD__TAURI_BUNDLE_TYPE_VAR_NSS'), sharedBody]),
    );
    writeFileSync(join(prevDir, 'readers/keep.dll'), Buffer.from('unchanged-dll'));
    writeFileSync(join(prevDir, 'readers/old.dll'), Buffer.from('remove-me'));

    writeFileSync(
      join(newDir, 'Zaiji.exe'),
      Buffer.concat([Buffer.from('NEW_V2__TAURI_BUNDLE_TYPE_VAR_NSS'), sharedBody]),
    );
    writeFileSync(join(newDir, 'readers/keep.dll'), Buffer.from('unchanged-dll'));
    writeFileSync(join(newDir, 'readers/added.dll'), Buffer.from('brand-new-dll'));

    const setupPath = join(root, 'raw-setup.exe');
    writeFileSync(setupPath, Buffer.concat([Buffer.from('MZ'), Buffer.alloc(1024, 0x5a)]));

    const pair = generateUpdaterKeypair();
    expect(Buffer.from(pair.publicKeyBase64, 'base64')).toHaveLength(32);
    const pubkeyContent = formatPubkeyFileContent(pair.publicKeyBase64);
    expect(pubkeyContent).toContain(pair.publicKeyBase64);
    const pubPath = join(root, 'updater.pub');
    writeFileSync(pubPath, pubkeyContent, 'utf8');

    const summary = packUpdateRelease({
      version: '0.1.1',
      releaseTag: 'v0.1.1',
      notes: '增量更新回归测试',
      newDir,
      fullInstallerPath: setupPath,
      previousDirs: [{ version: '0.1.0', dir: prevDir }],
      privateKeyPem: pair.privateKeyPem,
      pubkeyPath: pubPath,
      outDir,
    });

    expect(summary.fullInstallerAsset).toBe('zaiji-0.1.1-x64-setup.exe');
    expect(summary.deltas).toHaveLength(1);
    expect(summary.deltas[0]?.assetFile).toBe('zaiji-delta-0.1.0-to-0.1.1.zip');
    expect(summary.deltas[0]?.fileOpCount).toBe(3);

    const envelope = JSON.parse(readFileSync(summary.manifestPath, 'utf8')) as {
      format: string;
      payload: string;
      signature: string;
    };
    expect(envelope.format).toBe('zaiji-update-envelope-v1');
    expect((JSON.parse(envelope.payload) as { kind?: string }).kind).toBe('zaiji-app-update');

    // 用 SPKI 包装原始 32 字节公钥后验证信封签名真实有效。
    const spkiHeader = Buffer.from('302a300506032b6570032100', 'hex');
    const spkiDer = Buffer.concat([spkiHeader, Buffer.from(pair.publicKeyBase64, 'base64')]);
    const pubKeyObj = createPublicKey({ key: spkiDer, format: 'der', type: 'spki' });
    const sigOk = verify(
      null,
      Buffer.from(envelope.payload, 'utf8'),
      pubKeyObj,
      Buffer.from(envelope.signature, 'base64'),
    );
    expect(sigOk).toBe(true);
  });

  it('assertPrivateKeyMatchesPubkey 拦截不匹配的私钥，防止签出旧客户端无法验签的清单', () => {
    const root = createTempWorkspace();
    const expectedPair = generateUpdaterKeypair();
    const wrongPair = generateUpdaterKeypair();
    const pubPath = join(root, 'updater.pub');
    writeFileSync(pubPath, formatPubkeyFileContent(expectedPair.publicKeyBase64), 'utf8');

    expect(assertPrivateKeyMatchesPubkey(expectedPair.privateKeyPem, pubPath)).toBe(
      expectedPair.publicKeyBase64,
    );
    expect(() => assertPrivateKeyMatchesPubkey(wrongPair.privateKeyPem, pubPath)).toThrow(
      /签名私钥与公钥文件不匹配/,
    );
  });

  it('app-updater-schema 严格校验版本、布尔开关与 HTTPS 镜像前缀', () => {
    expect(() =>
      validateAppUpdaterConfigPayload({
        version: 1,
        autoCheckOnStartup: true,
        mirrorPrefix: 'https://ghproxy.net/',
      }),
    ).not.toThrow();
    expect(() => validateAppUpdaterConfigPayload(null)).toThrow();
    expect(() =>
      validateAppUpdaterConfigPayload({ version: 2, autoCheckOnStartup: true, mirrorPrefix: '' }),
    ).toThrow();
    expect(() =>
      validateAppUpdaterConfigPayload({
        version: 1,
        autoCheckOnStartup: true,
        mirrorPrefix: 'http://insecure.example/',
      }),
    ).toThrow();
  });
});
