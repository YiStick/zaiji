/** @file 统一首领御魂固定属性的编号映射，供公共卡片、评分与配装共同使用，并阻断原型键穿透。 */
import { isBossSuitId } from '../../shared/catalog/soul-suit-index';
import type { SoulRecord } from '../../shared/types/account-types';

/** 来自已核对游戏编号的六种真实加成，使用读取器的原始属性字段。 */
const innateAttributes: Readonly<Record<number, { key: string; value: number }>> = {
  1: { key: 'attackAdditionRate', value: 0.08 },
  2: { key: 'maxHpAdditionRate', value: 0.08 },
  3: { key: 'defenseAdditionRate', value: 0.16 },
  4: { key: 'critRateAdditionVal', value: 0.08 },
  5: { key: 'debuffEnhance', value: 0.08 },
  6: { key: 'debuffResist', value: 0.08 },
};

/**
 * 获取首领御魂固定属性；已知首领套装缺失 `singleAttr` 时返回 `null` 而非误判为普通零加成。
 * @param soul 原始御魂记录。
 * @returns 已识别的真实属性字典、普通无固定属性 `false`，或缺失与非法编号 `null`。
 */
export function soulInnateAttrs(soul: SoulRecord): Record<string, number> | false | null {
  const id = soul.singleAttr;
  if (typeof id === 'number' && Number.isInteger(id) && id > 0) {
    const attribute = Object.hasOwn(innateAttributes, id) ? innateAttributes[id] : undefined;
    return attribute ? { [attribute.key]: attribute.value } : null;
  }
  const suitKey = soul.suitId != null ? String(soul.suitId) : '';
  if (suitKey && isBossSuitId(suitKey)) return null;
  return id == null || id === 0 ? false : null;
}
