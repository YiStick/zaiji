/** @file 统一御魂计算器的游戏内库存筛选（仅六星、仅满级、仅未装备、排除预设与指定占用）。 */
import type { AccountSnapshot, SoulRecord } from '../../../shared/types/account-types';
import { soulPosition, soulStar } from '../../souls/souls';
import { evaluationUid } from './evaluation-identity';
import type { SearchOptions } from './search-types';

/** 收集快照占用御魂时的可选范围。 */
export interface OccupiedUidOptions {
  /** 指定要排除的队伍预设编号；省略时收集全部队伍预设。 */
  presetIds?: readonly string[];
  /** 是否同时包含独立已保存御魂方案（soul_plans）与 soul.inPlan 标记，默认真。 */
  includeSoulPlans?: boolean;
}

/**
 * 将外部 UID 列表规整为只读集合，自动过滤空白与非法值。
 * @param uids 原始 UID 列表。
 * @returns 规整后的只读字符串集合。
 */
export function normalizeUidSet(uids?: readonly string[]): ReadonlySet<string> {
  const set = new Set<string>();
  for (const raw of uids ?? []) {
    const uid = evaluationUid(raw);
    if (uid !== null) set.add(uid);
  }
  return set;
}

/**
 * 判断单件御魂是否通过基础等级、星级、装备状态、方案占用、排除清单及主属性筛选。
 * @param soul 当前御魂记录。
 * @param options 搜索过滤条件。
 * @param excludedSet 已规整的排除 UID 集合。
 * @param allowedSet 白名单 UID 集合（如式神自穿御魂，可豁免仅未装备与方案占用）。
 * @returns 通过筛选返回御魂号位（1~6），不通过返回空。
 */
export function matchSoulFilterPosition(
  soul: SoulRecord,
  options: SearchOptions,
  excludedSet: ReadonlySet<string>,
  allowedSet: ReadonlySet<string>,
): number | null {
  const position = soulPosition(soul.equipId);
  if (!position) return null;
  if (options.maxLevel && soul.strongLevel !== 15) return null;
  if (options.sixStarOnly && soulStar(soul.equipId) !== 6) return null;
  const uid = evaluationUid(soul.uid);
  if (uid !== null && excludedSet.has(uid)) return null;
  const isAllowedSelf = uid !== null && allowedSet.has(uid);
  if (options.unequippedOnly && !isAllowedSelf && soul.inHero !== false) return null;
  if (options.excludeInPlan && !isAllowedSelf && soul.inPlan === true) return null;
  const allowedMain = options.mainAttrs[position] ?? [];
  if (
    allowedMain.length > 0 &&
    (!soul.baseAttrs || !allowedMain.some((key) => Object.hasOwn(soul.baseAttrs!, key)))
  )
    return null;
  return position;
}

/**
 * 从账号快照提取预设与御魂方案已占用的真实御魂 UID，供“排除预设占用”使用。
 * @param snapshot 当前角色快照。
 * @param options 预设范围与方案包含选项。
 * @returns 去重后的已占用御魂 UID 列表。
 */
export function collectSnapshotOccupiedUids(
  snapshot: AccountSnapshot | null | undefined,
  options?: OccupiedUidOptions,
): string[] {
  if (!snapshot) return [];
  const used = new Set<string>();
  const presetFilter = options?.presetIds ? new Set(options.presetIds) : null;
  for (const team of snapshot.team_presets?.teams ?? []) {
    if (presetFilter && !presetFilter.has(team.id)) continue;
    for (const loadout of Object.values(team.loadouts)) {
      if (loadout.source !== 'preset' || !loadout.uids) continue;
      for (const raw of loadout.uids) {
        const uid = evaluationUid(raw);
        if (uid !== null) used.add(uid);
      }
    }
  }
  const includePlans = options?.includeSoulPlans ?? true;
  if (includePlans) {
    for (const plan of snapshot.soul_plans ?? []) {
      for (const raw of plan.uids) {
        const uid = evaluationUid(raw);
        if (uid !== null) used.add(uid);
      }
    }
    for (const soul of snapshot.souls ?? []) {
      if (soul.inPlan !== true) continue;
      const uid = evaluationUid(soul.uid);
      if (uid !== null) used.add(uid);
    }
  }
  return [...used];
}
