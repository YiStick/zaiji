/** @file 聚合周三官网公告中的动态 LBS 活动（状态分类、置顶与时间倒排、去重）及两级地标/地理编码定位。 */
import { beijingDay } from '../../shared/time/beijing-date';
import type { OfficialNotice } from '../workbench/official-notices';
import { lookupLbsLandmark } from './lbs-landmarks';
import { searchPlace, validCoordinate, type Place } from './location-search';

/** 地理编码解析成功后的本地坐标缓存键（仅存公共地标坐标，不含个人数据）。 */
export const LBS_COORDS_CACHE_KEY = 'zaiji.virtual-location.lbs-coords.v1';
const MAX_CACHED_COORDS = 64;

/** LBS 活动相对北京自然日的当期状态。 */
export type LbsEventStatus = 'active' | 'upcoming' | 'ended';

/** 单个可定位的 LBS 活动地点。 */
export interface DynamicLbsSpot {
  readonly name: string;
  readonly coords: { readonly lat: number; readonly lng: number } | null;
}

/** 面向虚拟定位页展示的动态 LBS 活动条目。 */
export interface DynamicLbsItem {
  readonly id: string;
  readonly title: string;
  readonly start: string;
  readonly end?: string;
  readonly maintenance: string;
  readonly status: LbsEventStatus;
  readonly spots: readonly DynamicLbsSpot[];
  readonly detail?: string;
  readonly noticeUrl: string;
}

type CoordsCache = Map<string, { lat: number; lng: number }>;

const FORBIDDEN_CACHE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function readCoordsCache(): CoordsCache {
  const valid: CoordsCache = new Map();
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LBS_COORDS_CACHE_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return valid;
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      if (FORBIDDEN_CACHE_KEYS.has(key)) continue;
      if (
        typeof value === 'object' &&
        value !== null &&
        'lat' in value &&
        'lng' in value &&
        typeof value.lat === 'number' &&
        typeof value.lng === 'number' &&
        validCoordinate(value.lat, value.lng)
      ) {
        valid.set(key, { lat: value.lat, lng: value.lng });
      }
    }
    return valid;
  } catch {
    return valid;
  }
}

function writeCoordCache(name: string, coords: { lat: number; lng: number }): void {
  if (FORBIDDEN_CACHE_KEYS.has(name)) return;
  try {
    const next = readCoordsCache();
    next.delete(name);
    next.set(name, coords);
    if (next.size > MAX_CACHED_COORDS) {
      const staleCount = next.size - MAX_CACHED_COORDS;
      let removed = 0;
      for (const staleKey of next.keys()) {
        next.delete(staleKey);
        removed += 1;
        if (removed >= staleCount) break;
      }
    }
    localStorage.setItem(LBS_COORDS_CACHE_KEY, JSON.stringify(Object.fromEntries(next)));
  } catch {
    // 浏览器存储不可用时跳过持久化，不影响当前定位。
  }
}

function classifyStatus(start: string, end: string | undefined, today: string): LbsEventStatus {
  if (today < start) return 'upcoming';
  const effectiveEnd = end ?? start;
  return today <= effectiveEnd ? 'active' : 'ended';
}

const STATUS_ORDER: Readonly<Record<LbsEventStatus, number>> = {
  active: 0,
  upcoming: 1,
  ended: 2,
};

/**
 * 从多期官网维护公告生成动态 LBS 活动列表：
 * 按 `active` > `upcoming` > `ended` 置顶，同状态内严格按开始日期/维护日期倒排并自动去重，
 * 同步用内置展馆库与本地地理编码缓存预填坐标。
 * @param notices 已同步的官网公告列表。
 * @param today 北京自然日（YYYY-MM-DD），默认取当前北京时间。
 * @returns 排序后的动态 LBS 条目数组。
 */
export function buildDynamicLbsItems(
  notices: readonly OfficialNotice[],
  today = beijingDay(Date.now()),
): readonly DynamicLbsItem[] {
  const cache = readCoordsCache();
  const sortedNotices = [...notices].sort(
    (a, b) => b.maintenance.localeCompare(a.maintenance) || b.published.localeCompare(a.published),
  );
  const byKey = new Map<string, DynamicLbsItem>();

  for (const notice of sortedNotices) {
    for (const event of notice.lbsEvents ?? []) {
      const id = `${event.title.replace(/\s+/g, '')}|${event.start}`;
      if (byKey.has(id)) continue;
      const spots: DynamicLbsSpot[] = event.locations.map((name) => ({
        name,
        coords: lookupLbsLandmark(name) ?? cache.get(name) ?? null,
      }));
      byKey.set(id, {
        id,
        title: event.title,
        start: event.start,
        ...(event.end ? { end: event.end } : {}),
        maintenance: notice.maintenance,
        status: classifyStatus(event.start, event.end, today),
        spots,
        ...(event.detail ? { detail: event.detail } : {}),
        noticeUrl: notice.url,
      });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const statusDiff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (statusDiff !== 0) return statusDiff;
    const startDiff = b.start.localeCompare(a.start);
    if (startDiff !== 0) return startDiff;
    const maintDiff = b.maintenance.localeCompare(a.maintenance);
    if (maintDiff !== 0) return maintDiff;
    return a.title.localeCompare(b.title);
  });
}

/**
 * 两级解析 LBS 活动地点坐标：先查内置高频展馆/地标库，再查本地地理编码缓存，
 * 未命中时调用 OpenStreetMap Nominatim 搜索并缓存结果；解析失败或网络异常返回 null（绝不编造假坐标）。
 * @param name 地点名称。
 * @returns 校验通过的 Place 或 null。
 */
export async function resolveLbsSpot(name: string): Promise<Place | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const landmark = lookupLbsLandmark(trimmed);
  if (landmark) return { name: trimmed, lat: landmark.lat, lng: landmark.lng };
  const cached = readCoordsCache().get(trimmed);
  if (cached) return { name: trimmed, lat: cached.lat, lng: cached.lng };
  try {
    const found = await searchPlace(trimmed);
    if (!found || !validCoordinate(found.lat, found.lng)) return null;
    writeCoordCache(trimmed, { lat: found.lat, lng: found.lng });
    return { name: trimmed, lat: found.lat, lng: found.lng };
  } catch {
    return null;
  }
}
