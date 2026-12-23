/** @file 区分普通、首领与助势，并独立呈现首领固有属性的实际面板收益。 */
import {
  assistSuitNames,
  bossSuitNames,
  suitNameById,
} from '../../../shared/catalog/soul-suit-index';
import type { SoulRecord } from '../../../shared/types/account-types';
import { singleBonus, singleBonusText } from '../../soul-calculator/bonuses';

/** 分类不从属性外观推测，未知套装明确保留。@param soul 实例。@returns 已核实类型。 */
export function discardSoulKind(soul: SoulRecord): 'ordinary' | 'boss' | 'assist' | 'unknown' {
  const key = String(soul.suitId);
  const name = Object.hasOwn(suitNameById, key) ? suitNameById[key] : null;
  if (!name) return 'unknown';
  if (bossSuitNames.has(name)) return 'boss';
  if (assistSuitNames.has(name)) return 'assist';
  return 'ordinary';
}

/** 首领固有属性转为原始字段，保留真实比例，不折成任意一次强化。@param soul 实例。@returns 固有加成、普通无加成，或缺失。 */
export function discardInnateBonus(
  soul: SoulRecord,
): { key: string; value: number; text: string } | false | null {
  if (discardSoulKind(soul) !== 'boss') return false;
  const bonus = singleBonus(soul);
  if (!bonus) return null;
  /** keys 复用配装的编号和值，只转换面板字段名。 */
  const keys: Record<string, string> = {
    attackRate: 'attackAdditionRate',
    hpRate: 'maxHpAdditionRate',
    defenseRate: 'defenseAdditionRate',
    crit: 'critRateAdditionVal',
    effectHit: 'debuffEnhance',
    effectResist: 'debuffResist',
  };
  return { key: keys[bonus.key], value: bonus.value, text: singleBonusText(soul)! };
}

/** 同类比较中的实际属性包含固有加成，但不重复加入主属性。@param soul 实例。@param key 副属性字段。@returns 真实副属性与固有加成之和。 */
export function discardUseValue(soul: SoulRecord, key: string): number {
  const innate = discardInnateBonus(soul);
  const attrs = soul.randomAttrs;
  const raw =
    typeof attrs === 'object' && attrs !== null && !Array.isArray(attrs)
      ? (attrs as Record<string, unknown>)[key]
      : undefined;
  const value = typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
  return value + (innate && innate.key === key ? innate.value : 0);
}
