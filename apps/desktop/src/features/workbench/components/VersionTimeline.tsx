/** @file 可内部横向滚动的日期轴，行名保持可见，活动条按日期网格连续覆盖。 */
import type { CSSProperties } from 'react';
import { useEffect, useId, useRef, useState } from 'react';
import type { OfficialNotice } from '../model/official-notice';
import { parseDate } from '../model/calendar-model';
import { timelineDays, timelineMonths } from '../model/timeline-model';
import { VERSION_RANGE_DAYS } from '../model/workbench-clock';
import { VersionActivityTooltip } from './VersionActivityTooltip';
import type { ActivityTooltipAnchor } from './VersionActivityTooltip';
import { VersionTimelineRow } from './VersionTimelineRow';
import type { VersionActivity } from '../model/types';

/** 只显示当前筛选结果，不自行修改日期或活动来源。 */
interface VersionTimelineProps {
  /** 已经过视区与类别筛选的活动。 */
  readonly activities: readonly VersionActivity[];
  /** 日期轴首日。 */
  readonly start: string;
  /** 当前北京日期，不使用预览常量。 */
  readonly today: string;
  /** 当前选中的活动编号。 */
  readonly selectedId: string;
  /** 选择一项活动查看详情。 */
  readonly onSelect: (id: string) => void;
  /** 官网公告用于补齐同一期活动的奖励。 */
  readonly notices: readonly OfficialNotice[];
}

/** 原生样式加上明确的日期列数，不使用不受检查的样式断言。 */
interface TimelineStyle extends CSSProperties {
  /** 日数同时驱动最小宽度和所有日期网格。 */
  '--vcal-days': number;
}

/** 展示跨月份活动轴。@param props 活动、日期范围和选择行为。@returns 内部滚动且日期对齐的条带区。 */
export function VersionTimeline({
  activities,
  start,
  today,
  selectedId,
  onSelect,
  notices,
}: VersionTimelineProps) {
  /** days、months、todayColumn 分别是日期轴、月份段和今天的一基列号，零表示不在视区。 */
  const days = timelineDays(start, VERSION_RANGE_DAYS);
  const months = timelineMonths(days);
  const todayColumn = days.indexOf(today) + 1;
  /** style 以共享日数约束各行，不让子行自行猜测宽度。 */
  const style: TimelineStyle = { '--vcal-days': days.length };
  /** scrollRef 只管理日期轴内部横向位置，不改变整页宽度。 */
  const scrollRef = useRef<HTMLDivElement>(null);
  /** preview 指向当前触发按钮，整个日期轴同时只展示一个奖励浮层。 */
  const [preview, setPreview] = useState<ActivityTooltipAnchor | null>(null);
  /** tooltipId 关联当前活动的名称和条带，previewActivity 只引用当前视区。 */
  const tooltipId = useId();
  const previewActivity = activities.find((activity) => activity.id === preview?.activityId);
  useEffect(() => {
    /** scroll 为当前日期轴窗口，卸载后不再响应尺寸变化。 */
    const scroll = scrollRef.current;
    if (!scroll) return;
    /** 日期或字体宽度变化时将今天置于可见日期区。@returns 无；不含今天时回到视区首日。 */
    function syncPosition() {
      if (!scroll) return;
      /** today、label 是实际日期列及固定名称区，不估计字宽。 */
      const today = scroll.querySelector<HTMLElement>('.vcal-date--today');
      const label = scroll.querySelector<HTMLElement>('.vcal-corner');
      scroll.scrollTo({
        left: today
          ? Math.max(
              0,
              today.offsetLeft -
                (scroll.clientWidth + (label?.offsetWidth ?? 0)) / 2 +
                today.offsetWidth / 2,
            )
          : 0,
        behavior: 'instant',
      });
    }
    /** observer 处理窗口和根字号变化；用户手动滚动不会触发尺寸回调。 */
    const observer = new ResizeObserver(syncPosition);
    observer.observe(scroll);
    /** sheet 的宽高还反映字号变化，外部容器宽度不变时也要重新定位。 */
    const sheet = scroll.querySelector<HTMLElement>('.vcal-sheet');
    if (sheet) observer.observe(sheet);
    syncPosition();
    return () => observer.disconnect();
  }, [start, today]);
  return (
    <div
      ref={scrollRef}
      className="vcal-scroll"
      tabIndex={0}
      role="region"
      aria-label="版本活动时间轴，可左右滚动"
    >
      <div className="vcal-sheet" style={style}>
        <div className="vcal-axis">
          <div className="vcal-corner">
            <strong>活动 / 日期</strong>
            <span>按日覆盖 · 点击查看</span>
          </div>
          <div>
            <div className="vcal-months">
              {months.map((month) => (
                <strong
                  key={month.title}
                  style={{ gridColumn: `${month.column} / span ${month.days}` }}
                >
                  {month.title}
                </strong>
              ))}
            </div>
            <div className="vcal-dates">
              {days.map((date) => (
                <div
                  key={date}
                  className={`vcal-date${date === today ? ' vcal-date--today' : ''}`}
                  data-weekend={[0, 6].includes(parseDate(date).getUTCDay())}
                >
                  <strong>{date.slice(-2)}</strong>
                  <span>
                    {date === today
                      ? '今天'
                      : ['日', '一', '二', '三', '四', '五', '六'][parseDate(date).getUTCDay()]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
        {activities.map((activity) => (
          <VersionTimelineRow
            key={activity.id}
            activity={activity}
            start={start}
            today={today}
            todayColumn={todayColumn}
            selected={selectedId === activity.id}
            onSelect={onSelect}
            tooltipId={previewActivity?.id === activity.id ? tooltipId : undefined}
            onPreview={setPreview}
          />
        ))}
        {activities.length === 0 && (
          <p className="vcal-empty">这段时间没有该分类的活动，可切换分类或返回本期。</p>
        )}
      </div>
      {preview && previewActivity && (
        <VersionActivityTooltip
          id={tooltipId}
          activity={previewActivity}
          anchor={preview}
          notices={notices}
          onDismiss={() => setPreview(null)}
        />
      )}
    </div>
  );
}
