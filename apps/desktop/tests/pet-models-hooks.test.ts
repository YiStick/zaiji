// @vitest-environment jsdom
/** @file 验证 usePetModels 与 usePetDownloadSource 的状态流转、进度更新及全部异常分支。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePetModels } from '../src/features/desktop-pet/hooks/usePetModels';
import type { PetShikigamiSkin } from '../src/features/desktop-pet/model/pet-shikigami-catalog';
import type { InstalledPetModel } from '../src/features/desktop-pet/services/pet-model-bridge';

const bridgeMocks = vi.hoisted(() => ({
  listInstalledPetModels: vi.fn<() => Promise<InstalledPetModel[]>>(),
  downloadPetModel: vi.fn(),
  cancelPetModelDownload: vi.fn<(id: string) => Promise<boolean>>(),
  removePetModel: vi.fn<(id: string) => Promise<void>>(),
  clearPetModelStaging: vi.fn<() => Promise<number>>(),
  importDevPetModels: vi.fn<() => Promise<InstalledPetModel[]>>(),
  fetchRemotePetCatalog: vi.fn(),
  savePetDownloadSource: vi.fn(),
}));

vi.mock('../src/features/desktop-pet/services/pet-model-bridge', () => ({
  listInstalledPetModels: bridgeMocks.listInstalledPetModels,
  downloadPetModel: bridgeMocks.downloadPetModel,
  cancelPetModelDownload: bridgeMocks.cancelPetModelDownload,
  removePetModel: bridgeMocks.removePetModel,
  clearPetModelStaging: bridgeMocks.clearPetModelStaging,
  importDevPetModels: bridgeMocks.importDevPetModels,
  getPetModelStorageDir: vi.fn(async () => null),
  choosePetModelStorageDir: vi.fn(async () => null),
  setPetModelStorageDir: vi.fn(),
}));

vi.mock('../src/features/desktop-pet/services/pet-catalog-service', async () => {
  const actual = await vi.importActual<
    typeof import('../src/features/desktop-pet/services/pet-catalog-service')
  >('../src/features/desktop-pet/services/pet-catalog-service');
  return {
    ...actual,
    fetchRemotePetCatalog: bridgeMocks.fetchRemotePetCatalog,
    savePetDownloadSource: bridgeMocks.savePetDownloadSource,
  };
});

/** 构造已安装模型样本。@param id 模型编号。@returns 安装记录。 */
function installedFixture(id = 'ootengu'): InstalledPetModel {
  return {
    id,
    version: '1.0.0',
    sizeBytes: 4096,
    sha256: 'a'.repeat(64),
    source: 'github-release',
    installedAt: '2026-11-27T00:00:00Z',
  };
}

describe('usePetModels 与 usePetDownloadSource 状态流转', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    bridgeMocks.listInstalledPetModels.mockResolvedValue([]);
    bridgeMocks.fetchRemotePetCatalog.mockResolvedValue({
      version: 1,
      models: [
        {
          id: 'ootengu',
          hero: '大天狗',
          skin: '高天铁羽',
          version: '1.1.0',
          assetFile: 'ootengu.zip',
          sizeBytes: 4096,
          sha256: 'a'.repeat(64),
        },
      ],
    });
    bridgeMocks.savePetDownloadSource.mockImplementation(async (cfg: unknown) => cfg);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('覆盖下载源保存、远程清单同步、按需下载进度、取消、删除、清暂存与开发导入成功路径', async () => {
    const { result } = renderHook(() => usePetModels());
    await waitFor(() => expect(result.current.loading).toBe(false));

    const firstSkin = result.current.entries.find((e) => e.hasModel)?.skins[0] as PetShikigamiSkin;
    expect(result.current.sourceConfig.repo).toBe('YiStick/zaiji');
    await act(async () => {
      const empty = { repo: '', releaseTag: 'pet-models-v1', mirrorPrefix: '' };
      expect(await result.current.saveSourceConfig(empty)).toBe(true);
    });
    await act(async () => {
      expect(await result.current.downloadModel(firstSkin)).toBeNull();
      await result.current.refreshRemoteCatalog();
    });
    expect(result.current.error).toContain('GitHub 仓库');
    expect(result.current.catalogStatus).toBe('idle');

    await act(async () => {
      const ok = await result.current.saveSourceConfig({
        repo: 'zaiji/models',
        releaseTag: 'pet-models-v1',
        mirrorPrefix: '',
      });
      expect(ok).toBe(true);
    });
    await waitFor(() => expect(result.current.catalogStatus).toBe('ready'));
    const unverifiedSkin = result.current.entries
      .flatMap((e) => e.skins)
      .find((s) => s.id !== firstSkin.id) as PetShikigamiSkin;
    await act(async () => {
      expect(await result.current.downloadModel({ ...unverifiedSkin, sha256: '' })).toBeNull();
    });
    expect(result.current.error).toContain('校验值');
    const installed = installedFixture(firstSkin.id);
    bridgeMocks.downloadPetModel.mockImplementationOnce(async (_input, onProgress) => {
      onProgress?.({
        modelId: firstSkin.id,
        stage: 'downloading',
        downloadedBytes: 2048,
        totalBytes: 4096,
      });
      return installed;
    });
    await act(async () => {
      const done = await result.current.downloadModel({ ...firstSkin, sha256: 'a'.repeat(64) });
      expect(done?.id).toBe(firstSkin.id);
    });
    expect(result.current.totalInstalledBytes).toBe(4096);

    bridgeMocks.cancelPetModelDownload.mockResolvedValueOnce(true);
    bridgeMocks.clearPetModelStaging.mockResolvedValueOnce(512);
    bridgeMocks.removePetModel.mockResolvedValueOnce(undefined);
    bridgeMocks.importDevPetModels.mockResolvedValueOnce([installedFixture('shiranui')]);
    await act(async () => {
      await result.current.cancelDownload(firstSkin.id);
      expect(await result.current.clearStaging()).toBe(512);
      expect(await result.current.removeModel(firstSkin.id)).toBe(true);
      expect(await result.current.importDevModels()).toHaveLength(1);
      result.current.dismissError();
    });
    expect(result.current.installedMap.shiranui?.id).toBe('shiranui');
    expect(result.current.error).toBe('');
  });

  it('覆盖初始化失败、保存源失败、远端拉取失败、下载/取消/删除/清暂存/导入异常反馈', async () => {
    bridgeMocks.listInstalledPetModels.mockRejectedValueOnce(new Error('disk fail'));
    const { result } = renderHook(() => usePetModels());
    await waitFor(() => expect(result.current.error).toContain('读取已安装模型失败'));

    bridgeMocks.savePetDownloadSource.mockRejectedValueOnce(new Error('bad repo'));
    await act(async () => {
      expect(
        await result.current.saveSourceConfig({ repo: 'bad', releaseTag: 'v1', mirrorPrefix: '' }),
      ).toBe(false);
    });
    expect(result.current.error).toContain('保存下载源失败');

    bridgeMocks.fetchRemotePetCatalog.mockRejectedValueOnce(new Error('503'));
    await act(async () => {
      await result.current.refreshRemoteCatalog({
        repo: 'zaiji/models',
        releaseTag: 'v1',
        mirrorPrefix: '',
      });
    });
    expect(result.current.catalogStatus).toBe('error');

    bridgeMocks.savePetDownloadSource.mockResolvedValueOnce({
      repo: 'zaiji/models',
      releaseTag: 'v1',
      mirrorPrefix: '',
    });
    bridgeMocks.fetchRemotePetCatalog.mockResolvedValueOnce({ version: 1, models: [] });
    await act(async () => {
      await result.current.saveSourceConfig({
        repo: 'zaiji/models',
        releaseTag: 'v1',
        mirrorPrefix: '',
      });
    });
    const skin = result.current.entries.find((e) => e.hasModel)?.skins[0] as PetShikigamiSkin;
    bridgeMocks.downloadPetModel.mockRejectedValueOnce(new Error('timeout'));
    bridgeMocks.cancelPetModelDownload.mockRejectedValueOnce(new Error('cancel err'));
    bridgeMocks.removePetModel.mockRejectedValueOnce(new Error('rm err'));
    bridgeMocks.clearPetModelStaging.mockRejectedValueOnce(new Error('staging err'));
    bridgeMocks.importDevPetModels.mockRejectedValueOnce(new Error('import err'));

    await act(async () => {
      expect(await result.current.downloadModel({ ...skin, sha256: 'a'.repeat(64) })).toBeNull();
      await result.current.cancelDownload(skin.id);
      expect(await result.current.removeModel(skin.id)).toBe(false);
      expect(await result.current.clearStaging()).toBeNull();
      expect(await result.current.importDevModels()).toEqual([]);
    });
    expect(result.current.error).toContain('本地导入模型失败');
  });
});
