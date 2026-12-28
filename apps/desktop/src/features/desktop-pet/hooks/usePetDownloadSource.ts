/** @file 管理桌宠远程模型下载源配置、冷启动静默预热与当次会话已验签 `pet-catalog` 同步状态。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PetDownloadSourceConfig } from '../model/pet-download-source';
import type { RemotePetCatalog } from '../model/pet-shikigami-catalog';
import { isPetDesktop } from '../services/pet-bridge';
import {
  fetchRemotePetCatalog,
  readCachedRemotePetCatalog,
  readPetDownloadSource,
  savePetDownloadSource,
} from '../services/pet-catalog-service';

/** 远程清单同步状态。 */
export type RemoteCatalogStatus = 'idle' | 'loading' | 'ready' | 'error';

/** 在途远程清单同步任务记录，支持同源并发下载共享同一验签请求并在主动下载时升级错误提示。 */
interface InflightCatalogSync {
  /** 规范化后的源指纹键。 */
  readonly key: string;
  /** 发起请求时的单调序号。 */
  readonly seq: number;
  /** 是否已被用户主动下载操作升级为需显式报错。 */
  escalated: boolean;
  /** 共享的清单拉取与验签 Promise。 */
  promise: Promise<RemotePetCatalog | null>;
}

/** 生成下载源三元组唯一指纹，用于判断当次会话是否已完成对应源的 Ed25519 验签。@param cfg 下载源配置。@returns 指纹键。 */
function buildSourceKey(cfg: PetDownloadSourceConfig): string {
  return `${cfg.repo.trim()}|${cfg.releaseTag.trim()}|${cfg.mirrorPrefix.trim()}`;
}

/** 维护下载源持久化配置、桌面端冷启动静默预热与按需验签拉取状态。@param onError 错误回调。@returns 源状态与操作。 */
export function usePetDownloadSource(onError: (message: string) => void) {
  const [sourceConfig, setSourceConfig] = useState<PetDownloadSourceConfig>(readPetDownloadSource);
  const [remoteCatalog, setRemoteCatalog] = useState<RemotePetCatalog | null>(
    readCachedRemotePetCatalog,
  );
  const [catalogStatus, setCatalogStatus] = useState<RemoteCatalogStatus>('idle');
  const sourceConfigRef = useRef(sourceConfig);
  sourceConfigRef.current = sourceConfig;
  const remoteCatalogRef = useRef(remoteCatalog);
  remoteCatalogRef.current = remoteCatalog;
  const mounted = useRef(true);
  const prewarmed = useRef(false);
  const requestSeq = useRef(0);
  const verifiedSourceKey = useRef<string | null>(null);
  const inflightRef = useRef<InflightCatalogSync | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** 拉取并验签远程清单，返回当前仍有效的清单对象；已被新序号作废或已卸载时严格返回 `null`。 */
  const syncRemoteCatalog = useCallback(
    async (
      overrideSource?: PetDownloadSourceConfig,
      options?: { readonly silent?: boolean },
    ): Promise<RemotePetCatalog | null> => {
      if (!mounted.current) return null;
      const seq = ++requestSeq.current;
      const target = overrideSource ?? sourceConfigRef.current;
      const silent = options?.silent === true;
      if (!target.repo.trim()) {
        inflightRef.current = null;
        verifiedSourceKey.current = null;
        setCatalogStatus('idle');
        return null;
      }
      const key = buildSourceKey(target);
      if (!silent) {
        setCatalogStatus('loading');
        onError('');
      } else {
        setCatalogStatus((prev) => (prev === 'ready' ? prev : 'loading'));
      }
      const entry: InflightCatalogSync = {
        key,
        seq,
        escalated: !silent,
        promise: Promise.resolve(null),
      };
      entry.promise = fetchRemotePetCatalog(target).then(
        (fetched) => {
          if (!mounted.current || requestSeq.current !== seq) return null;
          verifiedSourceKey.current = key;
          remoteCatalogRef.current = fetched;
          setRemoteCatalog(fetched);
          setCatalogStatus('ready');
          return fetched;
        },
        (reason: unknown) => {
          if (mounted.current && requestSeq.current === seq) {
            verifiedSourceKey.current = null;
            if (!entry.escalated) setCatalogStatus('idle');
            else {
              setCatalogStatus('error');
              onError(`拉取远程模型清单失败：${String(reason)}`);
            }
          }
          return null;
        },
      );
      inflightRef.current = entry;
      const result = await entry.promise;
      if (inflightRef.current === entry) inflightRef.current = null;
      return result;
    },
    [onError],
  );

  /** 主动刷新远程模型清单并更新界面同步状态。 */
  const refreshRemoteCatalog = useCallback(
    async (overrideSource?: PetDownloadSourceConfig): Promise<void> => {
      await syncRemoteCatalog(overrideSource);
    },
    [syncRemoteCatalog],
  );

  useEffect(() => {
    if (prewarmed.current) return;
    prewarmed.current = true;
    if (isPetDesktop() && sourceConfigRef.current.repo.trim()) {
      void syncRemoteCatalog(sourceConfigRef.current, { silent: true });
    }
  }, [syncRemoteCatalog]);

  /** 检查当前进程会话内后端是否已完成指定下载源（缺省为当前活动源）的签名清单核验。 */
  const isSessionVerified = useCallback((target?: PetDownloadSourceConfig): boolean => {
    const active = sourceConfigRef.current;
    const cfg = target ?? active;
    const key = buildSourceKey(cfg);
    return (
      Boolean(cfg.repo.trim()) &&
      key === buildSourceKey(active) &&
      verifiedSourceKey.current === key &&
      remoteCatalogRef.current !== null
    );
  }, []);

  /** 确保当次进程会话已完成远程清单验签；同源在途请求直接复用共享 Promise，不互相踩踏作废。 */
  const ensureRemoteCatalogVerified = useCallback(
    async (target?: PetDownloadSourceConfig): Promise<RemotePetCatalog | null> => {
      if (!mounted.current) return null;
      const active = sourceConfigRef.current;
      const cfg = target ?? active;
      const key = buildSourceKey(cfg);
      if (!cfg.repo.trim() || key !== buildSourceKey(active)) return null;
      if (isSessionVerified(cfg)) return remoteCatalogRef.current;
      const current = inflightRef.current;
      if (current && current.key === key && current.seq === requestSeq.current) {
        current.escalated = true;
        onError('');
        return current.promise;
      }
      return syncRemoteCatalog(cfg, { silent: false });
    },
    [isSessionVerified, onError, syncRemoteCatalog],
  );

  /** 持久化保存新的下载源配置，原子失效旧验签态与在途请求，且仅在挂载态同步刷新。 */
  const saveSourceConfig = useCallback(
    async (next: PetDownloadSourceConfig): Promise<boolean> => {
      onError('');
      try {
        const saved = await savePetDownloadSource(next);
        ++requestSeq.current;
        inflightRef.current = null;
        verifiedSourceKey.current = null;
        sourceConfigRef.current = saved;
        if (mounted.current) {
          setSourceConfig(saved);
          void refreshRemoteCatalog(saved);
        }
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
    isSessionVerified,
    ensureRemoteCatalogVerified,
    refreshRemoteCatalog,
    saveSourceConfig,
  };
}
