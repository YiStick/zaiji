/** @file 单项任务的整行勾选、Pointer Events 拖拽排序抓手与文字状态，使用 memo 隔离相邻任务重渲染。 */
import { memo } from 'react';
import {
  Checkbox,
  DragHandle,
  type PointerSortableHandleProps,
  type PointerSortableItemProps,
} from '@zaiji/ui';
import type { WorkbenchTask } from '../model/types';

/** 清单行只负责展示、手动勾选与指针拖拽排布属性绑定。 */
interface TaskRowProps {
  /** 参考攻略概括的任务。 */
  readonly task: WorkbenchTask;
  /** 当前角色是否已手动记录为完成。 */
  readonly checked: boolean;
  /** 禁止未加载角色或加载失败时写入。 */
  readonly disabled: boolean;
  /** 按编号切换状态，由父组件隔离角色记录。 */
  readonly onToggle: (id: string) => void;
  /** 生成列表项排序定位与拖拽状态属性的稳定函数引用。 */
  readonly getItemProps?: (id: string) => PointerSortableItemProps;
  /** 生成拖拽抓手指针事件与触控样式的稳定函数引用。 */
  readonly getHandleProps?: (id: string) => PointerSortableHandleProps;
}

/** 展示可整行勾选与指针拖拽排序的任务。
 * @param props 任务数据、勾选状态及指针拖拽排序绑定器。
 * @returns 基于 @zaiji/ui Checkbox 与 DragHandle 的任务卡片行。
 */
export const TaskRow = memo(function TaskRow({
  task,
  checked,
  disabled,
  onToggle,
  getItemProps,
  getHandleProps,
}: TaskRowProps) {
  const itemProps = getItemProps?.(task.id);
  const handleProps = getHandleProps?.(task.id);
  const rowClassName = checked ? 'wb-task wb-task--done' : 'wb-task';

  return (
    <li
      className={rowClassName}
      data-task-id={task.id}
      {...itemProps}
      data-drag-settled={itemProps?.['data-drag-settled']}
      style={itemProps?.style}
    >
      {handleProps && (
        <DragHandle
          className="wb-task-handle"
          label={`拖拽调整「${task.title}」顺序`}
          {...handleProps}
        />
      )}
      <Checkbox
        className="wb-task-row"
        checked={checked}
        disabled={disabled}
        ariaLabel={task.title}
        onChange={() => onToggle(task.id)}
        label={
          <span className="wb-task-content">
            <span className="wb-task-copy">
              <strong>{task.title}</strong>
              <span>{task.detail}</span>
            </span>
            <span
              className={`wb-task-tag${task.tag === '优先安排' && !checked ? ' wb-task-tag--priority' : ''}`}
            >
              {checked ? '已完成' : task.tag}
            </span>
          </span>
        }
      />
    </li>
  );
});
