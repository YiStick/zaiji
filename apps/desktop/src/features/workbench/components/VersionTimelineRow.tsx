/** @file 将一项活动按视区交集画成连续条带，保留完整行名与可访问的精确起止时间。 */
import type { FocusEvent, MouseEvent } from 'react';
import { Button } from '@zaiji/ui';
import { activitySpan, activityStatus, shortDate } from '../model/timeline-model';
import { VERSION_RANGE_DAYS } from '../model/workbench-clock';
import type { VersionActivity } from '../model/types';
import type { ActivityTooltipAnchor } from './VersionActivityTooltip';

/** 日期条带行的已知数据和选择行为。 */
interface VersionTimelineRowProps {
  /** 经客户端配置核实的活动。 */
  readonly activity: VersionActivity;
  /** 当前视区首日。 */
  readonly start: string;
  /** 当前北京日期，用于条带的文字状态。 */
  readonly today: string;
  /** 今天的一基列号；零表示不在视区。 */
  readonly todayColumn: number;
  /** 是否为当前详情选择。 */
  readonly selected: boolean;
  /** 按活动编号查看详情。 */
  readonly onSelect: (id: string) => void;
  /** 当前条目有浮层时，用编号关联可访问说明。 */
  readonly tooltipId?: string;
  /** 在名称或条带上悬停或聚焦时显示奖励，传入 null 关闭。 */
  readonly onPreview: (anchor: ActivityTooltipAnchor | null) => void;
}

/** 展示单个活动的持续范围。@param props 活动与网格上下文。@returns 活动行；不在视区时不渲染。 */
export function VersionTimelineRow({
  activity,
  start,
  today,
  todayColumn,
  selected,
  onSelect,
  tooltipId,
  onPreview,
}: VersionTimelineRowProps) {
  /** span、status 是视区交集及基准日的活动状态。 */
  const span = activitySpan(activity, start, VERSION_RANGE_DAYS);
  const status = activityStatus(activity, today);
  if (!span) return null;

  /** 从鼠标位置打开预览。@param event 进入名称或条带按钮的事件。@returns 无。 */
  function previewOnHover(event: MouseEvent<HTMLButtonElement>) {
    onPreview({ activityId: activity.id, element: event.currentTarget, x: event.clientX });
  }

  /** 为键盘聚焦提供同样的预览。@param event 当前按钮焦点。@returns 无。 */
  function previewOnFocus(event: FocusEvent<HTMLButtonElement>) {
    /** button 为目前聚焦的条带或名称按钮。 */
    const button = event.currentTarget;
    if (!button.matches(':focus-visible')) return;
    onPreview({ activityId: activity.id, element: button, x: button.getBoundingClientRect().left });
  }

  /** 鼠标离开按钮时关闭，允许移入浮层阅读。@param event 指针离开事件。@returns 无。 */
  function hideOnLeave(event: MouseEvent<HTMLButtonElement>) {
    /** nextTarget 是指针在离开按钮之后进入的目标。 */
    const nextTarget = event.relatedTarget;
    if (
      (tooltipId &&
        nextTarget instanceof Element &&
        nextTarget.closest('.vcal-activity-tooltip')?.id === tooltipId) ||
      event.currentTarget.matches(':focus-visible')
    )
      return;
    onPreview(null);
  }

  /** 两个入口支持同一个活动的奖励预览，点击仍选中活动。 */
  const previewProps = {
    'aria-describedby': tooltipId,
    onMouseEnter: previewOnHover,
    onMouseLeave: hideOnLeave,
    onFocus: previewOnFocus,
    onBlur: () => onPreview(null),
  };
  return (
    <div className="vcal-row" data-category={activity.category} data-selected={selected}>
      <Button
        variant="ghost"
        className="vcal-row-label"
        aria-label={`查看${activity.title}详情`}
        {...previewProps}
        onClick={() => onSelect(activity.id)}
      >
        <strong>{activity.title}</strong>
        <span>
          {activity.category}
          <i>·</i>
          <em data-ending={status === '今日结束'}>{status}</em>
        </span>
      </Button>
      <div className="vcal-track">
        {todayColumn > 0 && (
          <i className="vcal-today-line" style={{ gridColumn: todayColumn }} aria-hidden="true" />
        )}
        <Button
          variant="ghost"
          className="vcal-bar"
          data-compact={span.days <= 3}
          active={selected}
          aria-label={`${activity.title}，${activity.start} ${activity.startTime} 至 ${activity.end} ${activity.endTime}，${status}`}
          {...previewProps}
          style={{ gridColumn: `${span.column} / span ${span.days}` }}
          onClick={() => onSelect(activity.id)}
        >
          {span.continuesBefore && <b aria-hidden="true">‹</b>}
          <strong>{activity.title}</strong>
          <span>{shortDate(activity.end)} 截止</span>
          {span.continuesAfter && <b aria-hidden="true">›</b>}
        </Button>
      </div>
    </div>
  );
}
