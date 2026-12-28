/** @file 连接多开控制器与布局会话，点击启动时捕获版本，运行中刷新只更新下一轮。 */
import { useRef } from 'react';
import type { MultiAccount } from '../model/multi-account-types';
import { useMultiLaunch } from './useMultiLaunch';
import type { useWindowLayout } from './useWindowLayout';

/**
 * 连接多开页面状态与布局控制器。
 * @param layout 当前布局控制器。
 * @param accounts 共享账号档案。
 * @param active 常驻页面当前是否处于前台可见态，隐藏时暂停后台轮询。
 * @returns 多开状态和操作。
 */
export function useMultiLaunchLayout(
  layout: ReturnType<typeof useWindowLayout>,
  accounts: MultiAccount[],
  active = true,
) {
  /** ref 仅负责点击时获取最新会话；会话建立后回调固定其版本。 */
  const current = useRef(layout);
  current.current = layout;
  return useMultiLaunch(
    (profiles) => current.current.arrangeReady(profiles),
    accounts,
    (profiles) => current.current.startupPlacements(profiles),
    () => current.current.startupTiming.current,
    () => current.current.captureStartup(),
    active,
  );
}
