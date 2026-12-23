/** @file 保留工作台日期入口，维护版本日历范围与读取时间文案。 */
export { beijingDay, validDay, weekStart } from '../../../shared/time/beijing-date';

/** 日期轴固定显示三周，滚动区域按同一日数绘制。 */
export const VERSION_RANGE_DAYS = 21;

/** 格式化读取时间。@param captured 快照 UTC 时间。@returns 北京时间说明，无效时保持未知。 */
export function captureLabel(captured: string | null | undefined): string {
  if (!captured || !Number.isFinite(Date.parse(captured))) return '读取时间未知';
  return `读取于 ${new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(captured))}`;
}
