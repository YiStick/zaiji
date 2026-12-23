/** @file 在时间轴滚动区外基于 @zaiji/ui Popover 展示悬停活动的时刻和奖励。 */
import { useEffect, useMemo } from 'react';
import { Popover, type RectBox } from '@zaiji/ui';
import { rewardsForActivity } from '../model/activity-rewards';
import type { OfficialNotice } from '../model/official-notice';
import { shortDate } from '../model/timeline-model';
import type { VersionActivity } from '../model/types';
import { VersionRewardList } from './VersionRewardList';

/** 浮层跟随当前触发按钮，鼠标位置较长条带的左边缘更容易定位。 */
export interface ActivityTooltipAnchor {
  /** 触发按钮及对应的活动编号，用于匹配当前可见活动。 */
  readonly element: HTMLButtonElement;
  readonly activityId: string;
  /** 悬停时的鼠标横坐标，键盘焦点使用按钮左侧，单位为视口像素。 */
  readonly x: number;
}

/** 浮层内容和关闭操作。 */
interface VersionActivityTooltipProps {
  /** 对应触发按钮 aria-describedby 的浮层编号。 */
  readonly id: string;
  /** 当前可见活动及浮层位置。 */
  readonly activity: VersionActivity;
  readonly anchor: ActivityTooltipAnchor;
  /** 最近有效的官网维护公告。 */
  readonly notices: readonly OfficialNotice[];
  /** 移开指针、滚动或按 Esc 后关闭。 */
  readonly onDismiss: () => void;
}

/** 展示活动的奖励与精确时刻。@param props 当前活动及按钮位置。@returns 基于 @zaiji/ui Popover 的滚动区外浮层。 */
export function VersionActivityTooltip({
  id,
  activity,
  anchor,
  notices,
  onDismiss,
}: VersionActivityTooltipProps) {
  /** summary 只匹配当前期次的奖励。 */
  const summary = rewardsForActivity(activity, notices);
  /** anchorRect 将鼠标横坐标与按钮纵向边界转为 Popover 虚拟锚点矩形。 */
  const anchorRect = useMemo<RectBox>(() => {
    const bounds = anchor.element.getBoundingClientRect();
    return {
      left: anchor.x,
      top: bounds.top,
      width: 1,
      height: bounds.height,
    };
  }, [anchor]);

  useEffect(() => {
    /** 兼容直接派发到 window 的 Escape 键事件（Popover 内部拦截 document 级事件）。@param event 键盘事件。 */
    const handleWindowEscape = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onDismiss();
    };
    const tooltipEl = document.getElementById(id);
    /** 指针离开浮层且未回到触发按钮时收起提示。@param event 鼠标离开事件。 */
    const handleMouseLeave = (event: MouseEvent): void => {
      if (event.relatedTarget instanceof Node && anchor.element.contains(event.relatedTarget)) {
        return;
      }
      onDismiss();
    };
    window.addEventListener('keydown', handleWindowEscape);
    tooltipEl?.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      window.removeEventListener('keydown', handleWindowEscape);
      tooltipEl?.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [anchor.element, id, onDismiss]);

  return (
    <Popover
      open
      onOpenChange={(next) => {
        if (!next) onDismiss();
      }}
      id={id}
      role="tooltip"
      placement="bottom-start"
      padding="none"
      maxWidth={336}
      dismissOnScroll
      anchorRect={anchorRect}
      className="vcal-activity-tooltip"
      content={
        <div className="vcal-activity-tooltip-inner">
          <strong>{activity.title}</strong>
          <p className="vcal-tooltip-time">
            {shortDate(activity.start)} {activity.startTime} — {shortDate(activity.end)}{' '}
            {activity.endTime}
          </p>
          <VersionRewardList summary={summary} />
        </div>
      }
    />
  );
}
