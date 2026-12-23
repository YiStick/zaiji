/** @file 持久化工作台任务清单的列数与每日/每周自定义顺序，独立于角色打卡数据库。 */
import { workbenchTasks } from '../model/tasks';
import type { TaskPeriod } from '../model/types';

/** 工作台任务列表支持的排版列数模式。 */
export type TaskColumnsMode = '1' | '2' | '3' | 'auto';

/** 持久化在本地的任务排版偏好。 */
export interface TaskLayoutSettings {
  /** 协议版本，便于后续演进兼容。 */
  readonly version: 1;
  /** 任务网格列数模式，默认 2 列。 */
  readonly columns: TaskColumnsMode;
  /** 每日与每周各自的自定义任务编号顺序，空数组表示默认顺序。 */
  readonly order: Readonly<Record<TaskPeriod, readonly string[]>>;
}

/** 任务排版设置本地存储键。 */
export const TASK_LAYOUT_STORAGE_KEY = 'zaiji-workbench-task-layout-v1';

/** 允许的列数模式集合。 */
const VALID_COLUMNS = new Set<string>(['1', '2', '3', 'auto']);

/** 默认排版设置：2 列且按内置攻略顺序排列。 */
export const DEFAULT_TASK_LAYOUT: TaskLayoutSettings = {
  version: 1,
  columns: '2',
  order: { daily: [], weekly: [] },
};

/** 外部订阅监听集合与缓存快照，保障 useSyncExternalStore 引用稳定。 */
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedLayout: TaskLayoutSettings = DEFAULT_TASK_LAYOUT;

/** 通知所有已挂载的任务面板同步列数与顺序。@returns 无返回值。 */
function emitChange(): void {
  listeners.forEach((listener) => listener());
}

/** 读取指定周期的内置默认任务编号列表。@param period 周期类型。@returns 默认任务编号数组。 */
export function defaultTaskOrder(period: TaskPeriod): readonly string[] {
  return workbenchTasks[period].map((task) => task.id);
}

/** 清洗自定义任务顺序：过滤无效/重复编号，并将新增任务补齐到末尾。
 * @param period 周期类型。
 * @param customOrder 原始或自定义编号顺序。
 * @returns 与当前内置清单完全对齐的有效编号列表。
 */
export function resolveTaskOrder(
  period: TaskPeriod,
  customOrder: readonly string[],
): readonly string[] {
  const defaults = defaultTaskOrder(period);
  const validSet = new Set(defaults);
  const seen = new Set<string>();
  const resolved: string[] = [];
  for (const id of customOrder) {
    if (validSet.has(id) && !seen.has(id)) {
      seen.add(id);
      resolved.push(id);
    }
  }
  for (const id of defaults) {
    if (!seen.has(id)) resolved.push(id);
  }
  return resolved;
}

/** 判断指定周期的当前顺序是否偏离内置默认顺序。
 * @param period 周期类型。
 * @param customOrder 持久化或当前顺序。
 * @returns 已自定义排序返回真。
 */
export function isCustomTaskOrder(period: TaskPeriod, customOrder: readonly string[]): boolean {
  const defaults = defaultTaskOrder(period);
  const resolved = resolveTaskOrder(period, customOrder);
  return defaults.some((id, index) => resolved[index] !== id);
}

/** 将源任务移动至目标任务所在索引位置，保留其余隐藏项的相对顺序。
 * @param ids 当前完整任务编号列表。
 * @param sourceId 被拖拽的任务编号。
 * @param targetId 放置目标的任务编号。
 * @returns 重排后的新编号列表；参数无效或位置未变时返回原数组拷贝。
 */
export function reorderTaskIds(
  ids: readonly string[],
  sourceId: string,
  targetId: string,
): string[] {
  if (!sourceId || !targetId || sourceId === targetId) return [...ids];
  const fromIndex = ids.indexOf(sourceId);
  const toIndex = ids.indexOf(targetId);
  if (fromIndex < 0 || toIndex < 0) return [...ids];
  const next = [...ids];
  const [moved] = next.splice(fromIndex, 1);
  if (moved !== undefined) next.splice(toIndex, 0, moved);
  return next;
}

/** 安全校验未知输入中的单周期编号列表。@param raw 未知对象。@param period 周期类型。@returns 清洗后的字符串数组。 */
function parseOrderList(raw: unknown, period: TaskPeriod): readonly string[] {
  if (!Array.isArray(raw)) return [];
  const validIds = raw.filter((item): item is string => typeof item === 'string');
  return isCustomTaskOrder(period, validIds) ? resolveTaskOrder(period, validIds) : [];
}

/** 校验并反序列化外部存储的排版配置；损坏或缺失时回退默认值。
 * @param value 未知持久化值。
 * @returns 安全的任务排版配置。
 */
export function parseTaskLayout(value: unknown): TaskLayoutSettings {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return DEFAULT_TASK_LAYOUT;
  }
  const rawColumns = Reflect.get(value, 'columns');
  const columns: TaskColumnsMode =
    typeof rawColumns === 'string' && VALID_COLUMNS.has(rawColumns)
      ? (rawColumns as TaskColumnsMode)
      : '2';
  const rawOrder: unknown = Reflect.get(value, 'order');
  const daily =
    typeof rawOrder === 'object' && rawOrder !== null
      ? parseOrderList(Reflect.get(rawOrder, 'daily'), 'daily')
      : [];
  const weekly =
    typeof rawOrder === 'object' && rawOrder !== null
      ? parseOrderList(Reflect.get(rawOrder, 'weekly'), 'weekly')
      : [];
  return { version: 1, columns, order: { daily, weekly } };
}

/** 读取当前本地任务排版设置快照，供 useSyncExternalStore 直接消费。@returns 稳定引用的排版配置。 */
export function readTaskLayout(): TaskLayoutSettings {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(TASK_LAYOUT_STORAGE_KEY);
  } catch {
    return cachedLayout;
  }
  if (raw === cachedRaw) return cachedLayout;
  cachedRaw = raw;
  if (!raw) {
    cachedLayout = DEFAULT_TASK_LAYOUT;
    return cachedLayout;
  }
  try {
    cachedLayout = parseTaskLayout(JSON.parse(raw) as unknown);
  } catch {
    cachedLayout = DEFAULT_TASK_LAYOUT;
  }
  return cachedLayout;
}

/** 持久化并广播新的任务排版设置。@param next 下一版排版配置。@returns 无返回值。 */
export function writeTaskLayout(next: TaskLayoutSettings): void {
  const sanitized = parseTaskLayout(next);
  const serialized = JSON.stringify(sanitized);
  cachedLayout = sanitized;
  cachedRaw = serialized;
  try {
    localStorage.setItem(TASK_LAYOUT_STORAGE_KEY, serialized);
  } catch {
    /* 本地存储不可用时仍保留内存排版状态。 */
  }
  emitChange();
}

/** 订阅排版设置变更。@param listener 监听函数。@returns 取消订阅回调。 */
export function subscribeTaskLayout(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 更新任务列表列数模式。@param columns 目标列数。@returns 无返回值。 */
export function setTaskColumnsMode(columns: TaskColumnsMode): void {
  const current = readTaskLayout();
  if (current.columns === columns) return;
  writeTaskLayout({ ...current, columns });
}

/** 按拖拽起止任务编号更新指定周期的自定义顺序。
 * @param period 周期类型。
 * @param sourceId 被拖拽任务编号。
 * @param targetId 目标位置任务编号。
 * @returns 无返回值。
 */
export function reorderPeriodTasks(period: TaskPeriod, sourceId: string, targetId: string): void {
  const current = readTaskLayout();
  const resolved = resolveTaskOrder(period, current.order[period]);
  const nextOrder = reorderTaskIds(resolved, sourceId, targetId);
  if (nextOrder.every((id, index) => id === resolved[index])) return;
  writeTaskLayout({
    ...current,
    order: {
      ...current.order,
      [period]: isCustomTaskOrder(period, nextOrder) ? nextOrder : [],
    },
  });
}

/** 一键恢复指定周期的默认任务顺序。@param period 周期类型。@returns 无返回值。 */
export function resetPeriodTaskOrder(period: TaskPeriod): void {
  const current = readTaskLayout();
  if (current.order[period].length === 0) return;
  writeTaskLayout({
    ...current,
    order: { ...current.order, [period]: [] },
  });
}
