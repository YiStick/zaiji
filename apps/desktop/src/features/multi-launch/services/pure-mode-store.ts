/** @file 管理「游戏纯享模式」跨页面外部订阅仓库与桌面原生命令同步。 */
import { invoke } from '@tauri-apps/api/core';
import { ZERO_WINDOW_FRAME, type WindowFrame } from '../model/window-frames';
import type { WindowProfile } from '../model/window-types';

/** 游戏纯享模式仓库对外暴露的不可变状态快照。 */
export interface PureModeStoreState {
  /** 当前是否开启游戏纯享模式（隐藏标题栏与边框，默认关闭）。 */
  readonly enabled: boolean;
  /** 是否正在向桌面后端提交切换请求。 */
  readonly pending: boolean;
  /** 最近一次切换失败的错误提示，正常为空字符串。 */
  readonly error: string;
  /** 状态确认变更后的递增版本号，用于触发运行窗口几何立即重测。 */
  readonly revision: number;
  /** 是否已完成首次桌面后端状态同步。 */
  readonly hydrated: boolean;
}

/** 默认关闭态的初始仓库快照。 */
const INITIAL_STATE: PureModeStoreState = {
  enabled: false,
  pending: false,
  error: '',
  revision: 0,
  hydrated: false,
};

/** listeners 保存订阅组件回调；state、hydrationPromise 与 mutationToken 协调并发更新。 */
const listeners = new Set<() => void>();
let state: PureModeStoreState = INITIAL_STATE;
let hydrationPromise: Promise<void> | null = null;
let mutationToken = 0;

/** 通知全部订阅者读取最新纯享模式快照。@returns 无返回值。 */
function emitChange(): void {
  listeners.forEach((listener) => listener());
}

/** 以浅合并方式推进仓库状态并广播变更。
 * @param patch 需要更新的状态字段。
 * @returns 无返回值。
 */
function updateState(patch: Partial<PureModeStoreState>): void {
  state = { ...state, ...patch };
  emitChange();
}

/** 判断当前运行环境是否挂载了 Tauri 桌面原生桥。
 * @returns 处于桌面端环境时返回真，网页预览或非原生测试返回假。
 */
export function isPureModeDesktopAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')
  );
}

/** 订阅游戏纯享模式仓库变更，供 useSyncExternalStore 使用。
 * @param listener 状态变化后的通知回调。
 * @returns 取消订阅的清理函数。
 */
export function subscribePureMode(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** 同步读取游戏纯享模式完整状态快照。@returns 不可变状态对象。 */
export function readPureModeState(): PureModeStoreState {
  return state;
}

/** 同步读取游戏纯享模式当前开关值（默认关闭），供纯函数与启动服务使用。
 * @returns 开启纯享模式时返回真，否则返回假。
 */
export function readPureModeSnapshot(): boolean {
  return state.enabled;
}

/** 按窗口列表生成零装饰提示映射，确保纯享模式不沿用常规标题栏缓存。
 * @param profiles 参与排列或预定位的窗口配置列表。
 * @param monitorId 目标显示器稳定标识。
 * @returns 每个窗口均对应零宽高增量与零细边框的提示字典。
 */
export function zeroWindowFrameHints(
  profiles: readonly WindowProfile[],
  monitorId: string,
): Record<string, WindowFrame> {
  return Object.fromEntries(
    profiles.map((profile) => [profile.id, { id: profile.id, monitorId, ...ZERO_WINDOW_FRAME }]),
  );
}

/** 首次在桌面端从后端读取已持久化的纯享模式偏好；非桌面环境保持关闭。
 * @returns 同步完成后的异步任务。
 */
export async function hydratePureMode(): Promise<void> {
  if (!isPureModeDesktopAvailable() || state.hydrated || hydrationPromise) return;
  /** startToken 用于丢弃已被用户主动切换覆盖的过期读取结果。 */
  const startToken = mutationToken;
  hydrationPromise = (async () => {
    try {
      /** raw 是后端返回的未校验值，仅在确认为布尔值时应用。 */
      const raw = await invoke<unknown>('configure_window_pure_mode', { enabled: null });
      if (mutationToken !== startToken) return;
      if (typeof raw !== 'boolean') {
        updateState({ hydrated: true });
        return;
      }
      const changed = raw !== state.enabled;
      updateState({
        enabled: raw,
        hydrated: true,
        revision: changed ? state.revision + 1 : state.revision,
      });
    } catch {
      /* 原生命令暂不可用时静默保持默认关闭，不阻断其他画面设置。 */
    } finally {
      hydrationPromise = null;
    }
  })();
  await hydrationPromise;
}

/** 切换游戏纯享模式：乐观更新界面，失败时回滚原状态并记录错误提示。
 * @param next 目标开关状态。
 * @returns 后端确认成功时返回真，失败或非桌面环境返回假。
 */
export async function setPureMode(next: boolean): Promise<boolean> {
  if (state.pending || !isPureModeDesktopAvailable()) return false;
  /** previous 保存切换前已确认的值，便于异常回滚。 */
  const previous = state.enabled;
  mutationToken += 1;
  updateState({ enabled: next, pending: true, error: '', hydrated: true });
  try {
    /** raw 校验原生返回的生效布尔值，不信任未知结构。 */
    const raw = await invoke<unknown>('configure_window_pure_mode', { enabled: next });
    if (typeof raw !== 'boolean') throw new Error('游戏纯享模式设置未能生效，请重试。');
    updateState({
      enabled: raw,
      pending: false,
      error: '',
      hydrated: true,
      revision: state.revision + 1,
    });
    return true;
  } catch (reason: unknown) {
    /** detail 提取可读失败原因并回滚至切换前状态。 */
    const detail = reason instanceof Error ? reason.message : String(reason);
    updateState({
      enabled: previous,
      pending: false,
      error: detail || '切换游戏纯享模式失败，请重试。',
    });
    return false;
  }
}

/** 重置纯享模式内存仓库状态，仅供自动化测试隔离用例使用。
 * @param enabled 重置后的初始开关值，默认关闭。
 * @returns 无返回值。
 */
export function resetPureModeStore(enabled = false): void {
  mutationToken += 1;
  hydrationPromise = null;
  state = { ...INITIAL_STATE, enabled };
  emitChange();
}
