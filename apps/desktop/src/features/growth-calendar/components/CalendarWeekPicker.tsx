/** @file 消费 @zaiji/game-assets SoulDropWeekStrip 显示北京时间的整周日期，允许直接跳到任一天的掉落明细。 */
import { useMemo } from 'react';
import {
  SoulDropWeekStrip,
  type SoulDropDaySchedule,
  type SoulDropWeekday,
} from '@zaiji/game-assets';
import type { CalendarDay, CalendarWeekday } from '../model/calendar-week';

/** 将业务星期键映射为 SoulDropWeekStrip 约定的 1-7 星期序号。 */
const WEEKDAY_NUMBER: Readonly<Record<CalendarWeekday, SoulDropWeekday>> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
};

/** 周日期选择器只消费已计算好的自然日。 */
interface CalendarWeekPickerProps {
  /** 按周一至周日排列的本周日期。 */
  readonly days: readonly CalendarDay[];
  /** 今天的日期键，用于标记当前自然日。 */
  readonly today: string;
  /** 当前查看的日期键，整周概览时为空。 */
  readonly selectedDate: string | null;
  /** 选择日期后切换到单日明细。 */
  readonly onSelect: (date: string) => void;
}

/**
 * 显示日期快捷入口。
 * @param props 日期、当天标记和切换操作。
 * @returns 基于 @zaiji/game-assets SoulDropWeekStrip 的可键盘操作星期选择条。
 */
export function CalendarWeekPicker({
  days,
  today,
  selectedDate,
  onSelect,
}: CalendarWeekPickerProps) {
  /** schedules 将自然周日期映射为共享周日期条数据结构。 */
  const schedules = useMemo<readonly SoulDropDaySchedule[]>(
    () =>
      days.map((day) => ({
        weekday: WEEKDAY_NUMBER[day.weekday],
        dayLabel: day.label,
        dateKey: day.date,
        dateLabel: day.monthDay,
        isToday: day.date === today,
      })),
    [days, today],
  );

  return (
    <SoulDropWeekStrip
      bare
      showExtremeTraits={false}
      days={schedules}
      selectedKey={selectedDate}
      ariaLabel="选择星期"
      onSelectDay={(day) => {
        if (day.dateKey) onSelect(day.dateKey);
      }}
    />
  );
}
