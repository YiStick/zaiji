/** @file 统一首领御魂固定属性的编号映射，供公共卡片、评分与配装共同使用。 */
import type { SoulRecord } from '../../shared/types/account-types';
import soulCatalog from '../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../shared/catalog/soul-directions';

/** 来自已核对游戏编号的六种真实加成，使用读取器的原始属性字段。 */
const innateAttributes: Readonly<Record<number, { key: string; value: number }>> = {
  1: { key: 'attackAdditionRate', value: 0.08 },
  2: { key: 'maxHpAdditionRate', value: 0.08 },
  3: { key: 'defenseAdditionRate', value: 0.16 },
  4: { key: 'critRateAdditionVal', value: 0.08 },
  5: { key: 'debuffEnhance', value: 0.08 },
  6: { key: 'debuffResist', value: 0.08 },
};
/** 套装名称用于识别缺失首领资料，不能将其误当作普通御魂的零加成。 */
const names: Readonly<Record<string, string>> = soulCatalog;

/** 获取固定属性。@param soul 原始御魂记录。@returns 已识别的真实属性、普通无固定属性 false，或缺失与非法编号 null。 */
export function soulInnateAttrs(soul: SoulRecord): Record<string, number> | false | null {
  const id = soul.singleAttr;
  if (typeof id === 'number' && Number.isInteger(id) && id > 0) {
    const attribute = innateAttributes[id];
    return attribute ? { [attribute.key]: attribute.value } : null;
  }
  const name = names[String(soul.suitId)];
  if (name && suitDirections['首领御魂'].includes(name)) return null;
  return id == null || id === 0 ? false : null;
}
