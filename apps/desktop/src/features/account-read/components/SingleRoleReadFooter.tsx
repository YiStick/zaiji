/** @file 单角色原地读取弹框底部操作区，复用 @zaiji/ui Button 按阶段展示检测、重试与完成按钮。 */
import { Button } from '@zaiji/ui';
import type { SingleRoleReadStage } from '../model/single-role-progress';

/** SingleRoleReadFooter 的输入契约。 */
interface SingleRoleReadFooterProps {
  /** 当前流程阶段。 */
  readonly stage: SingleRoleReadStage;
  /** 是否存在未完成的检测或读取任务。 */
  readonly isBusy: boolean;
  /** 重新检测游戏窗口回调。 */
  readonly onRescan: () => void;
  /** 重试或再次读取回调。 */
  readonly onRetry: () => void;
  /** 关闭弹框回调。 */
  readonly onClose: () => void;
}

/**
 * 根据当前阶段渲染单角色读取弹框的底部操作按钮或进行中提示。
 * @param props 阶段状态、忙碌标记与操作回调。
 * @returns 弹框底部操作节点。
 */
export function SingleRoleReadFooter({
  stage,
  isBusy,
  onRescan,
  onRetry,
  onClose,
}: SingleRoleReadFooterProps) {
  if (isBusy) {
    return <span className="single-role-footer-hint">读取进行中，请勿关闭游戏窗口…</span>;
  }
  if (stage === 'success' || stage === 'partial') {
    return (
      <div className="single-role-footer-actions">
        <Button size="sm" variant="secondary" onClick={onRetry}>
          再次读取
        </Button>
        <Button size="sm" variant="primary" onClick={onClose}>
          完成
        </Button>
      </div>
    );
  }
  if (stage === 'failed') {
    return (
      <div className="single-role-footer-actions">
        <Button size="sm" variant="secondary" onClick={onRescan}>
          重新检测
        </Button>
        <Button size="sm" variant="primary" onClick={onRetry}>
          重试
        </Button>
      </div>
    );
  }
  return (
    <Button size="sm" variant={stage === 'ambiguous' ? 'secondary' : 'primary'} onClick={onRescan}>
      重新检测
    </Button>
  );
}
