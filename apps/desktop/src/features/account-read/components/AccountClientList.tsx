/** @file 连接弹框内的客户端清单，复用 @zaiji/ui Badge 与 Button 保留批选、单读和每项结果。 */
import { Badge, Button, Checkbox } from '@zaiji/ui';
import type { ClientStatus, GameClient } from '../../../shared/types/account-types';
import type { AccountReadState } from '../overview';

/** 清单接收刚检测成功的客户端，不处理错误或进度弹层。 */
interface AccountClientListProps {
  /** 本轮有效的客户端。 */
  readonly clients: readonly GameClient[];
  /** 当前勾选、读取状态和已有快照。 */
  readonly account: Pick<
    AccountReadState,
    | 'selected'
    | 'busy'
    | 'snapshots'
    | 'status'
    | 'activePid'
    | 'toggleClient'
    | 'selectAll'
    | 'read'
  >;
  /** 返回已保存的账号。 */
  readonly onView: (pid: number) => void;
}

/** 读取器状态的短标签，错误详情展示在角色附近。 */
const CLIENT_STATE_LABEL: Record<ClientStatus['state'], string> = {
  reading: '读取中',
  failed: '读取失败',
  partial: '部分已读取',
  success: '已读取',
};

/** 展示可阅读的客户端选择和结果。@param props 有效清单与操作。@returns 复选框和状态列表。 */
export function AccountClientList({ clients, account, onView }: AccountClientListProps) {
  /** busy 时保留勾选反馈并锁定操作。 */
  const { selected, busy, snapshots, status, activePid, toggleClient, selectAll, read } = account;
  const allSelected = selected.length === clients.length;
  return (
    <>
      <Checkbox
        className="account-client-choice account-client-select-all"
        checked={allSelected}
        indeterminate={!allSelected && selected.length > 0}
        onChange={selectAll}
        disabled={busy}
        label="全选"
      />
      <ul className="account-client-list" aria-label="检测到的游戏客户端" tabIndex={0}>
        {clients.map(({ pid, window_title }, index) => {
          /** 标题是本轮检测的窗口标签；快照角色名与读取状态独立。 */
          const snapshot = snapshots[pid];
          const title = window_title?.trim();
          const role = snapshot?.name;
          const label = title || role || `阴阳师客户端 ${index + 1}`;
          const showRole = role && title && role !== title && !title.startsWith(`${role}-`);
          const state = status[pid];
          const failed = state?.state === 'failed';
          return (
            <li key={pid} className="account-client-row">
              <Checkbox
                className="account-client-choice account-client-identity"
                checked={selected.includes(pid)}
                disabled={busy}
                onChange={() => toggleClient(pid)}
                ariaLabel={`选择 ${label}`}
                label={
                  <span>
                    <strong>{label}</strong>
                    {showRole && <small>读取角色 {role}</small>}
                    {failed && state.error && (
                      <small className="account-client-error">{state.error}</small>
                    )}
                    {failed && snapshot && <small>可查看上次成功的档案</small>}
                  </span>
                }
              />
              <Badge
                tone={
                  state?.state === 'failed'
                    ? 'danger'
                    : state?.state === 'success'
                      ? 'success'
                      : state?.state === 'partial'
                        ? 'warning'
                        : 'neutral'
                }
              >
                {state ? CLIENT_STATE_LABEL[state.state] : '运行中'}
              </Badge>
              <div className="account-client-actions">
                {snapshot && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onView(pid)}
                    disabled={busy || activePid === pid}
                  >
                    查看账号
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => read([pid])} disabled={busy}>
                  {failed ? '重试读取' : '读取账号'}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
