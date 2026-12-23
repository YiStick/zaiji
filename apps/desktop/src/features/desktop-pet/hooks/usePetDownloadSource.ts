/** @file 管理桌宠远程模型下载源配置与 `pet-catalog.json` 清单同步状态。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PetDownloadSourceConfig } from '../model/pet-download-source';
import type { RemotePetCatalog } from '../model/pet-shikigami-catalog';
import {
  fetchRemotePetCatalog,
  readCachedRemotePetCatalog,
  readPetDownloadSource,
  savePetDownloadSource,
} from '../services/pet-catalog-service';

/** 远程清单同步状态。 */
export type RemoteCatalogStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * 维护下载源持久化配置与远程清单拉取状态，供 `usePetModels` 组合复用。
 * @param onError 错误上报回调。
 * @returns 下载源、远程清单及刷新保存方法。
 */
export function usePetDownloadSource(onError: (message: string) => void) {
  const [sourceConfig, setSourceConfig] = useState<PetDownloadSourceConfig>(() =>
    readPetDownloadSource(),
  );
  const [remoteCatalog, setRemoteCatalog] = useState<RemotePetCatalog | null>(() =>
    readCachedRemotePetCatalog(),
  );
  const [catalogStatus, setCatalogStatus] = useState<RemoteCatalogStatus>('idle');
  const mounted = useRef(true);
  const requestSeq = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refreshRemoteCatalog = useCallback(
    async (overrideSource?: PetDownloadSourceConfig): Promise<void> => {
      const seq = ++requestSeq.current;
      const target = overrideSource ?? sourceConfig;
      if (!target.repo.trim()) {
        setCatalogStatus('idle');
        return;
      }
      setCatalogStatus('loading');
      onError('');
      try {
        const fetched = await fetchRemotePetCatalog(target);
        if (mounted.current && requestSeq.current === seq) {
          setRemoteCatalog(fetched);
          setCatalogStatus('ready');
        }
      } catch (reason) {
        if (mounted.current && requestSeq.current === seq) {
          setCatalogStatus('error');
          onError(`拉取远程模型清单失败：${String(reason)}`);
        }
      }
    },
    [onError, sourceConfig],
  );

  const saveSourceConfig = useCallback(
    async (next: PetDownloadSourceConfig): Promise<boolean> => {
      onError('');
      try {
        const saved = await savePetDownloadSource(next);
        if (mounted.current) setSourceConfig(saved);
        if (saved.repo) void refreshRemoteCatalog(saved);
        return true;
      } catch (reason) {
        if (mounted.current) onError(`保存下载源失败：${String(reason)}`);
        return false;
      }
    },
    [onError, refreshRemoteCatalog],
  );

  return {
    sourceConfig,
    remoteCatalog,
    catalogStatus,
    refreshRemoteCatalog,
    saveSourceConfig,
  };
}
