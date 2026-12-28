/** @file 用已读取角色或新扫码建立账号绑定，并引导用户在庭院完成身份核对。 */
import { useState } from 'react';
import { Button, ChoiceMenu, Input } from '@zaiji/ui';
import type { RoleIdentity } from '../../../shared/identity/role-identity';
import { roleIdentityLabel } from '../../../shared/identity/role-identity';
import { useAccountBinding } from '../hooks/useAccountBinding';
import type { useMultiAccounts } from '../hooks/useMultiAccounts';

/** AccountBindingSetup 的输入与交互契约，各字段保留业务说明。 */
interface AccountBindingSetupProps {
  /** 游戏安装目录与新窗口偏好。 */ root: string;
  highDpi: boolean;
  /** 已读取角色与档案命令。 */ roles: RoleIdentity[];
  controller: ReturnType<typeof useMultiAccounts>;
  /** 常规启动队列期间暂停打开绑定窗口。 */ disabled: boolean;
}

/** 提供独立的扫码绑定流程，不占用或自动修改常规窗口配置。
 * @param props 游戏目录、已读取角色、档案控制器及忙碌状态。
 * @returns 新建绑定表单和进行中的绑定窗口提示。
 */
export function AccountBindingSetup({
  root,
  highDpi,
  roles,
  controller,
  disabled,
}: AccountBindingSetupProps) {
  /** 角色模板只决定预期身份，空值表示扫码后识别新角色。 */
  const [selected, setSelected] = useState('');
  const binding = useAccountBinding(root, highDpi, controller.refresh);
  const expected = roles.find((role) => `${role.server_id}:${role.short_id}` === selected) ?? null;
  const busy = disabled || controller.busy || binding.busy || !controller.loaded;
  /** 跟踪当前运行中的绑定窗口；已核实转正的窗口不再阻塞后续新账号扫码绑定。 */
  const active = controller.accounts.filter(
    (account) =>
      account.binding_window_id &&
      account.running &&
      account.window_id === account.binding_window_id,
  );
  const inProgress = active.filter((account) => !account.binding_verified);
  const unfinished = controller.accounts.filter((account) => !account.role && !account.running);
  const options = [
    { value: '', label: '扫码绑定新账号' },
    ...roles.map((role) => ({
      value: `${role.server_id}:${role.short_id}`,
      label: roleIdentityLabel(role),
    })),
  ];
  return (
    <div className="multi-binding-setup">
      <p>选择已读取角色可以自动填写核对信息。随后会单独打开游戏窗口，请自行扫码登录并进入庭院。</p>
      <form
        className="multi-account-form"
        onSubmit={(event) => {
          event.preventDefault();
          void binding.start('', expected);
        }}
      >
        <div className="multi-binding-source">
          <span>绑定来源</span>
          {busy || inProgress.length > 0 ? (
            <p>{expected?.name ?? '扫码绑定新账号'}</p>
          ) : (
            <ChoiceMenu
              ariaLabel="绑定来源"
              size="sm"
              className="multi-binding-choice"
              options={options}
              value={selected}
              onChange={setSelected}
            />
          )}
        </div>
        <label>
          账号备注（自动生成）
          <Input
            readOnly
            controlSize="sm"
            value={expected ? roleIdentityLabel(expected) : ''}
            placeholder="角色名称-区服中文名称"
          />
        </label>
        <Button
          variant="primary"
          size="sm"
          type="submit"
          disabled={busy || inProgress.length > 0 || controller.accounts.length >= 50}
        >
          打开扫码绑定窗口
        </Button>
      </form>
      {active.map((account) => (
        <div
          className={`multi-binding-progress${account.binding_verified ? ' is-complete' : ''}`}
          key={account.id}
        >
          <strong>
            {account.binding_verified
              ? `绑定完成：${account.role?.name ?? account.label}`
              : `正在绑定：${account.label}`}
          </strong>
          <p>
            {account.binding_verified
              ? '账号已保存，当前游戏窗口已无损保留并可直接继续游玩。'
              : '请在独立游戏窗口扫码并进入庭院。程序正在后台监听，成功后会自动保存并无损保留窗口继续运行。'}
          </p>
          {account.expected_role && !account.binding_verified && (
            <small>
              待核对角色：{roleIdentityLabel(account.expected_role)}。实际角色不一致时不会完成绑定。
            </small>
          )}
          {account.binding_error && (
            <p role="alert" className="notice error">
              {account.binding_error}
            </p>
          )}
        </div>
      ))}
      {unfinished.length > 0 && (
        <div className="multi-binding-drafts">
          {unfinished.map((account) => (
            <div key={account.id}>
              <span>{account.label} · 绑定尚未完成</span>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy || inProgress.length > 0}
                onClick={() => {
                  void binding.start(account.label, account.expected_role ?? null, account);
                }}
              >
                继续绑定
              </Button>
            </div>
          ))}
        </div>
      )}
      {binding.error && (
        <p role="alert" className="notice error">
          {binding.error}
        </p>
      )}
      {binding.message && (
        <p role="status" className="multi-binding-result">
          {binding.message}
        </p>
      )}
    </div>
  );
}
