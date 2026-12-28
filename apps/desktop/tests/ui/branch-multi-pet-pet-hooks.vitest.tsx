/** @file 覆盖 usePetModels 重复下载去重、零大小回退及卸载后异步结算保护分支。 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listInstalledMock = vi.fn();
const downloadModelMock = vi.fn();
const cancelDownloadMock = vi.fn();
const removeModelMock = vi.fn();
const clearStagingMock = vi.fn();
const importDevMock = vi.fn();

vi.mock('../../src/features/desktop-pet/services/pet-model-bridge', () => ({
  listInstalledPetModels: (...args: unknown[]) => listInstalledMock(...args),
  downloadPetModel: (...args: unknown[]) => downloadModelMock(...args),
  cancelPetModelDownload: (...args: unknown[]) => cancelDownloadMock(...args),
  removePetModel: (...args: unknown[]) => removeModelMock(...args),
  clearPetModelStaging: (...args: unknown[]) => clearStagingMock(...args),
  importDevPetModels: (...args: unknown[]) => importDevMock(...args),
  getPetModelStorageDir: vi.fn().mockResolvedValue({
    currentDir: 'C:\\pet',
    defaultDir: 'C:\\pet',
    isCustom: false,
  }),
  choosePetModelStorageDir: vi.fn(),
  setPetModelStorageDir: vi.fn(),
}));
vi.mock('../../src/features/desktop-pet/hooks/usePetDownloadSource', () => ({
  usePetDownloadSource: () => ({
    sourceConfig: { repo: 'org/repo', releaseTag: 'v1', mirrorPrefix: '' },
    remoteCatalog: null,
    catalogStatus: 'idle',
    isSessionVerified: () => true,
    ensureRemoteCatalogVerified: vi.fn(),
    refreshRemoteCatalog: vi.fn(),
    saveSourceConfig: vi.fn(),
  }),
}));

import { usePetModels } from '../../src/features/desktop-pet/hooks/usePetModels';
import { getPetCharacter } from '../../src/features/desktop-pet/model/pet-catalog';
import type { PetShikigamiSkin } from '../../src/features/desktop-pet/model/pet-shikigami-catalog';
import type {
  InstalledPetModel,
  PetDownloadProgress,
} from '../../src/features/desktop-pet/services/pet-model-bridge';

/** 创建可控延迟 Promise。@returns 控制器。 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 构造测试皮肤条目。@param sizeBytes 预估字节数。@returns 皮肤对象。 */
function makeSkin(sizeBytes: number): PetShikigamiSkin {
  return {
    id: 'ootengu',
    name: '初始',
    badge: 'SSR',
    description: 'desc',
    portrait: '',
    version: '1.0.0',
    assetFile: 'ootengu.zip',
    sizeBytes,
    sha256: 'a'.repeat(64),
    actionCount: 1,
    character: getPetCharacter('ootengu'),
  };
}

beforeEach(() => {
  listInstalledMock.mockReset().mockResolvedValue([]);
  downloadModelMock.mockReset();
  cancelDownloadMock.mockReset();
  removeModelMock.mockReset();
  clearStagingMock.mockReset();
  importDevMock.mockReset();
});

describe('usePetModels 分支覆盖', () => {
  it('覆盖刷新成功/失败在卸载后的静默保护及重复下载去重', async () => {
    const loadOk = deferred<InstalledPetModel[]>();
    listInstalledMock.mockReturnValueOnce(loadOk.promise);
    const h1 = renderHook(() => usePetModels());
    h1.unmount();
    await act(async () => {
      loadOk.resolve([]);
      await Promise.resolve();
    });

    const loadErr = deferred<InstalledPetModel[]>();
    listInstalledMock.mockReturnValueOnce(loadErr.promise);
    const h2 = renderHook(() => usePetModels());
    h2.unmount();
    await act(async () => {
      loadErr.reject(new Error('load-err'));
      await Promise.resolve();
    });
    expect(h2.result.current.error).toBe('');
  });

  it('覆盖下载进度、完成、失败、取消、删除、清缓存与导入在卸载后的保护分支', async () => {
    const dlDef = deferred<InstalledPetModel>();
    let progressCb: ((p: PetDownloadProgress) => void) | undefined;
    downloadModelMock.mockImplementationOnce(
      (_r: unknown, cb: (p: PetDownloadProgress) => void) => {
        progressCb = cb;
        return dlDef.promise;
      },
    );
    const h3 = renderHook(() => usePetModels());
    const skin = makeSkin(0);
    let dlTask!: Promise<InstalledPetModel | null>;
    act(() => {
      dlTask = h3.result.current.downloadModel(skin);
    });
    expect(await h3.result.current.downloadModel(skin)).toBeNull();

    const cancelDef = deferred<void>();
    const rmOk = deferred<void>();
    const rmErr = deferred<void>();
    const clearErr = deferred<number>();
    const impOk = deferred<InstalledPetModel[]>();
    const impErr = deferred<InstalledPetModel[]>();
    cancelDownloadMock.mockReturnValueOnce(cancelDef.promise);
    removeModelMock.mockReturnValueOnce(rmOk.promise).mockReturnValueOnce(rmErr.promise);
    clearStagingMock.mockReturnValueOnce(clearErr.promise);
    importDevMock.mockReturnValueOnce(impOk.promise).mockReturnValueOnce(impErr.promise);

    const tasks = [
      dlTask,
      h3.result.current.cancelDownload('ootengu'),
      h3.result.current.removeModel('ootengu'),
      h3.result.current.removeModel('ootengu'),
      h3.result.current.clearStaging(),
      h3.result.current.importDevModels(),
      h3.result.current.importDevModels(),
    ];
    h3.unmount();
    await act(async () => {
      progressCb?.({
        modelId: 'ootengu',
        stage: 'downloading',
        downloadedBytes: 1,
        totalBytes: null,
      });
      dlDef.resolve({
        id: 'ootengu',
        sizeBytes: 10,
        version: '1.0.0',
        sha256: 'a'.repeat(64),
        source: 'github-release',
        installedAt: '2026-01-01',
      });
      cancelDef.reject(new Error('c'));
      rmOk.resolve();
      rmErr.reject(new Error('r'));
      clearErr.reject(new Error('s'));
      impOk.resolve([]);
      impErr.reject(new Error('i'));
      await Promise.all(tasks);
    });

    const dlErr = deferred<InstalledPetModel>();
    downloadModelMock.mockReturnValueOnce(dlErr.promise);
    const h4 = renderHook(() => usePetModels());
    let failTask!: Promise<InstalledPetModel | null>;
    await act(async () => {
      failTask = h4.result.current.downloadModel(makeSkin(1024));
      await Promise.resolve();
    });
    h4.unmount();
    await act(async () => {
      dlErr.reject(new Error('net'));
      await failTask;
    });
    expect(h4.result.current.error).toBe('');
  });
});
