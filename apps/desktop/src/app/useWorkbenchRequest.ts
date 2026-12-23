/** @file 将桌宠的打开工作台与桌崽图鉴请求转为页面导航，卸载时安全解除原生事件订阅。 */
import { listen } from '@tauri-apps/api/event';
import { useEffect } from 'react';
import { getClientCategoryLogger } from '../shared/logging/client-logger';
import type { PageId } from './navigation';

/** 桌宠发往主窗口的页面跳转事件与目标页映射。 */
const navigationEvents: ReadonlyArray<readonly [eventName: string, targetPage: PageId]> = [
  ['open-workbench', 'workbench'],
  ['open-desktop-pet', 'desktop-pet'],
  ['open-multi-launch', 'windows'],
];

/**
 * 监听同一应用中桌宠的工作台及桌崽图鉴跳转请求。
 * @param selectPage 主应用已有的页面切换方法。
 * @returns 无返回值。
 */
export function useWorkbenchRequest(selectPage: (page: string) => void): void {
  useEffect(() => {
    /** active 防止迟到的订阅泄漏；stops 保存全部原生取消订阅方法。 */
    let active = true;
    const stops: Array<() => void> = [];
    const handlers = navigationEvents.map(([eventName, targetPage]) => {
      /** 切换页面时保留原有账号与工作区状态。@returns 无返回值。 */
      const handler = (): void => selectPage(targetPage);
      window.addEventListener(eventName, handler);
      if (Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')) {
        void listen(eventName, handler)
          .then((unlisten) => {
            if (active) stops.push(unlisten);
            else unlisten();
          })
          .catch((reason: unknown) => {
            getClientCategoryLogger('ui').warn('订阅跨窗页面跳转事件失败', {
              context: {
                eventName,
                reason: reason instanceof Error ? reason.message : String(reason),
              },
            });
          });
      }
      return [eventName, handler] as const;
    });
    return () => {
      active = false;
      for (const stop of stops) stop();
      for (const [eventName, handler] of handlers) window.removeEventListener(eventName, handler);
    };
  }, [selectPage]);
}
