/** @file 计算表单的星级等级范围；五星、六星下限分别为30级和35级。 */

/** 校验快照和表单星级。@param value 未确定的星级值。@returns 是否为二至六星整数。 */
export function isHeroStar(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 2 && value <= 6;
}

/** 获取允许的等级区间。@param star 已验证星级。@returns 等级下限和上限。 */
export function heroLevelRange(star: number): { min: number; max: number } {
  if (!isHeroStar(star)) throw new Error('式神星级必须为二至六星');
  /** 三星和四星存在直接召唤的低等级实例，不按升星前等级强制抬高下限。 */
  return { min: star >= 5 ? star * 5 + 5 : 1, max: star * 5 + 10 };
}

/** 星级改变时把等级限制到合法区间。@param star 新星级。@param level 原等级。@returns 合法整数等级；非法数值使用该星级上限。 */
export function clampHeroLevel(star: number, level: number): number {
  /** range 为新星级范围，非有限值不能进入选择器。 */
  const range = heroLevelRange(star);
  return Number.isFinite(level)
    ? Math.min(range.max, Math.max(range.min, Math.trunc(level)))
    : range.max;
}
