/** @file 订阅工作台任务列表的列数偏好与自定义拖拽排序，保证跨周期同步与稳定回调引用。 */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { TaskPeriod } from '../model/types';
import {
  isCustomTaskOrder,
  readTaskLayout,
  reorderPeriodTasks,
  resetPeriodTaskOrder,
  resolveTaskOrder,
  setTaskColumnsMode,
  subscribeTaskLayout,
  type TaskColumnsMode,
} from '../services/task-layout-store';

/** 工作台任务排版 Hook 的返回契约。 */
export interface TaskLayoutController {
  /** 当前全局任务列数模式。 */
  readonly columns: TaskColumnsMode;
  /** 当前周期经校验与补齐后的任务编号顺序。 */
  readonly orderedIds: readonly string[];
  /** 当前周期是否偏离默认顺序。 */
  readonly isCustomOrder: boolean;
  /** 切换列数模式并持久化。 */
  readonly setColumns: (next: TaskColumnsMode) => void;
  /** 将源任务拖拽移动至目标任务位置。 */
  readonly reorder: (sourceId: string, targetId: string) => void;
  /** 恢复当前周期的内置默认排序。 */
  readonly resetOrder: () => void;
}

/** 订阅指定周期的任务排版配置。
 * @param period 每日或每周周期标识。
 * @returns 列数、有序编号列表及恒定引用的更新回调。
 */
export function useTaskLayout(period: TaskPeriod): TaskLayoutController {
  const layout = useSyncExternalStore(subscribeTaskLayout, readTaskLayout, readTaskLayout);
  const rawOrder = layout.order[period];
  const orderedIds = useMemo(() => resolveTaskOrder(period, rawOrder), [period, rawOrder]);
  const isCustomOrder = useMemo(() => isCustomTaskOrder(period, rawOrder), [period, rawOrder]);

  const setColumns = useCallback((next: TaskColumnsMode) => {
    setTaskColumnsMode(next);
  }, []);

  const reorder = useCallback(
    (sourceId: string, targetId: string) => {
      reorderPeriodTasks(period, sourceId, targetId);
    },
    [period],
  );

  const resetOrder = useCallback(() => {
    resetPeriodTaskOrder(period);
  }, [period]);

  return {
    columns: layout.columns,
    orderedIds,
    isCustomOrder,
    setColumns,
    reorder,
    resetOrder,
  };
}
