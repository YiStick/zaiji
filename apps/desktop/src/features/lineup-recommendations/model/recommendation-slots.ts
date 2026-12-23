/** @file 展开原稿成员位置，保留备选、数量范围以及任意位置在原文中的顺序。 */

/** 普通队伍包含五位式神，额外原稿成员不因该基准被截断。 */
const SHIKIGAMI_SLOTS = 5;
/** 这些表达明确允许填充剩余位置，数量范围不参与自动填充。 */
const flexibleSlot = /^任意(?:单位|式神|无先机增伤|增伤)$/;

/** 展开位置。@param composition 原始成员表达。@returns 保持顺序的成员位置，缺失位置明确标注。 */
export function recommendationSlots(composition: string): string[] {
  /** tokens 保留原始位置；明确数量在计算剩余位置前展开。 */
  const tokens = composition
    .split('+')
    .map((token) => token.trim())
    .filter(Boolean);
  const expanded = tokens.flatMap((token) => {
    /** count 仅接受一至五个明确位置，范围保持原文。 */
    const count = /^任意([1-5])个(.+)$/.exec(token);
    if (count)
      return Array.from({ length: Number(count[1]) }, () => ({
        name: `任意${count[2]}`,
        flexible: false,
      }));
    return [{ name: token, flexible: flexibleSlot.test(token) }];
  });
  if (expanded.length === 0) return [];
  /** flexibleIndex 只让第一个任意表达补足空位，避免重复扩展或丢弃后续任意表达。 */
  const flexibleIndex = expanded.findIndex((slot) => slot.flexible);
  const remaining = Math.max(0, SHIKIGAMI_SLOTS - expanded.length);
  const slots = expanded.flatMap((slot, index) => {
    /** name 统一任意单位的可读名称，不改变原稿位置。 */
    const name = slot.name === '任意单位' ? '任意式神' : slot.name;
    return Array.from({ length: index === flexibleIndex ? remaining + 1 : 1 }, () => name);
  });
  while (slots.length < SHIKIGAMI_SLOTS) slots.push('未注明');
  return slots;
}
