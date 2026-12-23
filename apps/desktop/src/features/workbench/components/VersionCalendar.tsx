/** @file 将已读取的公共活动时间铺到日期轴，缺失或失败时明确提示更新快照。 */
import { useSyncExternalStore } from 'react';
import { Button, SectionHeader } from '@zaiji/ui';
import { shiftDate } from '../model/calendar-model';
import { shortDate } from '../model/timeline-model';
import { captureLabel, VERSION_RANGE_DAYS } from '../model/workbench-clock';
import { VersionTimeline } from './VersionTimeline';
import { VersionActivityDetails } from './VersionActivityDetails';
import { OfficialNoticePanel } from './OfficialNoticePanel';
import type { ActivityCategory, VersionCalendarState } from '../hooks/useVersionCalendar';
import { canFetchOfficialNotices, officialNoticeStore } from '../services/official-notice-sync';
import type { OfficialNoticeStore } from '../services/official-notice-store';
import '../styles/version-calendar.css';
import '../styles/version-timeline.css';
import '../styles/version-bars.css';

/** 当前角色日历及读取状态，不自行触发游戏请求。 */
interface VersionCalendarProps {
  /** 当前角色的活动、日期和交互控制器。 */
  readonly calendar: VersionCalendarState;
  /** 未读取与分类失败分开表达；捕获时间用于识别旧快照。 */
  readonly unread: boolean;
  readonly error?: string;
  readonly capturedAt?: string | null;
  /** 仅独立预览显示示例来源。 */
  readonly isPreview?: boolean;
  /** 独立网页可传入模拟公告数据源。 */
  readonly noticeStore?: OfficialNoticeStore;
}

/** 展示活动重叠与持续时间。@param props 日历控制器及读取状态。@returns 单个全宽日期面板。 */
export function VersionCalendar({
  calendar,
  unread,
  error = '',
  capturedAt,
  isPreview = false,
  noticeStore = officialNoticeStore,
}: VersionCalendarProps) {
  /** noticeState 不依赖角色，切换档案仍保留同一份官网公告。 */
  const noticeState = useSyncExternalStore(noticeStore.subscribe, noticeStore.getSnapshot);
  /** inRange、visible、selected 始终使用同一份当前快照。 */
  const { inRange, visible } = calendar;
  const selected = visible.find((activity) => activity.id === calendar.selectedId);
  /** categories 从已读取的分组派生，不替未知配置猜测版本或外观分类。 */
  const categories: readonly ActivityCategory[] = [
    '全部',
    ...new Set(calendar.activities.map((activity) => activity.category)),
  ];
  const ending = calendar.activities.filter((activity) => activity.end === calendar.today).length;
  return (
    <section className="wb-panel vcal" aria-labelledby="vcal-title">
      <SectionHeader
        id="vcal-title"
        title="版本活动日历"
        description="悬停查看奖励，点击活动查看具体时刻和公告来源。"
        actions={
          <span className="wb-badge">{isPreview ? '示例时间快照' : captureLabel(capturedAt)}</span>
        }
      />
      <OfficialNoticePanel
        state={noticeState}
        isPreview={isPreview}
        canRefresh={noticeStore !== officialNoticeStore || canFetchOfficialNotices()}
        onRefresh={() => {
          void noticeStore.refresh(true);
        }}
      />
      {unread ? (
        <p className="vcal-empty" role={error ? 'alert' : undefined}>
          {error || '当前快照尚未包含活动时间，请前往数据档案更新。'}
        </p>
      ) : (
        <>
          <div className="vcal-version">
            <div>
              <strong>活动时间总览</strong>
              <span>公共时间配置 · 参与资格以游戏内为准</span>
            </div>
            <p>
              <strong>{ending} 项</strong>活动今日结束
            </p>
          </div>
          <div className="vcal-toolbar">
            <div className="vcal-filters" role="group" aria-label="活动分类">
              {categories.map((category) => (
                <Button
                  key={category}
                  size="sm"
                  variant="secondary"
                  active={calendar.category === category}
                  onClick={() => calendar.setCategory(category)}
                >
                  {category}
                  <span>
                    {
                      inRange.filter(
                        (activity) => category === '全部' || activity.category === category,
                      ).length
                    }
                  </span>
                </Button>
              ))}
            </div>
            <div className="vcal-range-controls">
              <span className="vcal-range" aria-live="polite">
                {shortDate(calendar.rangeStart)}—
                {shortDate(shiftDate(calendar.rangeStart, VERSION_RANGE_DAYS - 1))}
              </span>
              <Button
                className="outline"
                size="sm"
                variant="secondary"
                aria-label="上一周"
                onClick={() => calendar.moveWeek(-1)}
              >
                ‹
              </Button>
              <Button
                className="outline"
                size="sm"
                variant="secondary"
                onClick={calendar.focusToday}
              >
                今天
              </Button>
              <Button
                className="outline"
                size="sm"
                variant="secondary"
                onClick={calendar.showVersion}
              >
                本期
              </Button>
              <Button
                className="outline"
                size="sm"
                variant="secondary"
                aria-label="下一周"
                onClick={() => calendar.moveWeek(1)}
              >
                ›
              </Button>
            </div>
          </div>
          <VersionTimeline
            activities={visible}
            start={calendar.rangeStart}
            today={calendar.today}
            selectedId={calendar.selectedId}
            onSelect={calendar.selectActivity}
            notices={noticeState.notices}
          />
          <div className="vcal-legend">
            <span>
              <i className="vcal-legend-today" />
              今天 {shortDate(calendar.today)}
            </span>
            <span>‹ / › 活动延续到当前视区之外</span>
            <span>{visible.length} 项活动 · 北京时间</span>
          </div>
          {selected && (
            <VersionActivityDetails
              activity={selected}
              today={calendar.today}
              notices={noticeState.notices}
            />
          )}
        </>
      )}
    </section>
  );
}
