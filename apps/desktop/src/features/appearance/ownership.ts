/** @file 根据账号资源及实际限时记录判断外观状态。 */
import type { AssetItem } from '../../shared/types/asset-types';
import type { AppearanceEntry } from './catalog';

/** 卡片可展示的持有状态，未知不能当成未持有。 */
export type Ownership = 'owned' | 'missing' | 'unknown';

/** 游戏头像框配置中确认的人气解锁门槛，键为对应资源编号。 */
export const popularityFrames: Record<string, number> = {
  '901780': 500,
  '901781': 2000,
  '901782': 10000,
};

/**
 * 判断外观状态；限时头像框按快照时间判断，特殊解锁未读取人气时保留未知。
 * @param entry 外观资料。
 * @param items 资源编号与条目索引；读取失败时为空。
 * @param capturedAt 账号快照的时间，历史快照不使用当前时间代替。
 * @returns 已持有、未持有或状态未读取。
 */
export function appearanceOwnership(
  entry: AppearanceEntry,
  items: ReadonlyMap<string, AssetItem> | null | undefined,
  capturedAt?: string | null,
): Ownership {
  if (!items) return 'unknown';
  if (entry.kind === 'frame') {
    if (entry.id === '101') return 'owned';
    /** expiry 和 captured 分别为游戏截止秒数及快照采集时间。 */
    const expiry = items.get(entry.id)?.expiresAt;
    const captured = capturedAt ? Date.parse(capturedAt) : NaN;
    if (typeof expiry === 'number' && Number.isFinite(expiry) && Number.isFinite(captured))
      return expiry * 1000 > captured ? 'owned' : 'missing';
    return 'unknown';
  }
  if (entry.kind === 'battle' && (entry.id === '1510000' || entry.id === '1510002')) return 'owned';
  /** amount 是与外观对应的账号资源数量。 */
  const amount = items.get(entry.id)?.amount;
  return typeof amount === 'number' && amount > 0 ? 'owned' : 'missing';
}
