/** @file 通过原生命令同步官方图鉴范围，共享请求与最近一次有效缓存。 */
import { invoke, isTauri } from '@tauri-apps/api/core';
import {
  bundledProfileCollectionIds,
  parseProfileCollectionIds,
} from '../model/profile-collection-roster';

/** 版本化缓存只保存公开式神编号，成功后有效 24 小时，失败后等待 15 分钟再试。 */
const CACHE_KEY = 'zaiji.profile-collection-roster.v1';
const FRESH_FOR_MS = 24 * 60 * 60 * 1000;
const RETRY_DELAY_MS = 15 * 60 * 1000;

/** 已验证的公共名单及对应缓存时间。 */
interface CachedRoster {
  /** 非联动式神的类型编号。 */
  ids: ReadonlySet<string>;
  /** 同步成功的 Unix 时间戳，单位毫秒。 */
  fetchedAt: number;
}

/** cached 为空时表示已尝试恢复，pending 复用同一请求，retryAt 为单调时钟重试时间。 */
let cached: CachedRoster | null | undefined;
let pending: Promise<ReadonlySet<string>> | undefined;
let retryAt = 0;

/** 读取并校验已有缓存。@returns 可继续使用的公开名单，读取失败或无效时为空。 */
function restoreCachedRoster(): CachedRoster | null {
  try {
    /** stored 是缓存原文，value 是未校验的数据。 */
    const stored = localStorage.getItem(CACHE_KEY);
    if (stored === null) return null;
    const value: unknown = JSON.parse(stored);
    if (
      typeof value !== 'object' ||
      value === null ||
      !('ids' in value) ||
      !('fetchedAt' in value) ||
      typeof value.fetchedAt !== 'number' ||
      !Number.isSafeInteger(value.fetchedAt) ||
      value.fetchedAt <= 0
    ) {
      return null;
    }
    /** ids 必须覆盖客户端内置范围，避免旧缓存覆盖更新的内置资料。 */
    const ids = parseProfileCollectionIds(value.ids);
    return ids && { ids, fetchedAt: value.fetchedAt };
  } catch {
    return null;
  }
}

/** 恢复当前可用范围。@returns 最近一次有效名单或随客户端提供的离线范围。 */
export function currentProfileCollectionIds(): ReadonlySet<string> {
  if (cached === undefined) cached = restoreCachedRoster();
  return cached?.ids ?? bundledProfileCollectionIds;
}

/**
 * 读取官方名单并保存新范围。
 * @param fallback 已有的可用图鉴范围。
 * @returns 同步后的范围。官网暂不可用或响应无效时沿用已有范围。
 */
async function requestRoster(fallback: ReadonlySet<string>): Promise<ReadonlySet<string>> {
  try {
    if (!isTauri()) return fallback;
    /** ids 在更新卡片与缓存前再次核对，原生命令无需任何角色信息。 */
    const ids = parseProfileCollectionIds(await invoke<unknown>('fetch_profile_collection_roster'));
    if (!ids) throw new Error('官方式神名单缺少已核实的式神');
    cached = { ids, fetchedAt: Date.now() };
    try {
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({ ids: [...ids], fetchedAt: cached.fetchedAt }),
      );
    } catch {
      /** 缓存不可写时，本次会话仍可使用已验证的名单。 */
    }
    return ids;
  } catch {
    retryAt = performance.now() + RETRY_DELAY_MS;
    return fallback;
  }
}

/**
 * 在名单过期且达到重试时间时刷新。
 * @returns 最新可用范围，同一时间的刷新共用一个原生请求。
 */
export async function refreshProfileCollectionIds(): Promise<ReadonlySet<string>> {
  /** fallback 立即可用，age 为距离上次成功同步的毫秒数。 */
  const fallback = currentProfileCollectionIds();
  const age = cached ? Date.now() - cached.fetchedAt : Infinity;
  if ((age >= 0 && age < FRESH_FOR_MS) || performance.now() < retryAt) return fallback;

  pending ??= requestRoster(fallback).finally(() => {
    pending = undefined;
  });
  return pending;
}
