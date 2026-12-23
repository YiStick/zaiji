/** @file 在同一弹框完成客户端检测、勾选、读取和查看结果，复用 @zaiji/ui Button、Badge 与 NoticeBanner。 */
import { Badge, Button, Dialog, NoticeBanner } from '@zaiji/ui';
import type { AccountReadState } from '../overview';
import { AccountClientList } from './AccountClientList';
import { AccountTaskProgress } from './AccountTaskProgress';
import '../account-connection.css';

/** 弹框不直接访问原生读取器，绑定到应用的共享任务。 */
interface AccountConnectionDialogProps {
  /** 已检测的客户端与本轮原生任务状态。 */
  readonly account: Pick<
    AccountReadState,
    | 'busy'
    | 'clients'
    | 'selected'
    | 'toggleClient'
    | 'selectAll'
    | 'status'
    | 'snapshots'
    | 'activePid'
    | 'task'
    | 'progress'
    | 'error'
    | 'read'
    | 'readMode'
    | 'scan'
    | 'selectAccount'
  >;
  /** 完成或关掉弹框时返回档案。 */
  readonly onClose: () => void;
}

/** 显示权限提示和逐项操作。@param props 共享读取状态及关闭入口。@returns 连接与读取弹框。 */
export function AccountConnectionDialog({ account, onClose }: AccountConnectionDialogProps) {
  /** 本轮扫描尚未成功时隐藏旧检测列表，避免向过期客户端发起读取。 */
  const { busy, error, progress, task, selected, readMode } = account;
  const simulated = readMode === 'preview';
  const detectionFailed = Boolean(error && !progress);
  const clients = task === 'scan' || detectionFailed ? null : account.clients;
  const hasClients = Boolean(clients?.length);

  /** 选中已有快照后返回页面。@param pid 快照的进程标识。@returns 无返回值。 */
  function viewAccount(pid: number): void {
    account.selectAccount(pid);
    onClose();
  }

  return (
    <Dialog
      open
      title="检测游戏客户端"
      className="account-connection-dialog"
      size="xl"
      closable={!busy}
      closeLabel="关闭"
      onClose={onClose}
      footer={
        <>
          <Button size="sm" variant="secondary" disabled={busy} onClick={account.scan}>
            重新检测
          </Button>
          {hasClients && (
            <div className="account-connection-actions">
              <Badge tone="brand">已选 {selected.length} 个</Badge>
              <Button
                size="sm"
                variant="primary"
                disabled={busy || !selected.length}
                onClick={() => account.read(selected)}
              >
                读取选中账号
              </Button>
            </div>
          )}
        </>
      }
    >
      {simulated && (
        <NoticeBanner tone="info">浏览器联调 · 模拟客户端，结果仅在本次预览中显示。</NoticeBanner>
      )}
      <AccountTaskProgress account={account} />
      {error && <NoticeBanner tone="danger">{error}</NoticeBanner>}
      {clients &&
        (clients.length ? (
          <>
            {!progress && (
              <div className="account-connection-found">
                <strong>
                  检测到 {clients.length} 个{simulated ? '模拟' : ''}客户端
                </strong>
                <p>
                  {simulated
                    ? '勾选客户端即可演示读取。'
                    : '勾选需要读取的客户端。读取时 Windows 可能请求管理员授权。'}
                </p>
              </div>
            )}
            <AccountClientList clients={clients} account={account} onView={viewAccount} />
          </>
        ) : (
          <div className="account-connection-found" role="status">
            <strong>未检测到游戏客户端</strong>
            <p>打开游戏并登录后，点击「重新检测」。</p>
          </div>
        ))}
    </Dialog>
  );
}
