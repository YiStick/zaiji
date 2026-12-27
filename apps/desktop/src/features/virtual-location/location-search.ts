/** @file 虚拟定位的地点搜索：识别粘贴的“纬度, 经度”，桌面端经原生命令代理检索，网页预览保留回退。 */
import { invoke } from '@tauri-apps/api/core';
import { getClientCategoryLogger } from '../../shared/logging/client-logger';

/** 一个已确定的位置，坐标为 WGS84 十进制度数。 */
export interface Place {
  /** 展示名称，取自查询结果的首段或用户粘贴的坐标文本。 */
  readonly name: string;
  /** 纬度，范围 -90 到 90。 */
  readonly lat: number;
  /** 经度，范围 -180 到 180。 */
  readonly lng: number;
}

/** 仅用于非桌面网页预览的 Nominatim 公共查询回退地址；桌面客户端统一走 Rust 原生节流代理。 */
const WEB_FALLBACK_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
/** 单次查询等待上限，单位毫秒，超时按失败处理。 */
const SEARCH_TIMEOUT_MS = 10_000;

function hasTauriRuntime(): boolean {
  return typeof window !== 'undefined' && Object.hasOwn(window, '__TAURI_INTERNALS__');
}

/** 判断坐标是否在地球范围内且为有限数字。 */
export function validCoordinate(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  );
}

/**
 * 识别“29.65, 106.47”“29.65 106.47”等文本，纬度在前。
 * @param text 搜索框内容。
 * @returns 有效坐标；不是坐标或越界时返回空值，交给名称搜索处理。
 */
export function parseCoordinateText(text: string): Place | null {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*[,，\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(text);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  return validCoordinate(lat, lng) ? { name: `${lat}, ${lng}`, lat, lng } : null;
}

/** Nominatim 返回的单条结果，坐标为字符串。 */
interface SearchRow {
  readonly lat: string;
  readonly lon: string;
  readonly display_name?: string;
}

/**
 * 按名称查询地点：桌面客户端经 Rust `search_location_place` 受控代理（遵循节流、代理与 User-Agent 规范）；
 * 非 Tauri 网页预览或离线测试保留受控 `fetch` 回退。
 * @param query 城市、地标或地址。
 * @returns 第一条结果；没有结果返回空值。网络失败或超时抛出中文错误。
 */
export async function searchPlace(query: string): Promise<Place | null> {
  const trimmed = query.trim();
  if (!trimmed) return null;

  if (hasTauriRuntime()) {
    try {
      const place = await invoke<Place | null>('search_location_place', { query: trimmed });
      if (!place || !validCoordinate(place.lat, place.lng)) return null;
      const cleanName =
        typeof place.name === 'string' && place.name.trim() ? place.name.trim() : trimmed;
      return { name: cleanName, lat: place.lat, lng: place.lng };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      getClientCategoryLogger('network').warn('虚拟定位原生代理地点搜索失败', {
        context: { reason: detail },
      });
      throw new Error('地点搜索失败，请检查网络后重试，或直接粘贴“纬度, 经度”。');
    }
  }

  const url = `${WEB_FALLBACK_SEARCH_URL}?format=jsonv2&limit=1&accept-language=zh-CN&q=${encodeURIComponent(trimmed)}`;
  let rows: SearchRow[];
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
    if (!response.ok) throw new Error(String(response.status));
    rows = (await response.json()) as SearchRow[];
  } catch (error) {
    getClientCategoryLogger('network').warn('虚拟定位 Nominatim 地点搜索失败', {
      context: { reason: error instanceof Error ? error.message : String(error) },
    });
    throw new Error('地点搜索失败，请检查网络后重试，或直接粘贴“纬度, 经度”。');
  }
  const row = rows[0];
  if (!row) return null;
  const lat = Number(row.lat);
  const lng = Number(row.lon);
  if (!validCoordinate(lat, lng)) return null;
  return { name: row.display_name?.split(',')[0]?.trim() || trimmed, lat, lng };
}
