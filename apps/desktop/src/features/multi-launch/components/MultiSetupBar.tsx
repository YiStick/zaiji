/** @file 统一排列目录、声音与画面和账号档案三个顶部入口。 */
import type { RoleIdentity } from '../../../shared/identity/role-identity';
import type { useMultiAccounts } from '../hooks/useMultiAccounts';
import type { Saved } from '../services/window-config';
import { GameDirectory } from './GameDirectory';
import { MultiAccountsPanel } from './MultiAccountsPanel';
import { MultiPresetsPanel } from './MultiPresetsPanel';
import { WindowPreferences } from './WindowPreferences';

/** 设置栏只使用当前多开工作区已有的状态和操作。 */
interface MultiSetupBarProps {
  /** 当前安装目录与多开窗口配置。 */
  readonly config: Saved;
  /** 共享账号档案和可选的已读取角色。 */
  readonly accounts: ReturnType<typeof useMultiAccounts>;
  readonly roles: RoleIdentity[];
  /** 操作状态、排列忙碌、运行状态和常驻页是否可见。 */
  readonly busy: string;
  readonly layoutBusy?: boolean;
  readonly running: boolean;
  readonly active: boolean;
  /** 新窗口的显示偏好及其更新操作。 */
  readonly fixedRatio: boolean;
  readonly highDpi: boolean;
  readonly onRatio: (enabled: boolean) => void;
  readonly onHighDpi: (enabled: boolean) => void;
  /** 打开系统目录选择器并校验所选目录。 */
  readonly onChooseRoot: () => Promise<void>;
}

/** 展示多开设置。@param props 目录、账号与显示设置。@returns 可响应宽度的顶部入口组。 */
export function MultiSetupBar({
  config,
  accounts,
  roles,
  busy,
  layoutBusy = false,
  running,
  active,
  fixedRatio,
  highDpi,
  onRatio,
  onHighDpi,
  onChooseRoot,
}: MultiSetupBarProps) {
  return (
    <div className="multi-setup-grid" role="group" aria-label="多开设置">
      <GameDirectory
        root={config.root}
        disabled={running || Boolean(busy)}
        choosing={busy === 'directory'}
        onChoose={onChooseRoot}
        active={active}
      />
      <WindowPreferences
        fixedRatio={fixedRatio}
        highDpi={highDpi}
        root={config.root}
        onRatio={onRatio}
        onHighDpi={onHighDpi}
        active={active}
      />
      <MultiAccountsPanel
        controller={accounts}
        profiles={config.profiles}
        disabled={Boolean(busy)}
        root={config.root}
        highDpi={highDpi}
        roles={roles}
        active={active}
      />
      <MultiPresetsPanel active={active} busy={Boolean(busy) || layoutBusy} />
    </div>
  );
}
