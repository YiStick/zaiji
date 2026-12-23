/** @file 管理可选账号档案的新增、备注修改与记录移除。 */
import { useEffect, useState } from 'react';
import { Button, ConfirmDialog } from '@zaiji/ui';
import type { RoleIdentity } from '../../../shared/identity/role-identity';
import type { useMultiAccounts } from '../hooks/useMultiAccounts';
import type { WindowProfile } from '../model/window-types';
import { AccountBindingSetup } from './AccountBindingSetup';
import { MultiSetupDialog } from './MultiSetupDialog';

/** MultiAccountsPanel 的输入与交互契约，各字段保留业务说明。 */
interface MultiAccountsPanelProps {
  /** 档案命令、运行状态以及当前窗口配置。 */
  controller: ReturnType<typeof useMultiAccounts>;
  profiles: WindowProfile[];
  /** 启动队列等操作期间暂停修改。 */ disabled: boolean;
  /** 绑定窗口的目录、显示偏好和已读取角色模板。 */ root: string;
  highDpi: boolean;
  roles: RoleIdentity[];
  /** 常驻页切走时关闭账号管理和确认弹框。 */ active: boolean;
}

/** 管理账号备注并说明首次登录与常规多开的使用方式。
 * @param props 档案控制器与窗口绑定，用于阻止移除仍被引用的档案。
 * @returns 顶部账号档案入口及其管理弹框。
 */
export function MultiAccountsPanel({
  controller,
  profiles,
  disabled,
  root,
  highDpi,
  roles,
  active,
}: MultiAccountsPanelProps) {
  /** 待移除记录；账号备注由角色和中文区服自动生成。 */
  const [removing, setRemoving] = useState<string | null>(null);
  const busy = disabled || controller.busy || !controller.loaded;
  /** summary 仅在档案加载成功后显示真实数量。 */
  const summary = controller.loaded
    ? `已保存 ${controller.accounts.length} 个`
    : controller.error || '正在加载档案…';
  useEffect(() => {
    if (!active) setRemoving(null);
  }, [active]);
  return (
    <MultiSetupDialog title="账号档案（可选）" summary={summary} active={active} wide>
      <div className="multi-accounts">
        <p>固定账号时，完成扫码绑定后在对应窗口的「窗口设置」中选择账号。</p>
        <AccountBindingSetup
          root={root}
          highDpi={highDpi}
          roles={roles}
          controller={controller}
          disabled={disabled}
        />
        <div className="multi-account-list">
          {controller.accounts.map((account) => {
            /** 当前档案被引用时，要求先解除窗口绑定再移除记录。 */
            const bound = profiles.some((profile) => profile.accountId === account.id);
            return (
              <article className="multi-account-row" key={account.id}>
                <div>
                  <strong>{account.label}</strong>
                  <small>
                    {account.running ? '进程运行中' : '未运行'} ·{' '}
                    {account.role ? `已绑定角色：${account.role.name}` : '等待扫码绑定'}
                  </small>
                </div>
                <div className="multi-actions">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy || account.running || bound}
                    title={bound ? '请先解除窗口绑定' : '移除记录并保留登录目录'}
                    onClick={() => setRemoving(account.id)}
                  >
                    移除档案
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
        <p>
          账号失效时，在对应游戏窗口重新登录，档案绑定继续保留。移除档案只移除记录，保留登录目录。
        </p>
        {controller.error && (
          <p role="alert" className="notice error">
            {controller.error}
          </p>
        )}
        {controller.message && <p role="status">{controller.message}</p>}
        {active && removing && (
          <ConfirmDialog
            open
            title="移除账号档案记录？"
            description="将移除这个档案的备注和角色核对记录，保留游戏登录目录。此操作不会退出或删除游戏账号。"
            onClose={() => setRemoving(null)}
            onConfirm={() => controller.remove(removing)}
          />
        )}
      </div>
    </MultiSetupDialog>
  );
}
