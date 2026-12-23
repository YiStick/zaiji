/** @file 工作台任务拖拽时的只读浮空卡片镜像，严禁包含真实复选框或列表定位属性。 */
import { memo } from 'react';
import { UiIcon } from '@zaiji/ui';
import type { WorkbenchTask } from '../model/types';

/** 只读浮空任务镜像卡片的展示属性。 */
interface TaskDragGhostProps {
  /** 当前被抓起的任务只读快照。 */
  readonly task: WorkbenchTask;
  /** 该任务当前的已完成视觉状态。 */
  readonly checked: boolean;
}

/**
 * 渲染脱离文档流的只读任务浮空卡片，供 SortableOverlay 随光标展示。
 * @param props 被抓起任务的数据与完成态。
 * @returns 仅含静态视觉图标与文案的浮空镜像卡片。
 */
export const TaskDragGhost = memo(function TaskDragGhost({ task, checked }: TaskDragGhostProps) {
  const priorityTag = task.tag === '优先安排' && !checked;

  return (
    <div className={checked ? 'wb-task-ghost wb-task-ghost--done' : 'wb-task-ghost'}>
      <span className="wb-task-ghost-handle">
        <UiIcon name="grip-vertical" size="sm" />
      </span>
      <span className="wb-task-ghost-inner">
        <span className="wb-task-ghost-check" data-checked={checked ? 'true' : undefined}>
          {checked && <span className="wb-task-ghost-dot" />}
        </span>
        <span className="wb-task-ghost-body">
          <span className="wb-task-ghost-copy">
            <strong>{task.title}</strong>
            <span>{task.detail}</span>
          </span>
          <span className={priorityTag ? 'wb-task-tag wb-task-tag--priority' : 'wb-task-tag'}>
            {checked ? '已完成' : task.tag}
          </span>
        </span>
      </span>
    </div>
  );
});
