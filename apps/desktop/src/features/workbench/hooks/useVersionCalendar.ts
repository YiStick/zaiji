/** @file 按当前快照和北京时间筛选未截止活动，保留分类与日期浏览状态。 */
import { useMemo, useState } from 'react';
import { parseDate, shiftDate } from '../model/calendar-model';
import { activitySpan, hasActivityEnded } from '../model/timeline-model';
import { VERSION_RANGE_DAYS } from '../model/workbench-clock';
import type { VersionActivity } from '../model/types';

/** 全部或已读取的活动展示分组。 */
export type ActivityCategory = '全部' | VersionActivity['category'];

/** 标签切换后仍保持挂载的日历控制器。 */
export interface VersionCalendarState {
  /** 当前快照中尚未截止的活动、北京日期及可见日期轴首日。 */
  readonly activities: readonly VersionActivity[];
  /** 默认时间窗内未截止的数量，切换分类和翻周不改动标签统计。 */
  readonly baseCount: number;
  /** 当前日期窗内的活动，以及进一步按已选类别过滤后的活动。 */
  readonly inRange: readonly VersionActivity[];
  readonly visible: readonly VersionActivity[];
  readonly today: string;
  readonly rangeStart: string;
  /** 当前分组和来自当前可见列表的详情编号。 */
  readonly category: ActivityCategory;
  readonly selectedId: string;
  /** 选择详情或活动类别。 */
  readonly selectActivity: (id: string) => void;
  readonly setCategory: (category: ActivityCategory) => void;
  /** 按周移动、返回默认时间窗、定位今天。 */
  readonly moveWeek: (direction: -1 | 1) => void;
  readonly showVersion: () => void;
  readonly focusToday: () => void;
}

/** 管理日历。@param activities 当前快照活动。@param today 北京日期。@param now 当前 Unix 毫秒。@param initialStart 可选固定预览首日。@returns 未截止活动、可见范围和选择操作。 */
export function useVersionCalendar(
  activities: readonly VersionActivity[],
  today: string,
  now: number,
  initialStart?: string,
): VersionCalendarState {
  /** baseStart 跟随当前日期；offset、preferredCategory、selection 保存浏览偏好。 */
  const baseStart = initialStart ?? shiftDate(today, -7);
  const [offset, setOffset] = useState(0);
  const [preferredCategory, setCategory] = useState<ActivityCategory>('全部');
  const [selection, setSelection] = useState('');
  /** remaining 按当前时钟筛选，向前翻周时也隐藏已结束活动。分类失效时回到全部。 */
  const remaining = useMemo(
    () => activities.filter((activity) => !hasActivityEnded(activity, now)),
    [activities, now],
  );
  const category = remaining.some((activity) => activity.category === preferredCategory)
    ? preferredCategory
    : '全部';
  /** baseRange 同时供标签统计和默认视区使用；翻周时才另算 inRange。 */
  const baseRange = useMemo(
    () => remaining.filter((activity) => activitySpan(activity, baseStart, VERSION_RANGE_DAYS)),
    [remaining, baseStart],
  );
  const rangeStart = shiftDate(baseStart, offset);
  const inRange = useMemo(
    () =>
      offset === 0
        ? baseRange
        : remaining.filter((activity) => activitySpan(activity, rangeStart, VERSION_RANGE_DAYS)),
    [baseRange, offset, rangeStart, remaining],
  );
  /** visible 和 selectedId 只引用当前可见的未截止活动。 */
  const visible =
    category === '全部' ? inRange : inRange.filter((activity) => category === activity.category);
  const selectedId =
    visible.find((activity) => activity.id === selection)?.id ?? visible[0]?.id ?? '';
  return {
    activities: remaining,
    baseCount: baseRange.length,
    inRange,
    visible,
    today,
    rangeStart,
    category,
    selectedId,
    selectActivity: setSelection,
    setCategory,
    moveWeek: (direction) => setOffset((previous) => previous + direction * 7),
    showVersion: () => setOffset(0),
    focusToday: () =>
      setOffset(
        Math.round(
          (parseDate(shiftDate(today, -7)).getTime() - parseDate(baseStart).getTime()) / 86_400_000,
        ),
      ),
  };
}
