/** @file 验证桌宠模型原生 IPC 桥接、设置白名单校验及 GitHub Release ZIP 打包脚本。 */
import { createHash, createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRemotePetCatalog } from '../src/features/desktop-pet/model/pet-shikigami-catalog';
import {
  cancelPetModelDownload,
  clearPetModelStaging,
  downloadPetModel,
  importDevPetModels,
  listInstalledPetModels,
  removePetModel,
  type PetDownloadProgress,
} from '../src/features/desktop-pet/services/pet-model-bridge';
import { validateClientSetting } from '../src/shared/preferences/client-settings-schema';
import { packPetModels } from '../tools/pack-pet-models';
import { parseAnimationsTsv } from '../tools/pack-pet-models-meta';
import { formatPubkeyFileContent, generateUpdaterKeypair } from '../tools/updater/keygen';

const tauriMocks = vi.hoisted(() => ({
  invoke: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));

vi.mock('@tauri-apps/api/core', () => {
  /** 测试用轻量化 Channel，支持模拟后端推送进度事件。 */
  class MockChannel<T> {
    onmessage: ((message: T) => void) | null = null;
  }
  return { invoke: tauriMocks.invoke, Channel: MockChannel };
});

describe('桌宠模型原生 IPC 桥接、设置白名单校验与打包工具', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('正确调用 camelCase 原生命令并通过 Channel 传递流式下载进度', async () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    const installedRecord = {
      id: 'ootengu',
      version: '1.0.0',
      sizeBytes: 2048,
      sha256: 'b'.repeat(64),
      source: 'github-release',
      installedAt: '2026-11-27T00:00:00Z',
    };
    tauriMocks.invoke
      .mockResolvedValueOnce([installedRecord])
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(512)
      .mockResolvedValueOnce([installedRecord])
      .mockImplementationOnce(async (_cmd: unknown, args: unknown) => {
        const payload = args as {
          onEvent: { onmessage: ((p: PetDownloadProgress) => void) | null };
        };
        payload.onEvent.onmessage?.({
          modelId: 'ootengu',
          stage: 'downloading',
          downloadedBytes: 1024,
          totalBytes: 2048,
        });
        return installedRecord;
      })
      .mockResolvedValueOnce(true);

    expect(await listInstalledPetModels()).toEqual([installedRecord]);
    await removePetModel('ootengu');
    expect(await clearPetModelStaging()).toBe(512);
    expect(await importDevPetModels()).toEqual([installedRecord]);
    const seen: PetDownloadProgress[] = [];
    const downloaded = await downloadPetModel(
      {
        modelId: 'ootengu',
        url: 'https://example.com/ootengu.zip',
        sha256: 'b'.repeat(64),
        version: '1.0.0',
      },
      (progress) => seen.push(progress),
    );
    expect(downloaded.id).toBe('ootengu');
    expect(seen).toHaveLength(1);
    expect(await cancelPetModelDownload('ootengu')).toBe(true);
  });

  it('白名单校验桌宠右键菜单和下载源持久化结构，拒绝损坏输入', () => {
    expect(() =>
      validateClientSetting(
        'zaiji-pet-menu-config-v1',
        JSON.stringify({ version: 1, items: [{ id: 'workbench', visible: true }] }),
      ),
    ).not.toThrow();
    expect(() =>
      validateClientSetting(
        'zaiji-pet-menu-config-v1',
        JSON.stringify({ version: 1, items: [{ id: 'invalid', visible: true }] }),
      ),
    ).toThrow();
    expect(() =>
      validateClientSetting(
        'zaiji-pet-download-source-v1',
        JSON.stringify({
          version: 1,
          repo: 'org/repo',
          releaseTag: 'v1',
          mirrorPrefix: 'https://m.example/',
        }),
      ),
    ).not.toThrow();
    expect(() =>
      validateClientSetting(
        'zaiji-pet-download-source-v1',
        JSON.stringify({
          version: 1,
          repo: 'org/repo',
          releaseTag: 'v1',
          mirrorPrefix: 'http://insecure/',
        }),
      ),
    ).toThrow();
  });

  it('packPetModels 生成标准 ZIP、合成 animations.json 并写入匹配 SHA-256 的清单', () => {
    const root = mkdtempSync(join(tmpdir(), 'zaiji-pack-test-'));
    try {
      const modelDir = join(root, 'src', 'ootengu-3d');
      mkdirSync(modelDir, { recursive: true });
      writeFileSync(join(modelDir, 'ootengu.glb'), Buffer.from('glTF-fixture-binary'));
      writeFileSync(join(modelDir, 'source.json'), '{}');
      writeFileSync(join(modelDir, '素材说明.md'), '# 说明文档不应进入压缩包');
      writeFileSync(join(modelDir, 'notes.txt'), 'skip-non-whitelisted');
      writeFileSync(
        join(modelDir, 'animations.tsv'),
        'name\ttype\tframes\tfps\tseconds\nidle\tacl\t60\t30\t2.0\na\tcached-static-pose\t2\t30\t0.03\nmouth_2f\tacl\t2\t30\t0.06\nbad_nan\tacl\tNaN\t30\t1.0\n',
      );
      expect(
        parseAnimationsTsv(
          'name\ttype\tframes\tfps\tseconds\nrun\tacl\t24\t30\t0.8\npose2\tacl\t2\t30\t0.1\nbad\tacl\tabc\t30\t0.5\n',
        ),
      ).toEqual([{ name: 'run', frames: 24, fps: 30, duration: 0.8 }]);
      const pair = generateUpdaterKeypair();
      const pubPath = join(root, 'updater.pub');
      writeFileSync(pubPath, formatPubkeyFileContent(pair.publicKeyBase64), 'utf8');
      const spkiHeader = Buffer.from('302a300506032b6570032100', 'hex');
      const publicKey = createPublicKey({
        key: Buffer.concat([spkiHeader, Buffer.from(pair.publicKeyBase64, 'base64')]),
        format: 'der',
        type: 'spki',
      });
      const outDir = join(root, 'out');
      const records = packPetModels({
        sourceDir: join(root, 'src'),
        outDir,
        version: '1.0.1',
        privateKeyPem: pair.privateKeyPem,
        pubkeyPath: pubPath,
      });
      expect(records).toHaveLength(1);
      expect(records[0]?.actionCount).toBe(1);
      const zipBytes = readFileSync(join(outDir, 'ootengu.zip'));
      expect(zipBytes.readUInt32LE(0)).toBe(0x04034b50);
      expect(zipBytes.includes(Buffer.from('素材说明.md', 'utf8'))).toBe(false);
      expect(zipBytes.includes(Buffer.from('notes.txt', 'utf8'))).toBe(false);
      expect(zipBytes.includes(Buffer.from('source.json', 'utf8'))).toBe(false);
      expect(zipBytes.includes(Buffer.from('animations.json', 'utf8'))).toBe(true);
      expect(createHash('sha256').update(zipBytes).digest('hex')).toBe(records[0]?.sha256);
      const catalog = parseRemotePetCatalog(
        JSON.parse(readFileSync(join(outDir, 'pet-catalog.json'), 'utf8')),
      );
      expect(catalog.models[0]?.id).toBe('ootengu');
      const signedEnvelope = JSON.parse(
        readFileSync(join(outDir, 'pet-catalog.signed.json'), 'utf8'),
      ) as { format: string; payload: string; signature: string };
      expect(signedEnvelope.format).toBe('zaiji-pet-catalog-envelope-v1');
      expect((JSON.parse(signedEnvelope.payload) as { kind?: string }).kind).toBe(
        'zaiji-pet-catalog',
      );
      expect(
        verify(
          null,
          Buffer.from(signedEnvelope.payload, 'utf8'),
          publicKey,
          Buffer.from(signedEnvelope.signature, 'base64'),
        ),
      ).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
