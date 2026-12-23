/** @file 解析与校验 78 种御魂的方向归属、生效套装摘要与属性/首领套装组约束。 */
import {
  EMPTY_SUIT_ID_SET,
  isBossSuitId,
  suitDirectionById,
  suitIdsByDirection,
  suitNameById,
} from '../../../shared/catalog/soul-suit-index';
import { suitDirections } from '../../../shared/catalog/soul-directions';
import type { SoulRecord } from '../../../shared/types/account-types';
import { setBonus } from './set-bonus';
import type { ActiveSetSummary, SetGroupRule } from './search-types';

/** 支持用于 setGroups 约束的有效方向（排除无意义的散件/全部）。 */
export const validSetGroupDirections: readonly string[] = Object.keys(suitDirections).filter(
  (dir) => dir !== '助势御魂',
);

/** 预编译的套装组剪枝常量表，避免在百万级 DFS 节点中重复构建保留/需求 Map。 */
export interface PreparedSetGroupRules {
  /** 具体套装约束预留件数。 */
  readonly reserved: ReadonlyMap<string, number>;
  /** 4 件套方向需求列表。 */
  readonly fourDirs: readonly string[];
  /** 2 件套方向需求列表（[方向, 需求次数]）。 */
  readonly twoDemands: readonly (readonly [string, number])[];
}

/** 查询套装编号对应的方向名称。@param suitId 套装编号。@returns 方向名称或空。 */
export function suitDirectionOf(suitId: string): string | null {
  return suitDirectionById.get(suitId) ?? null;
}

/** 判断套装是否为首领御魂。@param suitId 套装编号。@returns 是否属于首领御魂类别。 */
export function isBossSuit(suitId: string): boolean {
  return isBossSuitId(suitId);
}

/** 获取指定方向下包含的全部套装编号。@param direction 方向名称。@returns 只读编号集合。 */
export function suitIdsInDirection(direction: string): ReadonlySet<string> {
  return suitIdsByDirection.get(direction) ?? EMPTY_SUIT_ID_SET;
}

/**
 * 按阴阳师真实规则计算单套御魂穿戴 count 件时激活的两件套次数。
 * 普通套 2~5 件激活 1 次、6 件激活 2 次；首领套 2 件及以上仅激活 1 次首领两件效果。
 */
export function twoPieceActivations(suitId: string, count: number): number {
  if (count < 2) return 0;
  if (isBossSuitId(suitId)) return 1;
  if (!setBonus(suitId)) return 0;
  return count >= 6 ? 2 : 1;
}

/** 汇总一套六件御魂中全部已激活的套装徽章信息。@param pieces 六件御魂。@returns 按件数降序排列的摘要。 */
export function summarizeActiveSets(pieces: readonly SoulRecord[]): ActiveSetSummary[] {
  const counts = new Map<string, number>();
  for (const piece of pieces) {
    const id = String(piece.suitId);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const list: ActiveSetSummary[] = [];
  for (const [suitId, count] of counts) {
    if (count < 2) continue;
    const isBoss = isBossSuitId(suitId);
    list.push({
      suitId,
      name: suitNameById[suitId] ?? suitId,
      count,
      direction: suitDirectionById.get(suitId) ?? '未知',
      isBoss,
      twoPieceActivations: twoPieceActivations(suitId, count),
      fourPieceActive: !isBoss && count >= 4,
      bossTwoPieceActive: isBoss && count >= 2,
    });
  }
  return list.sort(
    (left, right) => right.count - left.count || left.suitId.localeCompare(right.suitId),
  );
}

/** 精确校验完整六件御魂是否同时满足具体套装 sets 与按方向套装组 setGroups。 */
export function matchesSetRules(
  pieces: readonly SoulRecord[],
  sets: readonly { id: string; count: number }[],
  setGroups?: readonly SetGroupRule[],
): boolean {
  const counts = new Map<string, number>();
  for (const piece of pieces) {
    const id = String(piece.suitId);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const reservedCount = new Map<string, number>();
  for (const rule of sets) {
    const actual = counts.get(rule.id) ?? 0;
    if (actual < rule.count) return false;
    reservedCount.set(rule.id, Math.max(reservedCount.get(rule.id) ?? 0, rule.count));
  }
  if (!setGroups?.length) return true;
  for (const rule of setGroups) {
    if (rule.count !== 4) continue;
    let matchedId: string | null = null;
    for (const [id, count] of counts) {
      if (
        suitDirectionById.get(id) === rule.direction &&
        !isBossSuitId(id) &&
        count >= 4 &&
        (reservedCount.get(id) ?? 0) < 4
      ) {
        matchedId = id;
        break;
      }
    }
    if (!matchedId) return false;
    reservedCount.set(matchedId, 4);
  }
  const demandByDir = new Map<string, number>();
  for (const rule of setGroups) {
    if (rule.count !== 2) continue;
    demandByDir.set(rule.direction, (demandByDir.get(rule.direction) ?? 0) + 1);
  }
  const supplyByDir = new Map<string, number>();
  for (const [id, count] of counts) {
    const dir = suitDirectionById.get(id);
    if (!dir) continue;
    const extra =
      twoPieceActivations(id, count) - twoPieceActivations(id, reservedCount.get(id) ?? 0);
    if (extra > 0) supplyByDir.set(dir, (supplyByDir.get(dir) ?? 0) + extra);
  }
  for (const [dir, demand] of demandByDir) {
    if ((supplyByDir.get(dir) ?? 0) < demand) return false;
  }
  return true;
}

/** 一次性预编译具体套装与按方向套装组需求，供 DFS 热路径零分配剪枝。 */
export function prepareSetGroupRules(
  sets: readonly { id: string; count: number }[],
  setGroups: readonly SetGroupRule[],
): PreparedSetGroupRules {
  const reserved = new Map<string, number>();
  for (const rule of sets) reserved.set(rule.id, Math.max(reserved.get(rule.id) ?? 0, rule.count));
  const fourDirs: string[] = [];
  const demandMap = new Map<string, number>();
  for (const rule of setGroups) {
    if (rule.count === 4) fourDirs.push(rule.direction);
    else if (rule.count === 2)
      demandMap.set(rule.direction, (demandMap.get(rule.direction) ?? 0) + 1);
  }
  return { reserved, fourDirs, twoDemands: [...demandMap.entries()] };
}

/** 使用增量维护的套装计数 Map 与预编译规则执行零 Map 分配的保守剪枝。 */
export function canStillSatisfyPreparedSetGroups(
  counts: ReadonlyMap<string, number>,
  remainingSlots: number,
  prepared: PreparedSetGroupRules,
  availableByDir: ReadonlyMap<string, number>,
): boolean {
  for (const dir of prepared.fourDirs) {
    let bestCurrent = 0;
    for (const [id, count] of counts) {
      if (
        count > bestCurrent &&
        suitDirectionById.get(id) === dir &&
        !isBossSuitId(id) &&
        (prepared.reserved.get(id) ?? 0) < 4
      ) {
        bestCurrent = count;
      }
    }
    if (bestCurrent + (availableByDir.get(dir) ?? 0) < 4) return false;
  }
  for (const [dir, demand] of prepared.twoDemands) {
    let achieved = 0;
    let singles = 0;
    for (const [id, count] of counts) {
      if (count <= 0 || suitDirectionById.get(id) !== dir) continue;
      achieved += Math.max(
        0,
        twoPieceActivations(id, count) - twoPieceActivations(id, prepared.reserved.get(id) ?? 0),
      );
      if (count === 1 || (count === 5 && !isBossSuitId(id))) singles++;
    }
    const avail = Math.min(remainingSlots, availableByDir.get(dir) ?? 0);
    const maxNew = Math.min(avail, Math.floor((avail + singles) / 2));
    if (achieved + maxNew < demand) return false;
  }
  return true;
}

/** 统计分支搜索中按方向套装组是否仍可被剩余位置满足（保留原签名供外部与测试调用）。 */
export function canStillSatisfySetGroups(
  chosen: readonly { soul: SoulRecord }[],
  remainingSlots: number,
  sets: readonly { id: string; count: number }[],
  setGroups: readonly SetGroupRule[],
  availableByDir: ReadonlyMap<string, number>,
): boolean {
  const counts = new Map<string, number>();
  for (const item of chosen) {
    const id = String(item.soul.suitId);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return canStillSatisfyPreparedSetGroups(
    counts,
    remainingSlots,
    prepareSetGroupRules(sets, setGroups),
    availableByDir,
  );
}
