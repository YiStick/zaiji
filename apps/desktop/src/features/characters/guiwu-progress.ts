/** @file 格式化鬼武达摩的签到进度，不将缺失数据视为零天。 */

/**
 * 展示鬼武达摩的真实签到进度，其他式神不适用。
 * @param heroId 式神类型编号。
 * @param count 当前持有数量。
 * @param days 读取到的本轮签到天数。
 * @returns 游戏进度、未读取提示或不适用标记。
 */
export function formatGuiwuProgress(heroId: unknown, count: unknown, days: unknown): string {
  if (String(heroId) !== '499' || count === 0) return '—';
  if (typeof days !== 'number' || !Number.isInteger(days) || days < 0 || days >= 365)
    return '未读取';
  return `${days}/365 天`;
}
