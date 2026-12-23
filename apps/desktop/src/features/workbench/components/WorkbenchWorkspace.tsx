/** @file 用卡片标签组织任务、版本活动与寄养累计，隐藏视图保留状态但不占据高度。 */
import { lazy, Suspense, useState } from 'react';
import { LoadBoundary } from '../../../shared/components/LoadBoundary';
import { workbenchTasks } from '../model/tasks';
import { useVersionCalendar } from '../hooks/useVersionCalendar';
import { WorkbenchTabs } from './WorkbenchTabs';
import { WorkbenchTasks } from './WorkbenchTasks';
import { WorkbenchFoster } from './WorkbenchFoster';
import type { FosterIncome, FosterRecords, VersionActivity, WorkbenchView } from '../model/types';
import type { OfficialNoticeStore } from '../services/official-notice-store';

/** 时间轴、奖励详情及配套样式只在首次进入版本活动时加载。 */
const VersionCalendar = lazy(() =>
  import('./VersionCalendar').then((module) => ({ default: module.VersionCalendar })),
);
/** 未读取快照时复用同一份空输入，避免任务操作反复计算活动。 */
const NO_ACTIVITIES: readonly VersionActivity[] = [];

/** 工作台消费当前角色的任务进度与已读取资源，示例只由独立调试入口传入。 */
interface WorkbenchWorkspaceProps {
  /** 当前角色已经勾选的任务编号。 */
  readonly checked: readonly string[];
  /** 当前角色的寄养累计；未读取保持 null。 */
  readonly fosterIncome: FosterIncome | null;
  /** 当前快照的读取失败、时间及活动列表；null 与空数组含义不同。 */
  readonly fosterError?: string;
  /** 当前角色的纸人手札寄养记录；旧快照缺失保持 null。 */
  readonly fosterRecords?: FosterRecords | null;
  readonly fosterRecordsError?: string;
  readonly capturedAt?: string | null;
  readonly activities: readonly VersionActivity[] | null;
  readonly activityError?: string;
  /** 当前北京自然日和 Unix 毫秒；独立预览可以传入固定时钟与视区。 */
  readonly today: string;
  readonly now: number;
  readonly rangeStart?: string;
  /** 无身份、加载或提交期间禁止记录；示例标记仅由独立预览开启。 */
  readonly canRecord: boolean;
  /** 记录尚未恢复时不显示零进度，保存期间仍展示上次成功值。 */
  readonly taskReady: boolean;
  readonly isPreview?: boolean;
  /** 独立网页调试传入模拟公告；正式页使用应用共享的官网缓存。 */
  readonly noticeStore?: OfficialNoticeStore;
  /** 按编号切换手动进度。 */
  readonly onToggle: (id: string) => void;
}

/** 展示唯一可见的工作台内容。@param props 当前角色记录及更新回调。@returns 默认每日任务的卡片。 */
export function WorkbenchWorkspace({
  checked,
  fosterIncome,
  fosterError,
  fosterRecords = null,
  fosterRecordsError,
  capturedAt,
  activities,
  activityError,
  today,
  now,
  rangeStart,
  canRecord,
  taskReady,
  isPreview = false,
  noticeStore,
  onToggle,
}: WorkbenchWorkspaceProps) {
  /** view 默认每日任务，openedVersion 记录日历已打开，calendar 保留日期和活动选择。 */
  const [{ view, openedVersion }, setViewState] = useState<{
    view: WorkbenchView;
    openedVersion: boolean;
  }>({ view: 'daily', openedVersion: false });
  const calendar = useVersionCalendar(activities ?? NO_ACTIVITIES, today, now, rangeStart);
  /** counts 汇总角色进度和本期未截止活动。 */
  const counts = {
    daily: taskReady
      ? `${workbenchTasks.daily.filter((task) => checked.includes(task.id)).length}/${workbenchTasks.daily.length}`
      : '',
    weekly: taskReady
      ? `${workbenchTasks.weekly.filter((task) => checked.includes(task.id)).length}/${workbenchTasks.weekly.length}`
      : '',
    version: activities === null ? '' : String(calendar.baseCount),
  };

  /** 切换页签并记录是否需要保留已打开的日历。@param next 目标页签。@returns 无。 */
  function selectView(next: WorkbenchView): void {
    setViewState((current) => ({
      view: next,
      openedVersion: current.openedVersion || next === 'version',
    }));
  }

  return (
    <section className="wb-workspace" aria-label="工作台任务与活动">
      <WorkbenchTabs view={view} counts={counts} onChange={selectView} />
      {(['daily', 'weekly'] as const).map((period) => (
        <div
          key={period}
          id={`wb-panel-${period}`}
          className="wb-tab-panel"
          role="tabpanel"
          aria-labelledby={`wb-view-${period}`}
          hidden={view !== period}
        >
          <WorkbenchTasks
            period={period}
            checked={checked}
            disabled={!canRecord}
            recordReady={taskReady}
            today={today}
            onToggle={onToggle}
          />
        </div>
      ))}
      <div
        id="wb-panel-version"
        className="wb-tab-panel"
        role="tabpanel"
        aria-labelledby="wb-view-version"
        hidden={view !== 'version'}
      >
        {openedVersion && (
          <LoadBoundary>
            <Suspense
              fallback={
                <p className="wb-feedback" role="status">
                  正在加载版本活动…
                </p>
              }
            >
              <VersionCalendar
                calendar={calendar}
                unread={activities === null}
                error={activityError}
                capturedAt={capturedAt}
                isPreview={isPreview}
                noticeStore={noticeStore}
              />
            </Suspense>
          </LoadBoundary>
        )}
      </div>
      <div
        id="wb-panel-foster"
        className="wb-tab-panel"
        role="tabpanel"
        aria-labelledby="wb-view-foster"
        hidden={view !== 'foster'}
      >
        <WorkbenchFoster
          income={fosterIncome}
          error={fosterError}
          records={fosterRecords}
          recordsError={fosterRecordsError}
          nowMs={now}
          capturedAt={capturedAt}
          isPreview={isPreview}
        />
      </div>
    </section>
  );
}
