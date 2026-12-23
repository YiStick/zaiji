/** @file 单角色原地重新读取弹框：复用 @zaiji/ui Badge 与 NoticeBanner 展示自动匹配与实时进度。 */
import { AccountRoleAvatar } from '@zaiji/game-assets';
import { Badge, Button, Dialog, NoticeBanner, ProgressBarBlock } from '@zaiji/ui';
import { resolveRoleAvatarFrameUrl } from '../../../shared/identity/role-avatar';
import type { SingleRoleReadAccount } from '../hooks/useSingleRoleRead';
import { useSingleRoleRead } from '../hooks/useSingleRoleRead';
import type { ManagedRoleBinding } from '../model/single-role-target';
import {
  formatClientChoiceLabel,
  formatTargetRoleDisplay,
  SINGLE_ROLE_MATCH_REASON_LABEL,
} from '../model/single-role-target';
import { SingleRoleReadFooter } from './SingleRoleReadFooter';
import '../single-role-read.css';

/** SingleRoleReadDialog 的输入与关闭回调契约。 */
export interface SingleRoleReadDialogProps {
  /** 应用共享的账号读取状态与原生检测、单读操作。 */
  readonly account: SingleRoleReadAccount;
  /** 可选的多开账号绑定记录，用于匹配托管窗口。 */
  readonly managedBindings?: readonly ManagedRoleBinding[];
  /** 关闭弹框时停留在当前页面，不跳转至数据档案。 */
  readonly onClose: () => void;
}

/**
 * 渲染当前角色的原地单读弹框：自动检测、单窗直读、多窗点选、实时进度条与完成反馈。
 * @param props 共享账号状态、可选多开绑定与关闭回调。
 * @returns 单角色读取模态弹框。
 */
export function SingleRoleReadDialog({
  account,
  managedBindings,
  onClose,
}: SingleRoleReadDialogProps) {
  /** state 统一驱动检测、匹配、单读与重试状态机。 */
  const state = useSingleRoleRead({ account, managedBindings });
  const { stage, isBusy, targetPid, targetClient, matchReason, candidates, progressModel } = state;
  /** roleDisplay 为弹框顶部展示的目标角色名称、区服与角色编号。 */
  const roleDisplay = formatTargetRoleDisplay(state.displaySnapshot);
  /** simulated 区分网页联调与桌面真实读取。 */
  const simulated = account.readMode === 'preview';
  /** targetWindowTitle 为当前命中窗口的展示标题。 */
  const targetWindowTitle = targetClient?.window_title?.trim();

  return (
    <Dialog
      open
      title="重新读取当前角色"
      className="single-role-read-dialog"
      closable={!isBusy}
      closeLabel="关闭"
      onClose={onClose}
      footer={
        <SingleRoleReadFooter
          stage={stage}
          isBusy={isBusy}
          onRescan={state.rescan}
          onRetry={state.retry}
          onClose={onClose}
        />
      }
    >
      <section className="single-role-target" aria-label="目标角色">
        <div className="single-role-target-main">
          {state.displaySnapshot && (
            <AccountRoleAvatar
              name={state.displaySnapshot.name}
              avatarUrl={state.displaySnapshot.avatar_url}
              frameUrl={resolveRoleAvatarFrameUrl(state.displaySnapshot)}
              size="sm"
            />
          )}
          <div className="single-role-target-info">
            <strong>{roleDisplay.name}</strong>
            <span className="single-role-target-meta">
              {roleDisplay.serverText}
              {roleDisplay.shortIdText ? ` · ${roleDisplay.shortIdText}` : ''}
            </span>
          </div>
        </div>
        <Badge
          tone={
            stage === 'success'
              ? 'success'
              : stage === 'failed' || stage === 'scan-error'
                ? 'danger'
                : stage === 'partial' || stage === 'ambiguous'
                  ? 'warning'
                  : 'brand'
          }
        >
          {progressModel.badge}
        </Badge>
      </section>

      {simulated && (
        <NoticeBanner tone="info">浏览器联调 · 模拟客户端，结果仅在本次预览中显示。</NoticeBanner>
      )}

      {progressModel.visible && (
        <ProgressBarBlock
          label={progressModel.label}
          progressLabel="单角色读取进度"
          value={progressModel.percent}
          max={100}
          variant="surface"
          className="single-role-progress"
        >
          {matchReason && targetPid != null && (
            <p className="single-role-progress-detail">
              {SINGLE_ROLE_MATCH_REASON_LABEL[matchReason]}
              {targetWindowTitle ? `：${targetWindowTitle}` : ''}（PID {targetPid}）
            </p>
          )}
          {stage === 'reading' && !simulated && (
            <p className="single-role-progress-detail">
              读取时 Windows 可能请求管理员授权，请留意系统提示。
            </p>
          )}
          {stage === 'success' && (
            <p className="single-role-progress-detail">
              顶部角色与当前页面数据已自动更新，可关闭此窗口继续查看。
            </p>
          )}
          {stage === 'partial' && (
            <p className="single-role-progress-detail">
              部分分类读取失败，已自动更新其余可用分类数据。
            </p>
          )}
        </ProgressBarBlock>
      )}

      {stage === 'ambiguous' && (
        <section className="single-role-picker">
          <p className="single-role-picker-hint">
            检测到 {candidates.length}{' '}
            个运行中的游戏窗口，无法自动唯一确认目标角色。请点击对应窗口立即单读：
          </p>
          <ul className="single-role-client-list" aria-label="选择要读取的游戏窗口">
            {candidates.map((client, index) => {
              /** snapshot 用于展示该进程此前已读取过的角色提示。 */
              const snapshot = account.snapshots[client.pid];
              const label = formatClientChoiceLabel(client, index, snapshot);
              const knownName = snapshot?.name?.trim();
              const showKnownName = Boolean(knownName && knownName !== label);
              return (
                <li key={client.pid}>
                  <Button
                    size="auto"
                    variant="ghost"
                    className="single-role-client-btn"
                    disabled={isBusy}
                    onClick={() => state.selectClient(client.pid)}
                  >
                    <span className="single-role-client-main">
                      <strong>{label}</strong>
                      <small>
                        PID {client.pid}
                        {showKnownName ? ` · 已读角色：${knownName}` : ''}
                      </small>
                    </span>
                    <span className="single-role-client-action">读取此窗口</span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {stage === 'empty' && (
        <div className="single-role-empty" role="status">
          <strong>未检测到运行中的游戏窗口</strong>
          <p>未检测到运行中的游戏窗口，请先启动游戏后重试。</p>
        </div>
      )}

      {(stage === 'failed' || stage === 'scan-error') && (
        <div className="notice error single-role-error" role="alert">
          <strong>{stage === 'scan-error' ? '检测游戏窗口失败' : '角色数据读取失败'}</strong>
          <p>{state.errorMessage}</p>
          {stage === 'failed' && (
            <p className="single-role-error-hint">
              原有角色档案已保留，可点击「重试」再次读取，或点击「重新检测」刷新运行窗口。
            </p>
          )}
        </div>
      )}
    </Dialog>
  );
}
