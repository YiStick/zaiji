// @vitest-environment jsdom
/** @file 验证 H-02 桌宠远程清单冷启动预热、按需验签补齐（并发共享、清空源作废、冷启动往返）、L-14 字体层叠与 M-23 JSON null 兼容。 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetModels } from '../src/features/desktop-pet/hooks/usePetModels';
import { parseRemotePetCatalog } from '../src/features/desktop-pet/model/pet-remote-catalog-parser';
import type {
  PetShikigamiSkin,
  RemotePetCatalog,
} from '../src/features/desktop-pet/model/pet-shikigami-catalog';
import type { InstalledPetModel } from '../src/features/desktop-pet/services/pet-model-bridge';
import {
  createFreshBackendVolatileState,
  simulateColdRestart,
} from './helpers/simulate-cold-restart';

const mocks = vi.hoisted(() => ({
  isDesktop: false,
  fetchRemotePetCatalog: vi.fn<() => Promise<RemotePetCatalog>>(),
  downloadPetModel:
    vi.fn<(input: { modelId: string; sha256: string }) => Promise<InstalledPetModel>>(),
}));

vi.mock('../src/features/desktop-pet/services/pet-bridge', async () => {
  const actual = await vi.importActual<
    typeof import('../src/features/desktop-pet/services/pet-bridge')
  >('../src/features/desktop-pet/services/pet-bridge');
  return { ...actual, isPetDesktop: () => mocks.isDesktop };
});

vi.mock('../src/features/desktop-pet/services/pet-model-bridge', () => ({
  listInstalledPetModels: vi.fn(async () => []),
  downloadPetModel: mocks.downloadPetModel,
  cancelPetModelDownload: vi.fn(async () => true),
  removePetModel: vi.fn(async () => undefined),
  clearPetModelStaging: vi.fn(async () => 0),
  importDevPetModels: vi.fn(async () => []),
  getPetModelStorageDir: vi.fn(async () => null),
  choosePetModelStorageDir: vi.fn(async () => null),
  setPetModelStorageDir: vi.fn(),
}));

vi.mock('../src/features/desktop-pet/services/pet-catalog-service', async () => {
  const actual = await vi.importActual<
    typeof import('../src/features/desktop-pet/services/pet-catalog-service')
  >('../src/features/desktop-pet/services/pet-catalog-service');
  return { ...actual, fetchRemotePetCatalog: mocks.fetchRemotePetCatalog };
});

describe('H-02 冷启动远程模型清单预热与按需验签 + M-23 JSON null 字段兼容', () => {
  const [validSha, shiranuiSha] = ['c'.repeat(64), 'd'.repeat(64)];
  let backendState = createFreshBackendVolatileState();
  const makeEntry = (id: string, hero: string, skin: string, sha256: string) => ({
    id,
    hero,
    skin,
    version: '1.2.0',
    assetFile: `${id}.zip`,
    sizeBytes: 8192,
    sha256,
  });
  const buildCatalog = (): RemotePetCatalog => ({
    version: 1,
    models: [
      makeEntry('ootengu', '大天狗', '高天铁羽', validSha),
      makeEntry('shiranui', '不知火', '蝶步韶华', shiranuiSha),
    ],
  });

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mocks.isDesktop = true;
    backendState = createFreshBackendVolatileState();
    mocks.fetchRemotePetCatalog.mockImplementation(async () => {
      backendState.verifiedPetHashes.set('ootengu', validSha);
      backendState.verifiedPetHashes.set('shiranui', shiranuiSha);
      const catalog = buildCatalog();
      localStorage.setItem('zaiji-pet-remote-catalog-cache-v1', JSON.stringify(catalog));
      return catalog;
    });
    mocks.downloadPetModel.mockImplementation(async (input) => {
      if (backendState.verifiedPetHashes.get(input.modelId) !== input.sha256) {
        throw new Error('后端当次会话尚未缓存已验签模型哈希');
      }
      return {
        id: input.modelId,
        version: '1.2.0',
        sizeBytes: 8192,
        sha256: input.sha256,
        source: 'github-release',
        installedAt: '2026-12-28T00:00:00Z',
      };
    });
  });

  afterEach(() => {
    mocks.isDesktop = false;
  });

  it('缺 assetFile/version/sha256 自动验签补齐、并发下载共享同源验签、冷启动重验，且清空 repo 立即作废在途下载', async () => {
    mocks.fetchRemotePetCatalog.mockRejectedValueOnce(new Error('offline on boot'));
    const s1 = renderHook(() => usePetModels());
    await waitFor(() => expect(s1.result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.fetchRemotePetCatalog).toHaveBeenCalledTimes(1));
    expect(s1.result.current.error).toBe('');

    const findSkin = (hook: typeof s1, id: string) =>
      hook.result.current.entries
        .flatMap((e) => e.skins)
        .find((s) => s.id === id) as PetShikigamiSkin;
    const strip = (s: PetShikigamiSkin) => ({ ...s, sha256: '', assetFile: '', version: '' });

    await act(async () => {
      const [r1, r2] = await Promise.all([
        s1.result.current.downloadModel(strip(findSkin(s1, 'ootengu'))),
        s1.result.current.downloadModel(strip(findSkin(s1, 'shiranui'))),
      ]);
      expect(r1?.sha256).toBe(validSha);
      expect(r2?.sha256).toBe(shiranuiSha);
    });
    expect(mocks.fetchRemotePetCatalog).toHaveBeenCalledTimes(2);
    s1.unmount();

    const restarted = await simulateColdRestart({ backendState });
    expect(restarted.preservedLocalStorageKeys).toContain('zaiji-pet-remote-catalog-cache-v1');
    expect(backendState.verifiedPetHashes.size).toBe(0);

    let resolveInflight: ((cat: RemotePetCatalog) => void) | undefined;
    mocks.fetchRemotePetCatalog.mockImplementationOnce(
      () => new Promise<RemotePetCatalog>((res) => void (resolveInflight = res)),
    );
    mocks.downloadPetModel.mockClear();
    const s2 = renderHook(() => usePetModels());
    await waitFor(() => expect(s2.result.current.loading).toBe(false));
    const pendingDownload = s2.result.current.downloadModel(findSkin(s2, 'ootengu'));
    await act(async () => {
      await s2.result.current.saveSourceConfig({ repo: '', releaseTag: 'v1', mirrorPrefix: '' });
      resolveInflight?.(buildCatalog());
      expect(await pendingDownload).toBeNull();
    });
    expect(mocks.downloadPetModel).not.toHaveBeenCalled();
    s2.unmount();
  });

  it('parseRemotePetCatalog 兼容可选字段为 JSON null，拦截非法值并校验桌宠独立入口字风层叠', () => {
    const parsed = parseRemotePetCatalog({
      version: 1,
      kind: null,
      generatedAt: null,
      models: [
        {
          id: 'shiranui',
          hero: '不知火',
          skin: '蝶步韶华',
          assetFile: 'shiranui.zip',
          sizeBytes: null,
          sha256: validSha,
          modelFile: null,
          scale: null,
          yaw: null,
          floorOffset: null,
          portrait: null,
        },
        { id: 'ootengu', hero: '大天狗', skin: '高天铁羽', assetFile: 'ootengu.zip', scale: -1 },
      ],
    });
    expect(parsed.models).toHaveLength(1);
    expect(parsed.models[0]?.modelFile).toBeUndefined();
    expect(() => parseRemotePetCatalog({ version: 1, kind: 'wrong-kind', models: [] })).toThrow();

    const petEntry = readFileSync(resolve(__dirname, '../src/pet.tsx'), 'utf8');
    expect(petEntry.indexOf('@zaiji/ui/styles/fonts-onmyoji.css')).toBeGreaterThan(
      petEntry.indexOf('@zaiji/ui/styles/tokens-foundation.css'),
    );
    expect(petEntry.indexOf('@zaiji/ui/styles/base-reset.css')).toBeGreaterThan(
      petEntry.indexOf('@zaiji/ui/styles/fonts-onmyoji.css'),
    );
    expect(
      readFileSync(resolve(__dirname, '../src/features/desktop-pet/styles/pet-window.css'), 'utf8'),
    ).toContain('scrollbar-gutter: auto;');
  });
});
