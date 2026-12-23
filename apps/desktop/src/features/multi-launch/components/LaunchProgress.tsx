/** @file 展示游戏窗口启动队列的真实进度和当前阶段。 */
import { TaskProgressDialog } from '@zaiji/ui';

/** 启动和最终排列的进度快照。 */
export interface LaunchProgressValue {
  /** 队列总数、已创建进程数量和已通过尺寸确认的窗口数量。 */ total: number;
  created: number;
  ready: number;
  /** 当前窗口在队列中的序号与显示名称。 */ current: number;
  title: string;
  /** 真实执行阶段，完成最终排列才计入最后一步。 */ stage: string;
  layoutDone: boolean;
  /** 本轮最初计划启动的勾选窗口数；中途创建失败时用于与已创建数对照展示。 */
  requested?: number;
  /** 创建阶段提前中止时的首个失败原因；有值时立即在进度框内展示。 */
  creationFailure?: string;
}

/** LaunchProgress 的输入与交互契约，各字段保留业务说明。 */
interface LaunchProgressProps {
  /** 当前启动队列状态。 */ value: LaunchProgressValue;
  /** 批量队列可取消尚未创建的进程；单窗不提供此操作。 */ onCancel?: () => void;
}

/** 展示队列的真实完成数。@param props 当前队列与实际取消操作。@returns 共用模态进度框。 */
export function LaunchProgress({ value, onCancel }: LaunchProgressProps) {
  /** 创建和尺寸确认分别计步，全部最终排列完成才计入最后一步。 */
  const completed = value.created + value.ready + (value.layoutDone ? 1 : 0);
  const steps = value.total * 2 + 1;
  const hasFailure = Boolean(value.creationFailure);
  const planned = value.requested && value.requested > value.total ? value.requested : value.total;
  const activeCancel = hasFailure ? undefined : onCancel;
  const note = hasFailure
    ? '后续启动已因创建失败中止，正在继续完成已创建窗口的尺寸确认和排列。'
    : activeCancel
      ? '全部窗口就绪后统一排列。取消只停止后续启动，已创建的游戏窗口会继续完成尺寸确认和排列。'
      : '正在确认游戏窗口尺寸并应用排列方案，请稍候。';
  return (
    <TaskProgressDialog
      open
      title="正在启动并排列窗口"
      stageText={value.stage}
      progressLabel="窗口启动与排列进度"
      value={completed}
      max={steps}
      running
      error={value.creationFailure ? `后续启动已中止：${value.creationFailure}` : undefined}
      onCancel={activeCancel}
      cancelLabel="取消后续启动"
      note={note}
    >
      <div className="task-progress-counts">
        <span>
          已创建 {value.created} / {planned}
        </span>
        <span>
          已就绪 {value.ready} / {value.total} 个窗口
        </span>
      </div>
      {value.title && <p>{value.title}</p>}
    </TaskProgressDialog>
  );
}
