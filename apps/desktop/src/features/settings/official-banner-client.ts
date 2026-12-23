/** @file 官网多版本绘卷库前端契约、离线保底清单与 Tauri 命令封装。 */
import { invoke } from '@tauri-apps/api/core';

/** 本地官网绘卷条目契约。 */
export interface OfficialBannerEntry {
  readonly id: string;
  readonly title: string;
  readonly fetchedAt: string;
  readonly builtin: boolean;
}

/** 官网绘卷清单 DTO。 */
export interface OfficialBannerManifestDto {
  readonly activeId: string;
  readonly items: readonly OfficialBannerEntry[];
}

/** 离线与网页环境内置保底绘卷清单。 */
export const FALLBACK_BANNER_MANIFEST: OfficialBannerManifestDto = {
  activeId: 'builtin-courtyard-v1',
  items: [
    {
      id: 'builtin-courtyard-v1',
      title: '平安月夜庭院（内置保底）',
      fetchedAt: '2026-01-01',
      builtin: true,
    },
  ],
};

/** 严格按 unknown 解析原生返回的绘卷清单。 */
export function parseOfficialBannerManifest(raw: unknown): OfficialBannerManifestDto {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return FALLBACK_BANNER_MANIFEST;
  const r = raw as Record<string, unknown>;
  if (typeof r.activeId !== 'string' || !Array.isArray(r.items)) return FALLBACK_BANNER_MANIFEST;
  return {
    activeId: r.activeId,
    items: r.items.filter(
      (item): item is OfficialBannerEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as { id?: unknown }).id === 'string',
    ),
  };
}

/** 查询当前是否为 Tauri 桌面运行时。 */
export function hasTauriBannerBridge(): boolean {
  return typeof window !== 'undefined' && Object.hasOwn(window, '__TAURI_INTERNALS__');
}

/** 读取本地已缓存的多版本绘卷清单。 */
export async function fetchBannerManifest(): Promise<OfficialBannerManifestDto> {
  if (!hasTauriBannerBridge()) return FALLBACK_BANNER_MANIFEST;
  return parseOfficialBannerManifest(await invoke<unknown>('list_official_banners'));
}

/** 触发官网首屏绘卷检查与去重下载。 */
export async function syncBannerManifest(force: boolean): Promise<OfficialBannerManifestDto> {
  return parseOfficialBannerManifest(await invoke<unknown>('sync_official_banner', { force }));
}

/** 切换激活绘卷或清理非激活历史绘卷。 */
export async function mutateBannerManifest(
  cmd: 'set_active_official_banner' | 'remove_cached_banner',
  bannerId: string,
): Promise<OfficialBannerManifestDto> {
  return parseOfficialBannerManifest(await invoke<unknown>(cmd, { bannerId }));
}
