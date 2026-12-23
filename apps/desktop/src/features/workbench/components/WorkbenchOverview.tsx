/** @file 汇总当前角色手动清单与已读取的活动，采用 2.0 指标带卡片排布且未知数据绝不伪造为零。 */
import { Badge } from '@zaiji/ui';
import { formatDate, shiftDate } from '../model/calendar-model';
import { hasActivityEnded } from '../model/timeline-model';
import { weekStart } from '../model/workbench-clock';
import type { VersionActivity } from '../model/types';
import { workbenchTasks } from '../model/tasks';

/** 概览接收当前角色清单、当前时钟和已校验活动。 */
interface WorkbenchOverviewProps {
  /** 当前角色在本周期的手动记录。 */
  readonly checked: readonly string[];
  /** 当前北京日期、毫秒时间与已校验的活动列表。 */
  readonly today: string;
  readonly now: number;
  readonly activities: readonly VersionActivity[] | null;
  /** 任务记录尚未加载完成时保持未知，不闪现零进度。 */
  readonly taskReady: boolean;
}

/** 展示紧凑概览指标带。@param props 当前角色任务、活动与日期。@returns 四项数据及今天日期。 */
export function WorkbenchOverview({
  checked,
  today,
  now,
  activities: schedules,
  taskReady,
}: WorkbenchOverviewProps) {
  /** daily、weekly 分别计算两个周期内已手动勾选的数量。 */
  const daily = workbenchTasks.daily.filter((task) => checked.includes(task.id)).length;
  const weekly = workbenchTasks.weekly.filter((task) => checked.includes(task.id)).length;
  /** remaining 依据截止时刻筛选；activities 统计其中已经开始的活动。 */
  const remaining = schedules?.filter((event) => !hasActivityEnded(event, now));
  const activities = remaining?.filter(
    (event) => Date.parse(`${event.start}T${event.startTime}:00+08:00`) <= now,
  ).length;
  /** weekEnd 是本周日；ending 统计在这一日期前或当天截止的剩余活动。 */
  const weekEnd = shiftDate(weekStart(today), 6);
  const ending = remaining?.filter((event) => event.end <= weekEnd).length;

  return (
    <section id="wb-overview-anchor" className="wb-overview" aria-label="任务概览">
      <div className="wb-date">
        <strong>今日概览</strong>
        <Badge tone="brand">{formatDate(today)}</Badge>
      </div>
      <dl className="wb-summary">
        <div>
          <dt>日常完成</dt>
          <dd className="z-num">
            {taskReady ? daily : <span>未读取</span>}
            {taskReady && <span> / {workbenchTasks.daily.length}</span>}
          </dd>
        </div>
        <div>
          <dt>周常完成</dt>
          <dd className="z-num">
            {taskReady ? weekly : <span>未读取</span>}
            {taskReady && <span> / {workbenchTasks.weekly.length}</span>}
          </dd>
        </div>
        <div>
          <dt>进行中活动</dt>
          <dd className="z-num">
            {activities ?? <span>未读取</span>}
            {activities !== undefined && <span> 项</span>}
          </dd>
        </div>
        <div>
          <dt>本周截止</dt>
          <dd className="z-num">
            {ending ?? <span>未读取</span>}
            {ending !== undefined && <span> 项</span>}
          </dd>
        </div>
      </dl>
    </section>
  );
}
