/** @file 原生绑定提醒到达时切回多开页，确保后台绑定提示可见。 */
import { listen } from '@tauri-apps/api/event';
import { useEffect } from 'react';

/** 接收用户要求的扫码提醒和绑定成功提示，不执行鼠标键盘操作。
 * @param selectPage 页面导航的状态更新函数。
 * @returns 无返回值。
 */
export function useBindingNoticeRequest(selectPage: (page: string) => void): void {
  useEffect(() => {
    if (!Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')) return;
    /** 订阅异步完成时仍核实组件是否存在，避免泄漏监听。 */
    let active = true;
    let stop: (() => void) | undefined;
    void listen('open-multi-binding', () => selectPage('windows'))
      .then((unlisten) => {
        if (active) stop = unlisten;
        else unlisten();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stop?.();
    };
  }, [selectPage]);
}
