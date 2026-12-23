/** @file 读写桌宠下载源持久化配置，并负责拉取与离线缓存远程 `pet-catalog.json` 清单。 */
import { invoke } from '@tauri-apps/api/core';
import {
  persistClientSetting,
  readClientSetting,
} from '../../../shared/preferences/client-settings';
import {
  buildPetCatalogUrl,
  normalizePetDownloadSource,
  parsePetDownloadSource,
  PET_DOWNLOAD_SOURCE_KEY,
  serializePetDownloadSource,
  validatePetDownloadSourceInput,
  type PetDownloadSourceConfig,
} from '../model/pet-download-source';
import { parseRemotePetCatalog, type RemotePetCatalog } from '../model/pet-shikigami-catalog';
import { isPetDesktop } from './pet-bridge';

/** 远程清单的浏览器离线缓存键，仅作网络不可达时的降级展示，不进入独立配置文件。 */
const remoteCatalogCacheKey = 'zaiji-pet-remote-catalog-cache-v1';

/**
 * 读取已保存的桌宠模型下载源配置。
 * @returns 规范化的下载源配置。
 */
export function readPetDownloadSource(): PetDownloadSourceConfig {
  return parsePetDownloadSource(readClientSetting(PET_DOWNLOAD_SOURCE_KEY));
}

/**
 * 校验并持久化桌宠模型下载源配置。
 * @param next 用户填写的新下载源配置。
 * @returns 实际保存的规范化配置。
 */
export async function savePetDownloadSource(
  next: PetDownloadSourceConfig,
): Promise<PetDownloadSourceConfig> {
  const clean = normalizePetDownloadSource(next);
  const error = validatePetDownloadSourceInput(clean);
  if (error) throw new Error(error);
  await persistClientSetting(PET_DOWNLOAD_SOURCE_KEY, serializePetDownloadSource(clean));
  return clean;
}

/**
 * 读取上一次成功拉取并缓存在本地的远程清单。
 * @returns 缓存清单或 `null`。
 */
export function readCachedRemotePetCatalog(): RemotePetCatalog | null {
  try {
    const raw = localStorage.getItem(remoteCatalogCacheKey);
    if (!raw) return null;
    return parseRemotePetCatalog(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** 构造与浏览器 `fetch` 一致的取消异常，便于调用方统一按 `AbortError` 分支处理。 */
function createAbortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}

/**
 * 从配置的 GitHub Release（或镜像前缀）拉取 `pet-catalog.json` 清单并刷新本地缓存。
 * 桌面端经 Rust `fetch_remote_pet_catalog` 命令拉取，保持 WebView2 严格 `connect-src` CSP 并兼容自定义镜像。
 * @param source 当前下载源配置。
 * @param signal 可选取消信号。
 * @returns 已校验的远程模型清单。
 */
export async function fetchRemotePetCatalog(
  source: PetDownloadSourceConfig,
  signal?: AbortSignal,
): Promise<RemotePetCatalog> {
  /** url 经下载源配置拼装，未配置仓库时明确告知用户。 */
  const url = buildPetCatalogUrl(source);
  if (!url) throw new Error('请先在下载源设置中填写 GitHub 仓库（owner/repo）。');
  if (signal?.aborted) throw createAbortError();
  let rawJson: unknown;
  if (isPetDesktop()) {
    const rawText = await new Promise<string>((resolve, reject) => {
      const onAbort = () => reject(createAbortError());
      signal?.addEventListener('abort', onAbort, { once: true });
      invoke<string>('fetch_remote_pet_catalog', { url }).then(
        (text) => {
          signal?.removeEventListener('abort', onAbort);
          resolve(text);
        },
        (error: unknown) => {
          signal?.removeEventListener('abort', onAbort);
          reject(error instanceof Error ? error : new Error(String(error)));
        },
      );
    });
    if (signal?.aborted) throw createAbortError();
    rawJson = JSON.parse(rawText) as unknown;
  } else {
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!response.ok) throw new Error(`远程模型清单请求失败（HTTP ${response.status}）`);
    rawJson = (await response.json()) as unknown;
  }
  const parsed = parseRemotePetCatalog(rawJson);
  try {
    localStorage.setItem(remoteCatalogCacheKey, JSON.stringify(parsed));
  } catch {
    /* 浏览器配额不足时忽略缓存写入，不影响本次远端清单使用。 */
  }
  return parsed;
}
