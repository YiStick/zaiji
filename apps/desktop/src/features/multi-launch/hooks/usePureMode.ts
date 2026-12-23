/** @file 订阅式「游戏纯享模式」Hook，让多开页、排列预览与工作台即时同步。 */
import { useEffect, useSyncExternalStore } from 'react';
import {
  hydratePureMode,
  isPureModeDesktopAvailable,
  readPureModeState,
  setPureMode,
  subscribePureMode,
} from '../services/pure-mode-store';

/** 读取并切换游戏纯享模式；任意页面变更立即同步到所有订阅者。
 * @returns 纯享模式开关、提交中状态、错误消息、几何重测版本号、桌面端可用性与切换函数。
 */
export function usePureMode() {
  /** state 来自跨页面外部仓库；available 标识当前是否存在 Tauri 桌面桥。 */
  const state = useSyncExternalStore(subscribePureMode, readPureModeState, readPureModeState);
  const available = isPureModeDesktopAvailable();

  useEffect(() => {
    if (available) void hydratePureMode();
  }, [available]);

  return {
    pureMode: state.enabled,
    pending: state.pending,
    error: state.error,
    pureModeRevision: state.revision,
    available,
    setPureMode,
  };
}
