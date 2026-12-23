/** @file 监听主窗口关闭请求，统一处理原生订阅和卸载后的清理。 */
import { listen } from '@tauri-apps/api/event';
import { useEffect } from 'react';

/**
 * 订阅后端已拦截的关闭事件；网页预览不注册原生监听。
 * @param open 展示关闭方式选择。
 * @param failed 订阅失败时展示错误，保留托盘和退出操作入口。
 * @returns 无返回值。
 */
export function useCloseRequest(open: () => void, failed: (message: string) => void): void {
  useEffect(() => {
    if (!Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')) return;
    /** active 防止卸载后更新；stop 保存取消订阅方法。 */
    let active = true;
    let stop: (() => void) | undefined;
    /** unlisten 是原生取消订阅方法；error 为订阅失败时的原始错误。 */
    void listen('main-close-requested', () => {
      if (active) open();
    })
      .then((unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      })
      .catch((error: unknown) => {
        if (active) failed(`关闭提示监听失败：${String(error)}`);
      });
    return () => {
      active = false;
      stop?.();
    };
  }, [open, failed]);
}
