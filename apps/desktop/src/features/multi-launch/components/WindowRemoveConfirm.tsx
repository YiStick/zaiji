/** @file 多开窗口删除二次确认弹框，保留账号档案与游戏登录数据。 */
import { ConfirmDialog } from '@zaiji/ui';
import type { MultiAccount } from '../model/multi-account-types';
import { windowTitle } from '../model/window-title';
import type { WindowProfile } from '../model/window-types';

/** WindowRemoveConfirm 的输入契约。 */
interface WindowRemoveConfirmProps {
  /** 当前全部窗口配置。 */
  readonly profiles: readonly WindowProfile[];
  /** 待删除窗口标识；为空时不渲染。 */
  readonly removingId: string | null;
  /** 已加载账号档案列表，用于拼装窗口标题。 */
  readonly accounts: MultiAccount[];
  /** 关闭确认弹框。 */
  readonly onClose: () => void;
  /** 确认删除窗口配置。 */
  readonly onConfirm: (id: string) => void;
}

/** 渲染单窗口删除确认弹框。
 * @param props 窗口列表、待删除标识、账号档案及回调。
 * @returns 删除确认弹框或 null。
 */
export function WindowRemoveConfirm({
  profiles,
  removingId,
  accounts,
  onClose,
  onConfirm,
}: WindowRemoveConfirmProps) {
  const index = profiles.findIndex((profile) => profile.id === removingId);
  const profile = profiles[index];
  if (!profile) return null;
  return (
    <ConfirmDialog
      open
      title="删除窗口？"
      description={`将删除“${windowTitle(profile, index, accounts)}”的窗口配置。账号档案和游戏登录数据会保留。`}
      onClose={onClose}
      onConfirm={() => {
        onConfirm(profile.id);
        return true;
      }}
    />
  );
}
