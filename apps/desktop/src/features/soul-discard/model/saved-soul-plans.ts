/** @file 合并完整御魂方案库与队伍引用，分析前即跳过“方案中”的御魂。 */
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { presetProtection, soulUid } from './preset-protection';

/** 获取当前库存确实在方案中的标识。@param snapshot 当前角色快照。@returns 用于提前过滤的集合。 */
export function savedSoulPlanUids(snapshot: AccountSnapshot): ReadonlySet<string> {
  /** planned 合并全部独立方案和旧快照已知队伍引用；未知绝不当作未占用。 */
  const planned = new Set(presetProtection(snapshot).used);
  for (const soul of snapshot.souls ?? []) {
    /** uid 只关联真实实例，不因类型或同名御魂把整套装全部排除。 */
    const uid = soulUid(soul.uid);
    if (uid !== null && soul.inPlan === true) planned.add(uid);
  }
  return planned;
}

/** 统计本次跳过的满级方案御魂。@param snapshot 当前角色。@returns 去重实例数，不输出内部编号。 */
export function skippedSoulPlanCount(snapshot: AccountSnapshot): number {
  /** planned 与 skipped 分别是占用记录和当前真实满级实例。 */
  const planned = savedSoulPlanUids(snapshot);
  const skipped = new Set(
    (snapshot.souls ?? [])
      .filter((soul) => soul.strongLevel === 15 && planned.has(soulUid(soul.uid) ?? ''))
      .map((soul) => soulUid(soul.uid)!),
  );
  return skipped.size;
}
