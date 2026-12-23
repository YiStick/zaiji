/** @file 校验并更新手动清单，每个角色仅保留每日和每周最近一个周期。 */
import { workbenchTasks } from './tasks';
import { validDay, weekStart } from './workbench-clock';
import type { TaskPeriod } from './types';

/** 一个周期的手动完成记录。 */
interface PeriodProgress {
  /** daily 使用当天，weekly 使用当周周一。 */
  readonly date: string;
  /** 已勾选编号；空数组表示没有手动完成记录。 */
  readonly checked: readonly string[];
}

/** 按稳定角色身份持久化，不以 PID 或显示名称作为存储键。 */
export interface TaskProgress {
  /** 格式版本；未知版本不得覆盖。 */
  readonly version: 1;
  /** 最近的每日和每周记录。 */
  readonly daily: PeriodProgress;
  readonly weekly: PeriodProgress;
}

/** 校验持久化输入。@param value 原始值。@returns 完整记录；损坏时抛错并保留原值。 */
export function parseTaskProgress(value: unknown): TaskProgress {
  if (typeof value !== 'object' || value === null || !('version' in value) || value.version !== 1)
    throw new Error('任务记录格式或版本无效，暂未修改本地记录。');
  return { version: 1, daily: parsePeriod(value, 'daily'), weekly: parsePeriod(value, 'weekly') };
}

/** 校验单个周期。@param value 待校验对象。@param period 周期类型。@returns 已校验记录。 */
function parsePeriod(value: object, period: TaskPeriod): PeriodProgress {
  /** entry 是未知持久化字段；checked 在校验后仅用于识别已维护的任务。 */
  const entry: unknown = Reflect.get(value, period);
  if (
    typeof entry !== 'object' ||
    entry === null ||
    !('date' in entry) ||
    !validDay(entry.date) ||
    !('checked' in entry) ||
    !Array.isArray(entry.checked) ||
    !entry.checked.every((id: unknown) => typeof id === 'string')
  )
    throw new Error('任务记录内容无效，暂未修改本地记录。');
  if (period === 'weekly' && weekStart(entry.date) !== entry.date)
    throw new Error('每周任务记录的周期日期无效。');
  /** checked 只保留本周期有效任务，旧版本移除的任务不影响其他记录。 */
  const checked = entry.checked;
  return {
    date: entry.date,
    checked: workbenchTasks[period]
      .filter((task) => checked.includes(task.id))
      .map((task) => task.id),
  };
}

/** 清空过期周期。@param progress 上次记录或首次使用的 null。@param today 北京日期。@returns 当前周期记录。 */
export function currentTaskProgress(progress: TaskProgress | null, today: string): TaskProgress {
  /** monday 是周常重置日期，每日与每周独立处理。 */
  const monday = weekStart(today);
  return {
    version: 1,
    daily: progress?.daily.date === today ? progress.daily : { date: today, checked: [] },
    weekly: progress?.weekly.date === monday ? progress.weekly : { date: monday, checked: [] },
  };
}

/** 切换一项。@param progress 最近记录。@param today 北京日期。@param id 任务编号。@returns 新记录；无效编号抛错。 */
export function toggleTaskProgress(
  progress: TaskProgress,
  today: string,
  id: string,
): TaskProgress {
  /** period 查找唯一归属；current 更新过期周期；checked 为本周期勾选。 */
  const period = (['daily', 'weekly'] as const).find((key) =>
    workbenchTasks[key].some((task) => task.id === id),
  );
  if (!period) throw new Error('任务编号无效。');
  const current = currentTaskProgress(progress, today);
  const checked = current[period].checked;
  return {
    ...current,
    [period]: {
      ...current[period],
      checked: checked.includes(id) ? checked.filter((item) => item !== id) : [...checked, id],
    },
  };
}
