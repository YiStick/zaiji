/** @file 虚拟定位的地点搜索：识别粘贴的“纬度, 经度”，或用 OpenStreetMap Nominatim 按名称查询。 */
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

/** Nominatim 公共查询地址；仅在用户点击搜索时调用，每次只取一条结果。 */
const SEARCH_URL = 'https://nominatim.openstreetmap.org/search';
/** 单次查询等待上限，单位毫秒，超时按失败处理。 */
const SEARCH_TIMEOUT_MS = 10_000;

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
 * 按名称查询地点。
 * @param query 城市、地标或地址。
 * @returns 第一条结果；没有结果返回空值。网络失败或超时抛出中文错误。
 */
export async function searchPlace(query: string): Promise<Place | null> {
  const url = `${SEARCH_URL}?format=jsonv2&limit=1&accept-language=zh-CN&q=${encodeURIComponent(query)}`;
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
  return { name: row.display_name?.split(',')[0]?.trim() || query, lat, lng };
}
