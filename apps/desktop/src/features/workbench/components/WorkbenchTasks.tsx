/** @file 单个周期的完整任务清单，支持未完成筛选、Pointer Events 拖拽排序与自定义列数排版。 */
import { memo, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Checkbox,
  ProgressBar,
  SectionHeader,
  SegmentedControl,
  SortableOverlay,
  usePointerSortable,
  type SegmentedOption,
} from '@zaiji/ui';
import { useTaskLayout } from '../hooks/useTaskLayout';
import { fengmoTaskDetail } from '../model/fengmo-schedule';
import { workbenchTasks } from '../model/tasks';
import type { TaskPeriod } from '../model/types';
import type { TaskColumnsMode } from '../services/task-layout-store';
import { TaskDragGhost } from './TaskDragGhost';
import { TaskRow } from './TaskRow';

/** 列数分段控制器的静态选项定义，避免每次渲染重建数组。 */
const COLUMN_OPTIONS: readonly SegmentedOption<TaskColumnsMode>[] = [
  { value: '1', label: '1列' },
  { value: '2', label: '2列' },
  { value: '3', label: '3列' },
  { value: 'auto', label: '自动' },
];

/** 当前角色清单的展示与手动记录契约。 */
interface WorkbenchTasksProps {
  /** 当前面板负责的固定任务周期。 */
  readonly period: TaskPeriod;
  /** 当前角色已经勾选的编号。 */
  readonly checked: readonly string[];
  /** 缺少角色、加载或提交期间禁止写入，但仍可阅读完整清单。 */
  readonly disabled: boolean;
  /** 未恢复记录时保持未知，提交期间继续保留上次成功进度。 */
  readonly recordReady: boolean;
  /** 当前北京日期，驱动每日首领说明；周常不改变此日期。 */
  readonly today: string;
  /** 逐项切换手动记录。 */
  readonly onToggle: (id: string) => void;
}

/** 展示周期任务。@param props 固定周期、当前角色记录与勾选回调。@returns 该周期的清单面板。 */
export const WorkbenchTasks = memo(function WorkbenchTasks({
  period,
  checked,
  disabled,
  recordReady,
  today,
  onToggle,
}: WorkbenchTasksProps) {
  /** onlyPending 控制未完成筛选，默认完整展示本周期全部任务。 */
  const [onlyPending, setOnlyPending] = useState(false);
  const { columns, orderedIds, isCustomOrder, setColumns, reorder, resetOrder } =
    useTaskLayout(period);

  /** taskMap 按周期与北京日期缓存稳定任务对象引用，避免未变动行重渲染。 */
  const taskMap = useMemo(() => {
    const map = new Map(
      workbenchTasks[period].map((task) => [
        task.id,
        task.id === 'fengmo' ? { ...task, detail: fengmoTaskDetail(today) } : task,
      ]),
    );
    return map;
  }, [period, today]);

  /** resolvedTasks 依据自定义排序输出当前周期任务数组。 */
  const resolvedTasks = useMemo(
    () =>
      orderedIds
        .map((id) => taskMap.get(id))
        .filter((task): task is NonNullable<typeof task> => task !== undefined),
    [orderedIds, taskMap],
  );

  const checkedSet = useMemo(() => new Set(checked), [checked]);
  const complete = resolvedTasks.filter((task) => checkedSet.has(task.id)).length;
  /** filtered 为当前筛选条件下的可见任务列表，visibleIds 供多列 Grid FLIP 平滑让位使用。 */
  const filtered = useMemo(
    () => (onlyPending ? resolvedTasks.filter((task) => !checkedSet.has(task.id)) : resolvedTasks),
    [onlyPending, resolvedTasks, checkedSet],
  );
  const visibleIds = useMemo(() => filtered.map((task) => task.id), [filtered]);
  /** 基于原生 Pointer Events 驱动 FLIP 滑移让位与浮空归位，彻底规避 Tauri WebView2 拦截 HTML5 拖放。 */
  const { activeDrag, getItemProps, getHandleProps } = usePointerSortable({
    items: visibleIds,
    onReorder: reorder,
  });

  /** title 与外层卡片标签保持同一中文称谓；description 诚实说明手动记录口径。 */
  const title = period === 'daily' ? '每日任务' : '每周任务';
  const description =
    period === 'daily'
      ? '读取角色用于按角色隔离保存；每日清单需手动勾选，每天 0 点重置。'
      : '读取角色用于按角色隔离保存；每周清单需手动勾选，每周一 0 点重置。';

  return (
    <section className="wb-panel wb-tasks" aria-labelledby={`wb-${period}-title`}>
      <SectionHeader
        id={`wb-${period}-title`}
        title={title}
        description={description}
        actions={<Badge tone="neutral">手动记录</Badge>}
      />
      <div className="wb-task-toolbar">
        <div className="wb-progress-caption">
          <span>
            {recordReady
              ? `${period === 'daily' ? '今天' : '本周'}已完成 ${complete} / ${resolvedTasks.length} 项`
              : '读取角色并加载记录后，可勾选任务。'}
          </span>
          {recordReady && <strong>{Math.round((complete / resolvedTasks.length) * 100)}%</strong>}
        </div>
        <div className="wb-task-controls">
          <SegmentedControl
            size="compact"
            ariaLabel={`${title}排版列数`}
            value={columns}
            onChange={setColumns}
            options={COLUMN_OPTIONS}
          />
          {isCustomOrder && (
            <Button size="sm" variant="ghost" onClick={resetOrder}>
              恢复默认
            </Button>
          )}
          <Checkbox
            className="wb-pending-filter"
            checked={onlyPending}
            label="仅看未完成"
            onChange={setOnlyPending}
          />
        </div>
      </div>
      <div>
        {recordReady && (
          <ProgressBar
            className="wb-progress-bar"
            value={complete}
            max={resolvedTasks.length}
            tone={complete === resolvedTasks.length ? 'success' : 'brand'}
            height={8}
            ariaLabel={`${title}完成进度`}
          />
        )}
        <ul className="wb-task-list" data-columns={columns}>
          {filtered.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              checked={checkedSet.has(task.id)}
              disabled={disabled}
              onToggle={onToggle}
              getItemProps={getItemProps}
              getHandleProps={getHandleProps}
            />
          ))}
        </ul>
        {filtered.length === 0 && <p className="wb-task-empty">本组任务都完成了，今天辛苦了。</p>}
      </div>
      <SortableOverlay activeDrag={activeDrag}>
        {(id) => {
          const task = taskMap.get(id);
          return task ? <TaskDragGhost task={task} checked={checkedSet.has(task.id)} /> : null;
        }}
      </SortableOverlay>
    </section>
  );
});
