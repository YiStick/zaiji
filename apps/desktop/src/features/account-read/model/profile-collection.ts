/** @file 按历史收录的式神类型计算非联动图鉴进度，排除素材与重复实例。 */
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { bundledProfileCollectionIds, isProfileCollectionId } from './profile-collection-roster';

/** 档案卡需要的图鉴状态；读取缺失时不从当前库存反推历史收录。 */
interface ProfileCollection {
  /** 当前范围中应收录的式神种类数。 */
  total: number;
  /** 已收录的种类数，未知时为空。 */
  collected: number | null;
  /** 是否完整收录了所有非联动式神。 */
  complete: boolean;
  /** 卡片上的简短状态。 */
  label: string;
}

/**
 * 统计全部非联动式神的历史图鉴进度。
 * @param snapshot 角色快照；旧快照可能没有历史收录字段。
 * @param required 当前图鉴范围，未同步时使用随客户端提供的式神编号。
 * @returns 去重后的历史收录数量及展示状态。
 */
export function profileCollection(
  snapshot: AccountSnapshot,
  required: ReadonlySet<string> = bundledProfileCollectionIds,
): ProfileCollection {
  /** total 是公共名单中的式神种类数，各角色共用同一分母。 */
  const total = required.size;
  /** ids 来自历史收录字段；不能用当前英雄实例填补缺失记录。 */
  const ids = snapshot.collected_hero_ids;
  if (
    !Array.isArray(ids) ||
    !ids.every(isProfileCollectionId) ||
    snapshot.errors?.collected_hero_ids ||
    total === 0
  ) {
    return { total, collected: null, complete: false, label: '图鉴未读取' };
  }
  /** collected 只统计名单中去重后的历史收录种类，complete 记录全图鉴状态。 */
  const collected = new Set(ids.map(String).filter((id) => required.has(id))).size;
  const complete = collected === total;
  return {
    total,
    collected,
    complete,
    label: complete
      ? '全图鉴'
      : `${collected.toLocaleString('zh-CN')}/${total.toLocaleString('zh-CN')}`,
  };
}
