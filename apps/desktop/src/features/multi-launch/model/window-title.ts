/** @file 统一卡片、游戏窗口和布局预览的标题，绑定账号优先使用角色与原区服。 */
import { roleIdentityLabel } from '../../../shared/identity/role-identity';
import type { MultiAccount } from './multi-account-types';
import type { WindowProfile } from './window-types';

/** 判断配置是否采用自动标题，兼容旧版按序号生成的默认名称。
 * @param title 持久化的原始窗口标题。
 * @returns 空白或旧版默认标题返回真。
 */
export function isAutomaticWindowTitle(title: string): boolean {
  /** text 忽略前后空白，兼容旧配置存入带空格的默认标题。 */
  const text = title.trim();
  return !text || /^阴阳师\s*\d+$/.test(text);
}

/** 解析窗口实际标题，兼容旧配置中自动填写的默认名称。
 * @param profile 窗口标题及可选账号绑定。
 * @param index 窗口在配置中的序号，从零开始。
 * @param accounts 已加载的账号档案；不从窗口标题推断角色身份。
 * @returns 用户自定义标题、绑定角色名或默认窗口名称。
 */
export function windowTitle(
  profile: Pick<WindowProfile, 'title' | 'accountId'>,
  index: number,
  accounts: MultiAccount[],
): string {
  /** 保留用户明确修改的标题；旧版按序号生成的标题继续视为自动名称。 */
  const custom = profile.title.trim();
  /** 账号档案按配置的稳定标识查找。 */
  const account = accounts.find((item) => item.id === profile.accountId);
  if (account && isAutomaticWindowTitle(profile.title)) {
    return account.role ? roleIdentityLabel(account.role) : account.label;
  }
  return custom || `阴阳师 ${String(index + 1).padStart(2, '0')}`;
}
