/** @file 多开页首次挂载前，同步已核对且采用自动标题的游戏窗口。 */
import { useEffect, useRef } from 'react';
import { getClientCategoryLogger } from '../../../shared/logging/client-logger';
import type { MultiAccount } from '../model/multi-account-types';

/** 根据更新后的档案同步原生标题，页面挂载后交回现有窗口轮询。
 * @param accounts 当前已校验的账号档案列表。
 * @param enabled 多开页尚未挂载时启用。
 * @returns 无返回值。
 */
export function useBackgroundWindowTitles(accounts: MultiAccount[], enabled: boolean): void {
  /** 队列确保较早发出的标题命令先结束，避免晚到的旧昵称覆盖新昵称。 */
  const titleQueue = useRef(Promise.resolve());
  useEffect(() => {
    if (
      !enabled ||
      !accounts.some((account) => account.running && account.role && account.window_id)
    )
      return;
    /** 取消已被更新档案、页面挂载或应用卸载替代的任务。 */
    let active = true;
    titleQueue.current = titleQueue.current
      .then(async () => {
        if (!active) return;
        /** 只有已核对的运行窗口出现后才加载配置解析和原生同步模块。 */
        const { syncBackgroundWindowTitles } = await import('../services/background-window-titles');
        if (active) await syncBackgroundWindowTitles(accounts, () => active);
      })
      .catch((reason: unknown) => {
        if (active) {
          getClientCategoryLogger('multi').warn('无法同步后台游戏窗口标题', {
            code: 'MULTI_BG_TITLE_SYNC_FAIL',
            context: { reason: reason instanceof Error ? reason.message : String(reason) },
          });
        }
      });
    return () => {
      active = false;
    };
  }, [accounts, enabled]);
}
