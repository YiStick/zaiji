/** @file 工作台活动日期的标题及共享日期运算入口。 */
import { parseDate } from '../../../shared/time/beijing-date';

export { dateKey, parseDate, shiftDate } from '../../../shared/time/beijing-date';

/** 生成中文日期标题。@param date 日期键。@param monthOnly 是否只显示年月。@returns 中文日期。 */
export function formatDate(date: string, monthOnly = false): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'UTC',
    ...(monthOnly
      ? { year: 'numeric', month: 'long' }
      : { month: 'long', day: 'numeric', weekday: 'long' }),
  }).format(parseDate(date));
}
