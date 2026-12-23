/** @file 覆盖桌宠模型 IPC 桥接校验与远程模型清单解析边界。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseRemotePetCatalog } from '../src/features/desktop-pet/model/pet-remote-catalog-parser';

/** 隔离 Tauri invoke 与 Channel，覆盖桌面端校验和网页预览分支。 */
const native = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  lastChannel: undefined as { onmessage?: (msg: unknown) => void } | undefined,
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: native.invoke,
  Channel: class MockChannel {
    onmessage?: (msg: unknown) => void;
    constructor() {
      native.lastChannel = this;
    }
  },
}));

import {
  cancelPetModelDownload,
  clearPetModelStaging,
  downloadPetModel,
  importDevPetModels,
  listInstalledPetModels,
  removePetModel,
} from '../src/features/desktop-pet/services/pet-model-bridge';

describe('pet-model-bridge 网页与桌面校验边界', () => {
  beforeEach(() => {
    native.invoke.mockReset();
    native.lastChannel = undefined;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('网页模式下返回内置预览记录并拦截按需下载', async () => {
    vi.stubGlobal('window', {});
    expect((await listInstalledPetModels()).length).toBeGreaterThanOrEqual(3);
    expect((await importDevPetModels()).length).toBeGreaterThanOrEqual(3);
    expect(await clearPetModelStaging()).toBe(0);
    await expect(removePetModel('shiranui')).resolves.toBeUndefined();
    expect(await cancelPetModelDownload('shiranui')).toBe(false);
    await expect(
      downloadPetModel({ modelId: 'shiranui', url: 'https://x/a.zip', sha256: '', version: '1' }),
    ).rejects.toThrow('仅桌面客户端支持按需下载模型包');
  });

  it('桌面端校验模型标识、畸形返回、清理缓存字节数与流式下载进度', async () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });

    await expect(removePetModel('../bad')).rejects.toThrow('待删除的模型标识无效');
    expect(await cancelPetModelDownload('../bad')).toBe(false);
    await expect(
      downloadPetModel({ modelId: '../bad', url: 'https://x/a.zip', sha256: '', version: '1' }),
    ).rejects.toThrow('下载模型标识无效');

    native.invoke.mockResolvedValueOnce('not-array');
    await expect(listInstalledPetModels()).rejects.toThrow('已安装模型列表返回格式无效');

    native.invoke.mockResolvedValueOnce([null]);
    await expect(listInstalledPetModels()).rejects.toThrow('已安装模型记录格式无效');

    native.invoke.mockResolvedValueOnce([{ id: 'shiranui', version: 123 }]);
    await expect(listInstalledPetModels()).rejects.toThrow('已安装模型元数据字段不完整');

    native.invoke.mockResolvedValueOnce(-5);
    await expect(clearPetModelStaging()).rejects.toThrow('清理缓存返回字节数无效');

    native.invoke.mockResolvedValueOnce(1024);
    expect(await clearPetModelStaging()).toBe(1024);

    native.invoke.mockResolvedValueOnce(true);
    expect(await cancelPetModelDownload('shiranui')).toBe(true);

    const installed = {
      id: 'shiranui',
      version: '1.0.0',
      sizeBytes: 2048,
      sha256: '',
      source: 'github-release',
      installedAt: '2026-01-01T00:00:00Z',
    };
    const progressEvents: unknown[] = [];
    native.invoke.mockImplementationOnce(async () => {
      native.lastChannel?.onmessage?.({
        modelId: 'shiranui',
        stage: 'downloading',
        downloadedBytes: 512,
        totalBytes: 2048,
      });
      native.lastChannel?.onmessage?.(null);
      return installed;
    });
    const result = await downloadPetModel(
      { modelId: 'shiranui', url: 'https://x/a.zip', sha256: '', version: '1.0.0' },
      (p) => progressEvents.push(p),
    );
    expect(result).toEqual(installed);
    expect(progressEvents).toHaveLength(1);
  });
});

describe('parseRemotePetCatalog 远程清单校验与过滤', () => {
  it('拒绝非法根结构，并跳过畸形条目、规范化可选字段', () => {
    expect(() => parseRemotePetCatalog(null)).toThrow('远程模型清单格式或版本无效');
    expect(() => parseRemotePetCatalog({ version: 2, models: [] })).toThrow('格式或版本无效');

    const parsed = parseRemotePetCatalog({
      version: 1,
      generatedAt: '2026-01-01T00:00:00Z',
      models: [
        null,
        { id: '../evil', hero: 'a', skin: 'b', assetFile: 'a.zip' },
        { id: 'shiranui', hero: 1, skin: 'b', assetFile: 'a.zip' },
        { id: 'shiranui', hero: '不知火', skin: '蝶步', assetFile: '../evil.zip' },
        {
          id: 'shiranui',
          hero: ' 不知火 ',
          skin: ' 蝶步韶华 ',
          assetFile: 'shiranui.zip',
          sizeBytes: -10,
          sha256: 'not-a-sha',
          version: '   ',
          idleSequence: ['idle', 123],
          interactions: ['click'],
          replies: ['你好'],
          yaw: 0.5,
          scale: 1,
          floorOffset: 0,
        },
      ],
    });
    expect(parsed.generatedAt).toBe('2026-01-01T00:00:00Z');
    expect(parsed.models).toHaveLength(1);
    expect(parsed.models[0]).toMatchObject({
      id: 'shiranui',
      hero: '不知火',
      skin: '蝶步韶华',
      sizeBytes: 0,
      sha256: '',
      version: '1.0.0',
      idleSequence: ['idle'],
      yaw: 0.5,
    });
  });
});
