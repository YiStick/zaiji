/** @file 版本活动的时间轴裁剪、跨月日期组和状态，不推测个人参与资格。 */
import { parseDate, shiftDate } from './calendar-model';
import type { VersionActivity } from './types';

/** 单日毫秒数，仅用于已经归一化的 UTC 日期键相减。 */
const DAY_MS = 86_400_000;

/** 当前视区内的活动跨度，CSS 网格使用一基列编号。 */
interface ActivitySpan {
  /** 左侧第一列，从一开始。 */
  readonly column: number;
  /** 当前视区内覆盖的日数。 */
  readonly days: number;
  /** 视区左右之外是否仍有活动时间。 */
  readonly continuesBefore: boolean;
  readonly continuesAfter: boolean;
}

/** 按活动总览包含首尾日期的语义裁剪。@param activity 活动时间。@param start 视区首日。@param count 视区日数。@returns 网格跨度；完全不相交时为空。 */
export function activitySpan(
  activity: Pick<VersionActivity, 'start' | 'end'>,
  start: string,
  count: number,
): ActivitySpan | null {
  /** end 是视区最后一天，left、right 为闭区间交集。 */
  const end = shiftDate(start, count - 1);
  const left = activity.start > start ? activity.start : start;
  const right = activity.end < end ? activity.end : end;
  if (count < 1 || left > right) return null;
  return {
    column: Math.round((parseDate(left).getTime() - parseDate(start).getTime()) / DAY_MS) + 1,
    days: Math.round((parseDate(right).getTime() - parseDate(left).getTime()) / DAY_MS) + 1,
    continuesBefore: activity.start < start,
    continuesAfter: activity.end > end,
  };
}

/** 生成连续日期轴。@param start 首日。@param count 天数。@returns 日期键数组。 */
export function timelineDays(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => shiftDate(start, index));
}

/** 给日期轴按月份分段。@param days 连续日期键。@returns 各月份起列、跨度和标题。 */
export function timelineMonths(
  days: readonly string[],
): Array<{ title: string; column: number; days: number }> {
  /** groups 按日期顺序增长，跨年时使用完整年月键区分。 */
  const groups: Array<{ title: string; column: number; days: number }> = [];
  for (const [index, date] of days.entries()) {
    /** title、last 表示当前年月和上一段，避免将不同年份同月合并。 */
    const title = `${date.slice(0, 4)} 年 ${Number(date.slice(5, 7))} 月`;
    const last = groups.at(-1);
    if (last?.title === title) last.days += 1;
    else groups.push({ title, column: index + 1, days: 1 });
  }
  return groups;
}

/** 判断活动是否已截止。@param activity 北京时间结束日期和分钟。@param now 当前 Unix 毫秒。@returns 达到截止时刻即结束。 */
export function hasActivityEnded(
  activity: Pick<VersionActivity, 'end' | 'endTime'>,
  now: number,
): boolean {
  return Date.parse(`${activity.end}T${activity.endTime}:00+08:00`) <= now;
}

/** 判断相对基准日的活动状态。@param activity 活动日期。@param today 基准日。@returns 显式中文状态。 */
export function activityStatus(
  activity: Pick<VersionActivity, 'start' | 'end'>,
  today: string,
): string {
  if (activity.start > today) return '未开始';
  if (activity.end < today) return '已结束';
  if (activity.end === today) return '今日结束';
  if (activity.end <= shiftDate(today, 2)) return '即将结束';
  return '进行中';
}

/** 生成短日期供条带和范围标题使用。@param date 日期键。@returns 月.日。 */
export function shortDate(date: string): string {
  return `${date.slice(5, 7)}.${date.slice(8, 10)}`;
}
