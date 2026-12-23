/**
 * @file 将已读取或本地恢复的角色转换为公共切换器选项，主玩号置顶并挂载一键星标控制。
 */
import { RoleSwitcher, type RolePrimaryControl } from '@zaiji/game-assets';
import { formatRoleServer } from '../../../shared/catalog/servers';
import { resolveSnapshotAccountKey } from '../../../shared/identity/account-key';
import { resolveRoleAvatarFrameUrl } from '../../../shared/identity/role-avatar';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { sortSnapshotEntries } from '../model/account-snapshots';

/** 当前快照缺少稳定身份时用于提示禁用原因的固定说明。 */
const MISSING_IDENTITY_REASON = '当前角色缺少区服或角色编号，暂无法设为主玩号';

/** AccountSwitcher 的输入与交互契约，各字段保留业务说明。 */
interface AccountSwitcherProps {
  /** 按内部角色编号索引的快照，本地恢复记录允许负编号。 */
  snapshots: Record<
    number,
    Pick<
      AccountSnapshot,
      | 'name'
      | 'server_id'
      | 'old_server_id'
      | 'short_id'
      | 'avatar_url'
      | 'avatar_frame_id'
      | 'avatar_frame_item_id'
    >
  >;
  /** 当前展示的内部角色编号。 */
  activePid: number | null;
  /** 当前持久化的主玩号稳定身份键（`server_id:short_id`）。 */
  primaryAccountKey?: string | null;
  /** 切换查看的账号。 */
  selectAccount: (pid: number) => void;
  /** 切换指定稳定身份键的主玩状态；未传入时不渲染星标按钮。 */
  onTogglePrimaryAccount?: (accountKey: string) => void;
  /** 无档案时进入数据档案页。 */
  onReading: () => void;
}

/**
 * 展示已读取账号的切换选项，主玩号置顶展示 `[主玩] ` 前缀并提供一键星标切换。
 * @param props 账号快照、当前进程、主玩号状态及交互回调。
 * @returns 统一角色切换器；没有角色时展示明确空状态。
 */
export function AccountSwitcher({
  snapshots,
  activePid,
  primaryAccountKey = null,
  selectAccount,
  onTogglePrimaryAccount,
  onReading,
}: AccountSwitcherProps) {
  /** accounts 按主玩号置顶、其余保持原序排列。 */
  const accounts = sortSnapshotEntries(snapshots, primaryAccountKey);
  /** activeSnapshot 与 activeKey 用于构造当前角色的一键主玩星标状态。 */
  const activeSnapshot = activePid != null ? snapshots[activePid] : undefined;
  const activeKey = resolveSnapshotAccountKey(activeSnapshot);
  /** primaryControl 仅在存在角色且调用方启用主玩操作时生成。 */
  let primaryControl: RolePrimaryControl | undefined;
  if (onTogglePrimaryAccount && accounts.length > 0) {
    if (activeKey) {
      primaryControl = {
        isPrimary: primaryAccountKey === activeKey,
        disabled: false,
        onToggle: () => onTogglePrimaryAccount(activeKey),
      };
    } else {
      primaryControl = {
        isPrimary: false,
        disabled: true,
        disabledReason: MISSING_IDENTITY_REASON,
        onToggle: () => {},
      };
    }
  }
  return (
    <RoleSwitcher
      onRead={onReading}
      value={String(activePid ?? '')}
      onChange={(pid) => selectAccount(Number(pid))}
      primaryControl={primaryControl}
      options={accounts.map(([pid, account]) => {
        /** key 判断当前选项是否为主玩号，命中时添加清晰前缀标识。 */
        const key = resolveSnapshotAccountKey(account);
        const prefix = primaryAccountKey && key === primaryAccountKey ? '[主玩] ' : '';
        const serverText = formatRoleServer(account.server_id, account.old_server_id);
        const shortIdText = account.short_id != null ? ` · ${account.short_id}` : '';
        return {
          value: pid,
          label: `${prefix}${account.name ?? '未识别角色'} · ${serverText}${shortIdText}`,
          avatarName: account.name,
          avatarUrl: account.avatar_url,
          frameUrl: resolveRoleAvatarFrameUrl(account),
        };
      })}
    />
  );
}
