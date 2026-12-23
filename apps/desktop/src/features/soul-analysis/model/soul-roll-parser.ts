/** @file 御魂原始强化事件（`randomAttrRolls`）严格校验解析与数值属性字典提取辅助模块。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import { getSoulEnhancementCounts } from '../../souls/scoring';
import type { ParsedRollInfo } from './soul-buckets-types';

/**
 * 严格从游戏原始 `randomAttrRolls` 核算 0~15 级御魂的腿数、强化次数与剩余强化次数。
 * 资料缺失或与等级不自洽时返回 null，绝不按数值反推。
 * @param soul 原始御魂记录。
 * @returns 强化事件剖面或 null。
 */
export function parseSoulRollInfo(soul: SoulRecord): ParsedRollInfo | null {
  const level = soul.strongLevel;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 15) {
    return null;
  }
  const attrs = soul.randomAttrs;
  const rolls = soul.randomAttrRolls;
  const counts = getSoulEnhancementCounts(attrs, rolls);
  if (!attrs || !Array.isArray(rolls) || !counts) return null;
  const expectedUpgrades = Math.floor(level / 3);
  const initialLegs = rolls.length - expectedUpgrades;
  if (initialLegs !== 2 && initialLegs !== 3 && initialLegs !== 4) return null;
  const attrCount = Object.keys(attrs).length;
  if (attrCount < initialLegs || attrCount > 4) return null;
  const hasInvalidRoll = rolls.some(
    (item: unknown) => !Array.isArray(item) || typeof item[1] !== 'number' || item[1] <= 0,
  );
  if (hasInvalidRoll) return null;
  const duplicateUpgrades = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (duplicateUpgrades + (attrCount - initialLegs) !== expectedUpgrades) return null;
  return {
    initialLegs,
    counts,
    upgradeTotal: expectedUpgrades,
    remainingUpgrades: 5 - expectedUpgrades,
    totalEvents: rolls.length,
  };
}

/** 读取数值字典中的有限数值。@param dict 原始属性字典。@returns 过滤后的数值字典。 */
export function readNumericAttrs(
  dict: Record<string, unknown> | null | undefined,
): Record<string, number> {
  if (!dict || typeof dict !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(dict)) {
    if (typeof value === 'number' && Number.isFinite(value)) result[key] = value;
  }
  return result;
}
