/** @file 读取运行中游戏窗口的实际可见尺寸；无运行窗口或主窗隐藏时自动暂停轮询。 */
import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLaunchWorkload } from '../../../shared/hooks/useLaunchWorkload';
import type { Geometry } from '../model/layout-types';
import { reuseSnapshot } from '../model/snapshot-equality';
import { isWindowGeometry, rememberWindowFrames } from '../model/window-frames';
import type { WindowProfile } from '../model/window-types';
import { readPureModeState, subscribePureMode } from '../services/pure-mode-store';
import { startVisibilityPoller } from '../services/visibility-poller';
import { loadWindowFrames, saveWindowFrames } from '../services/window-frame-cache';

/** 持续测量当前正在运行的窗口，不改变保存的窗口设置。
 * @param windows 正在运行的全部托管窗口，不限于勾选项。
 * @param revision 原生操作后的刷新序号，改变时立即读取最新坐标。
 * @param pageActive 常驻多开页是否处于前台可见态，切入后台隐藏时暂停 2 秒几何轮询。
 * @returns 实时几何、测量错误及只用于估算完整占位的装饰缓存。
 */
export function useWindowGeometries(windows: WindowProfile[], revision = 0, pageActive = true) {
  const launching = useLaunchWorkload();
  /** pureModeRevision 随纯享模式切换递增，使运行中窗口外框即时重测。 */
  const pureModeRevision = useSyncExternalStore(
    subscribePureMode,
    readPureModeState,
    readPureModeState,
  ).revision;
  const ids = windows.map((window) => window.id).join(',');
  const [geometries, setGeometries] = useState<Record<string, Geometry>>({});
  const [geometryError, setGeometryError] = useState('');
  const [frames, setFrames] = useState(loadWindowFrames);

  useEffect(() => {
    if (launching || !pageActive) return;
    if (!ids) {
      setGeometries((previous) => reuseSnapshot(previous, {}));
      setGeometryError('');
      return;
    }
    let active = true;
    let pending = false;

    /** 获取游戏当前接受的可见尺寸，尚未出现的窗口保持配置预览。@returns 尺寸查询任务。 */
    async function refresh(): Promise<void> {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const result = await invoke<unknown>('list_instance_geometries', { ids: ids.split(',') });
        if (!Array.isArray(result) || !result.every(isWindowGeometry))
          throw new Error('返回的尺寸无效');
        if (active) {
          setFrames((previous) => reuseSnapshot(previous, rememberWindowFrames(previous, result)));
          setGeometries((previous) =>
            reuseSnapshot(
              previous,
              Object.fromEntries(
                result
                  .filter((item) => item.width > 0 && item.height > 0)
                  .map((item) => [item.id, item]),
              ),
            ),
          );
          setGeometryError('');
        }
      } catch (reason) {
        if (active) {
          setGeometries({});
          setGeometryError(`无法测量游戏窗口，预览使用配置尺寸：${String(reason)}`);
        }
      } finally {
        pending = false;
      }
    }

    const stopPoller = startVisibilityPoller(() => void refresh(), 2000);
    return () => {
      active = false;
      stopPoller();
    };
  }, [ids, revision, pureModeRevision, launching, pageActive]);

  useEffect(() => saveWindowFrames(frames), [frames]);
  return { geometries, geometryError, frames };
}
