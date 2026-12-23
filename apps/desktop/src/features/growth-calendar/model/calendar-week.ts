/** @file 将当前北京自然周转换成可按星期查询和展示的日期。 */
import { parseDate, shiftDate, weekStart } from '../../../shared/time/beijing-date';

/** 星期顺序固定为周一至周日，与常规副本轮换日期一致。 */
const weekdays = [
  { weekday: 'mon', label: '周一' },
  { weekday: 'tue', label: '周二' },
  { weekday: 'wed', label: '周三' },
  { weekday: 'thu', label: '周四' },
  { weekday: 'fri', label: '周五' },
  { weekday: 'sat', label: '周六' },
  { weekday: 'sun', label: '周日' },
] as const;

/** 资料表使用的星期标识，与日期显示文案分开。 */
export type CalendarWeekday = (typeof weekdays)[number]['weekday'];

/** 周内一个可选择的自然日。 */
export interface CalendarDay {
  /** YYYY-MM-DD 格式的北京日期键。 */
  readonly date: string;
  /** 用于查询常规掉落轮换的星期。 */
  readonly weekday: CalendarWeekday;
  /** 日期按钮和区块标题使用的星期简称。 */
  readonly label: string;
  /** 面向玩家的月日，如 11月25日。 */
  readonly monthDay: string;
}

/** 日期键已对应北京时间，只从 UTC 日期读取月、日。 */
const monthDayFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'UTC',
  month: 'long',
  day: 'numeric',
});

/** 获取日期的展示与查询字段。@param date 已验证的北京日期键。@returns 当日信息。 */
export function calendarDay(date: string): CalendarDay {
  /** day 为不依赖系统时区的日期，Sunday=0 的索引换算为周一开始。 */
  const day = parseDate(date);
  return {
    ...weekdays[(day.getUTCDay() + 6) % weekdays.length],
    date,
    monthDay: monthDayFormat.format(day),
  };
}

/** 获取本周日期。@param today 北京自然日。@returns 含周末的七个日期，周一在首位。 */
export function calendarWeek(today: string): CalendarDay[] {
  /** monday 为本周第一天，平移时允许跨月跨年。 */
  const monday = weekStart(today);
  return weekdays.map((_, offset) => calendarDay(shiftDate(monday, offset)));
}
