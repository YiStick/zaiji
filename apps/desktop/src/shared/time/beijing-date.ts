/** @file 北京自然日及日期键运算，供工作台和御魂日历共用。 */

/** 北京时间与 UTC 的固定偏移，单位毫秒。 */
const beijingOffsetMs = 8 * 60 * 60 * 1000;
/** 自然日长度，单位毫秒。 */
const dayMs = 24 * 60 * 60 * 1000;

/** 获取北京自然日。@param now Unix 毫秒时间。@returns YYYY-MM-DD 格式的日期键。 */
export function beijingDay(now: number): string {
  return new Date(now + beijingOffsetMs).toISOString().slice(0, 10);
}

/** 计算北京下一日零点。@param now Unix 毫秒时间。@returns 距下一自然日的毫秒数。 */
export function untilBeijingMidnight(now: number): number {
  /** elapsed 是从 Unix 原点在北京时间上累计的毫秒数。 */
  const elapsed = now + beijingOffsetMs;
  return (Math.floor(elapsed / dayMs) + 1) * dayMs - elapsed;
}

/** 按 UTC 解释日期键。@param date YYYY-MM-DD 日期。@returns 对应的 UTC 零点。 */
export function parseDate(date: string): Date {
  return new Date(date + 'T00:00:00Z');
}

/** 取得日期部分。@param date 按 UTC 排列的日期。@returns YYYY-MM-DD 日期键。 */
export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** 平移自然日。@param date 日期键。@param days 整数日增量。@returns 跨月跨年后的日期键。 */
export function shiftDate(date: string, days: number): string {
  /** target 只在 UTC 中调整自然日，避免宿主时区的夏令时改变间隔。 */
  const target = parseDate(date);
  target.setUTCDate(target.getUTCDate() + days);
  return dateKey(target);
}

/** 取得一周的起点。@param today 自然日日期键。@returns 同一周的周一日期键。 */
export function weekStart(today: string): string {
  return shiftDate(today, -((parseDate(today).getUTCDay() + 6) % 7));
}

/** 校验日期键。@param value 外部日期。@returns 可往返转换且未自动进位时返回真。 */
export function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  /** date 用于检查非法月份、日数和日期自动进位。 */
  const date = parseDate(value);
  return Number.isFinite(date.getTime()) && dateKey(date) === value;
}
