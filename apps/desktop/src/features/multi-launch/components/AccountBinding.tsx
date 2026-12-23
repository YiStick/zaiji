/** @file 窗口的可选账号绑定；未绑定时继续使用常规多开。 */
import { Button, ChoiceMenu } from '@zaiji/ui';
import type { MultiAccount } from '../model/multi-account-types';
import type { WindowProfile } from '../model/window-types';

/** AccountBinding 的输入与交互契约，各字段保留业务说明。 */
interface AccountBindingProps {
  /** 当前窗口和全部配置，用于避免同一档案重复绑定。 */
  profile: WindowProfile;
  profiles: WindowProfile[];
  /** 已保存的账号档案。 */ accounts: MultiAccount[];
  /** 编辑禁用及当前窗口是否运行。 */ disabled: boolean;
  running: boolean;
  /** 更新绑定以及读取当前角色。 */ onBind: (id?: string) => void;
  onIdentify: () => void;
}

/** 展示可用档案及核对角色操作，运行期间固定绑定。
 * @param props 窗口配置、账号列表、占用状态和操作回调。
 * @returns 当前窗口的账号选择区域。
 */
export function AccountBinding({
  profile,
  profiles,
  accounts,
  disabled,
  running,
  onBind,
  onIdentify,
}: AccountBindingProps) {
  /** 当前绑定及其他窗口已使用的档案。 */
  const account = accounts.find((item) => item.id === profile.accountId);
  const reserved = new Set(
    profiles.filter((item) => item.id !== profile.id).map((item) => item.accountId),
  );
  const options = [
    { value: '', label: '不绑定账号 · 常规多开' },
    ...accounts
      .filter(
        (item) =>
          item.id === profile.accountId || (item.role && !reserved.has(item.id) && !item.running),
      )
      .map((item) => ({ value: item.id, label: item.label })),
  ];
  const missing = Boolean(profile.accountId && !account);
  const locked = disabled || running || Boolean(account?.running);
  if (missing)
    options.push({ value: profile.accountId ?? '', label: '原账号档案不可用，请重新选择' });
  return (
    <div className="multi-account-binding">
      <span>绑定账号（可选）</span>
      {locked ? (
        <p>{account?.label ?? (missing ? '原账号档案不可用' : '常规启动')}</p>
      ) : (
        <ChoiceMenu
          ariaLabel="绑定账号"
          size="sm"
          className="multi-binding-choice"
          options={options}
          value={profile.accountId ?? ''}
          onChange={(value) => onBind(value || undefined)}
        />
      )}
      {missing && (
        <small className="multi-account-error">
          请恢复原档案或重新选择；启动时不会自动改用其他账号。
        </small>
      )}
      {account && (running || !account.role) && (
        <div className="multi-account-identity">
          <small>
            {account.role
              ? `上次核对：${account.role.name}`
              : '角色尚未核对；首次启动后请在游戏中登录。'}
          </small>
          {running && (
            <Button variant="secondary" size="sm" disabled={disabled} onClick={onIdentify}>
              读取并核对角色
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
