/** @file 同步本客户端原生启动工作预算，供背景和桌宠临时减少非必要渲染。 */
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { useEffect, useState } from 'react';

/** 监听原生启动任务，晚挂载时读取当前值，旧查询不得覆盖更新事件。
 * @returns 当前是否有窗口正在启动；普通网页预览保持空闲。
 */
export function useLaunchWorkload(): boolean {
  /** busy只反映当前客户端任务，不推测游戏进程或系统负载。 */
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')) return;
    /** active隔离卸载；revision防止晚到查询覆盖较新的事件，stop清理迟到监听。 */
    let active = true;
    let revision = 0;
    let stop: (() => void) | undefined;
    void listen<unknown>('multi-launch-workload', (event) => {
      if (active && typeof event.payload === 'boolean') {
        revision += 1;
        setBusy(event.payload);
      }
    })
      .then(async (unlisten) => {
        if (!active) {
          unlisten();
          return;
        }
        stop = unlisten;
        const queried = revision;
        const value: unknown = await invoke('get_launch_workload');
        if (active && queried === revision && typeof value === 'boolean') setBusy(value);
      })
      .catch(() => {
        /* 仅性能预算不可用时保留正常绘制，游戏启动流程不受影响。 */
      });
    return () => {
      active = false;
      stop?.();
    };
  }, []);
  return busy;
}
