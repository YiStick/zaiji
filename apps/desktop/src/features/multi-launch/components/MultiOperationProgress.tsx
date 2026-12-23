/** @file 对未包含启动队列进度的目录、关闭与布局操作提供同一阻塞式任务提示。 */
import { TaskProgressDialog } from '@zaiji/ui';

/** 多开独立操作状态。 */
interface MultiOperationProgressProps {
  /** 原生操作标记与尺寸、排列状态。 */ busy: string;
  layoutBusy: boolean;
}

/** 展示独立操作进度；短时窗口前置不弹出阻塞模态，避免抢夺前台焦点。@param props 实际异步状态。@returns 完成时自动卸载的模态。 */
export function MultiOperationProgress({ busy, layoutBusy }: MultiOperationProgressProps) {
  if ((!busy || busy === 'front') && !layoutBusy) return null;
  const title =
    busy === 'directory'
      ? '正在选择并检查游戏目录'
      : busy === 'close'
        ? '正在关闭游戏窗口'
        : layoutBusy
          ? '正在调整窗口布局'
          : '正在处理游戏窗口';
  return (
    <TaskProgressDialog
      open
      title={title}
      stageText="正在等待原生操作完成…"
      progressLabel="窗口操作进度"
      running
      note="操作完成后自动恢复界面，请勿重复提交。"
    />
  );
}
