/** @file 聚合全式神图鉴、本机已安装 3D 模型、按需下载进度与下载源配置的核心状态 Hook。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PetModelManifestItem } from '../model/pet-catalog';
import { buildGitHubReleaseAssetUrl } from '../model/pet-download-source';
import {
  buildPetShikigamiCatalog,
  type PetShikigamiEntry,
  type PetShikigamiSkin,
} from '../model/pet-shikigami-catalog';
import {
  cancelPetModelDownload,
  clearPetModelStaging,
  downloadPetModel,
  importDevPetModels,
  listInstalledPetModels,
  removePetModel,
  type InstalledPetModel,
  type PetDownloadProgress,
} from '../services/pet-model-bridge';
import { usePetDownloadSource, type RemoteCatalogStatus } from './usePetDownloadSource';
import { usePetStorageDir } from './usePetStorageDir';

export type { RemoteCatalogStatus };

/**
 * 统一管理桌宠模型图鉴、已下载状态、下载进度、磁盘空间统计与远程源配置。
 * @returns 图鉴列表、已安装映射、下载控制及存储维护操作。
 */
export function usePetModels() {
  const [installed, setInstalled] = useState<InstalledPetModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const [downloadingMap, setDownloadingMap] = useState<Record<string, PetDownloadProgress>>({});
  /** activeDownloads 阻止同一模型被重复触发并发下载；refreshSeq 拦截乱序的已安装列表回包。 */
  const activeDownloads = useRef(new Set<string>());
  const refreshSeq = useRef(0);
  const mounted = useRef(true);
  const sourceState = usePetDownloadSource(setError);

  const refreshInstalled = useCallback(async (): Promise<void> => {
    const seq = ++refreshSeq.current;
    setLoading(true);
    try {
      const list = await listInstalledPetModels();
      if (mounted.current && seq === refreshSeq.current) setInstalled(list);
    } catch (reason) {
      if (mounted.current && seq === refreshSeq.current) {
        setError(`读取已安装模型失败：${String(reason)}`);
      }
    } finally {
      if (mounted.current && seq === refreshSeq.current) setLoading(false);
    }
  }, []);

  const storageState = usePetStorageDir(setError, refreshInstalled);
  useEffect(() => {
    mounted.current = true;
    void refreshInstalled();
    return () => {
      mounted.current = false;
    };
  }, [refreshInstalled]);

  const downloadModel = useCallback(
    async (skin: PetShikigamiSkin): Promise<InstalledPetModel | null> => {
      if (activeDownloads.current.has(skin.id)) return null;
      const url = buildGitHubReleaseAssetUrl(sourceState.sourceConfig, skin.assetFile);
      if (!url) {
        setError('请先在下载源设置中配置 GitHub 仓库，或使用开发模式本地导入。');
        return null;
      }
      if (!/^[a-f0-9]{64}$/i.test(skin.sha256)) {
        setError('尚未同步远程模型清单校验值，请先刷新远程清单或使用开发模式本地导入。');
        return null;
      }
      activeDownloads.current.add(skin.id);
      setError('');
      setDownloadingMap((prev) => ({
        ...prev,
        [skin.id]: {
          modelId: skin.id,
          stage: 'downloading',
          downloadedBytes: 0,
          totalBytes: skin.sizeBytes > 0 ? skin.sizeBytes : null,
        },
      }));
      try {
        const result = await downloadPetModel(
          { modelId: skin.id, url, sha256: skin.sha256, version: skin.version },
          (progress) => {
            if (mounted.current) setDownloadingMap((prev) => ({ ...prev, [skin.id]: progress }));
          },
        );
        if (mounted.current) {
          setInstalled((prev) => [...prev.filter((item) => item.id !== result.id), result]);
        }
        return result;
      } catch (reason) {
        if (mounted.current) setError(`下载 ${skin.character.hero} 失败：${String(reason)}`);
        return null;
      } finally {
        activeDownloads.current.delete(skin.id);
        if (mounted.current) {
          setDownloadingMap((prev) => {
            const next = { ...prev };
            delete next[skin.id];
            return next;
          });
        }
      }
    },
    [sourceState.sourceConfig],
  );

  const cancelDownload = useCallback(async (modelId: string): Promise<void> => {
    await cancelPetModelDownload(modelId).catch((reason) => {
      if (mounted.current) setError(`取消下载失败：${String(reason)}`);
    });
  }, []);
  const removeModel = useCallback(async (modelId: string): Promise<boolean> => {
    setError('');
    try {
      await removePetModel(modelId);
      if (mounted.current) setInstalled((prev) => prev.filter((item) => item.id !== modelId));
      return true;
    } catch (reason) {
      if (mounted.current) setError(`删除模型失败：${String(reason)}`);
      return false;
    }
  }, []);
  const clearStaging = useCallback(async (): Promise<number | null> => {
    setError('');
    return clearPetModelStaging().catch((reason) => {
      if (mounted.current) setError(`清理临时缓存失败：${String(reason)}`);
      return null;
    });
  }, []);

  const importDevModels = useCallback(async (): Promise<InstalledPetModel[]> => {
    setImporting(true);
    setError('');
    try {
      const list = await importDevPetModels();
      if (mounted.current) setInstalled(list);
      return list;
    } catch (reason) {
      if (mounted.current) setError(`本地导入模型失败：${String(reason)}`);
      return [];
    } finally {
      if (mounted.current) setImporting(false);
    }
  }, []);

  const entries: PetShikigamiEntry[] = useMemo(
    () => buildPetShikigamiCatalog(sourceState.remoteCatalog),
    [sourceState.remoteCatalog],
  );
  const installedMap = useMemo<Record<string, InstalledPetModel>>(
    () => Object.fromEntries(installed.map((item) => [item.id, item])),
    [installed],
  );
  const manifestMap = useMemo<Record<string, PetModelManifestItem>>(
    () =>
      Object.fromEntries((sourceState.remoteCatalog?.models ?? []).map((item) => [item.id, item])),
    [sourceState.remoteCatalog],
  );
  const totalInstalledBytes = useMemo(
    () => installed.reduce((sum, item) => sum + item.sizeBytes, 0),
    [installed],
  );

  return {
    entries,
    installed,
    installedMap,
    manifestMap,
    totalInstalledBytes,
    downloadingMap,
    loading,
    importing,
    catalogStatus: sourceState.catalogStatus,
    error,
    sourceConfig: sourceState.sourceConfig,
    remoteCatalog: sourceState.remoteCatalog,
    ...storageState,
    refreshInstalled,
    refreshRemoteCatalog: sourceState.refreshRemoteCatalog,
    saveSourceConfig: sourceState.saveSourceConfig,
    downloadModel,
    cancelDownload,
    removeModel,
    clearStaging,
    importDevModels,
    dismissError: () => setError(''),
  };
}
