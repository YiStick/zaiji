/** @file 响应式管理启动页偏好（支持自动智能推荐与显式指定页面）。 */
import { useCallback, useSyncExternalStore } from 'react';
import {
  readStartupPagePreference,
  resolveAutoStartupPage,
  subscribeStartupPage,
  writeStartupPagePreference,
  type StartupPageId,
  type StartupPagePreference,
} from './startup-page-store';

/** 启动页偏好控制器的返回结构。 */
export interface StartupPageState {
  /** 当前保存的偏好：自动推荐或显式固定页面。 */
  readonly preference: StartupPagePreference;
  /** 本次启动客户端时实际生效的目标页面。 */
  readonly effectivePage: StartupPageId;
  /** 更新启动页偏好并返回是否提交成功。 */
  readonly selectPreference: (next: StartupPagePreference) => boolean;
}

/**
 * 订阅并更新本机启动页设置。
 * @returns 当前偏好、实际生效启动页及更新回调。
 */
export function useStartupPage(): StartupPageState {
  /** preference 通过外部存储同步，切页或跨窗口修改可即时反映。 */
  const preference = useSyncExternalStore(
    subscribeStartupPage,
    readStartupPagePreference,
    readStartupPagePreference,
  );
  const effectivePage = preference === 'auto' ? resolveAutoStartupPage() : preference;
  /** 提交新启动页偏好，引用稳定便于透传给子组件。 */
  const selectPreference = useCallback((next: StartupPagePreference): boolean => {
    return writeStartupPagePreference(next);
  }, []);
  return { preference, effectivePage, selectPreference };
}
