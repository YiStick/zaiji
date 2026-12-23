/** @file 从游戏逐次副属性记录计算已强化次数，不依据属性数值推算。 */

/**
 * 汇总每项副属性的强化次数，数据不完整时保持未知。
 * @param attrs 当前御魂的副属性字典。
 * @param rolls 游戏读取的逐次副属性记录。
 * @returns 按属性名索引的强化次数；记录缺失或不匹配时返回空值。
 */
export function getSoulEnhancementCounts(
  attrs: Record<string, unknown> | null | undefined,
  rolls: unknown,
): Record<string, number> | null {
  if (!attrs || typeof attrs !== 'object' || !Array.isArray(rolls)) return null;
  /** names 是当前已读取的副属性名称，counts 累积每项的原始记录数量。 */
  const names = Object.keys(attrs);
  const counts = new Map<string, number>();
  for (const roll of rolls as unknown[]) {
    if (!Array.isArray(roll) || roll.length !== 2) return null;
    /** key 是副属性名，value 是游戏记录的本次属性系数。 */
    const [key, value]: unknown[] = roll;
    if (
      typeof key !== 'string' ||
      !Object.hasOwn(attrs, key) ||
      typeof value !== 'number' ||
      !Number.isFinite(value)
    )
      return null;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  if (names.some((name) => !counts.has(name))) return null;
  return Object.fromEntries(names.map((name) => [name, (counts.get(name) ?? 1) - 1]));
}
