/** @file 同步全部多开方案中与已核对运行档案匹配的自动窗口标题，保留用户填写的标题。 */
import { invoke } from '@tauri-apps/api/core';
import { roleIdentityLabel } from '../../../shared/identity/role-identity';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { MultiAccount } from '../model/multi-account-types';
import { isAutomaticWindowTitle } from '../model/window-title';
import type { WindowProfile } from '../model/window-types';
import { resolveAuthoritativeProfile } from './launched-preset-titles';
import { readPresetsStore } from './preset-store';

/**
 * 按全部方案持久化配置逐个同步原生标题，覆盖从工作台启动任意方案的窗口。
 * @param accounts 本轮已核对的账号档案。
 * @param isCurrent 由调用方确认当前档案批次和页面是否仍接管标题。
 * @returns 全部可操作窗口发送完成后的任务。
 */
export async function syncBackgroundWindowTitles(
  accounts: readonly MultiAccount[],
  isCurrent: () => boolean,
): Promise<void> {
  /** 按窗口标识去重汇总全部方案的窗口配置，优先使用当前活动方案的定义。 */
  const { activeId, presets } = readPresetsStore();
  const ordered = [...presets].sort((a, b) => (a.id === activeId ? -1 : b.id === activeId ? 1 : 0));
  const seen = new Set<string>();
  const profiles: WindowProfile[] = [];
  for (const preset of ordered) {
    for (const profile of preset.profiles) {
      if (!seen.has(profile.id)) {
        seen.add(profile.id);
        profiles.push(profile);
      }
    }
  }
  for (const [index, candidate] of profiles.entries()) {
    if (!isCurrent()) break;
    /** 优先遵循该窗口的启动归属方案，避免后台活动方案覆盖已启动方案的自定义标题。 */
    const { profile } = resolveAuthoritativeProfile(candidate, index);
    if (!isAutomaticWindowTitle(profile.title)) continue;
    /** account 须仍占用该配置；角色名称由同一身份直接生成。 */
    const account = accounts.find(
      (item) => item.id === profile.accountId && item.window_id === profile.id,
    );
    if (!account?.running || !account.role) continue;
    try {
      await invoke('set_instance_title', {
        id: profile.id,
        title: roleIdentityLabel(account.role),
      });
    } catch (reason) {
      if (isCurrent()) {
        getClientCategoryLogger('multi').warn('无法同步游戏窗口标题', {
          code: 'MULTI_WINDOW_TITLE_SYNC_FAIL',
          context: {
            windowId: profile.id,
            reason: reason instanceof Error ? reason.message : String(reason),
          },
        });
      }
    }
  }
}
