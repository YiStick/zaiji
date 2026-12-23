/** @file 读取物理显示器工作区并与当前多开方案的目标显示器双向同步。 */
import { invoke } from '@tauri-apps/api/core';
import { useCallback, useEffect, useState } from 'react';
import type { LayoutMonitor } from '../model/layout-types';
import { useMultiPresets } from './useMultiPresets';

/** 维护显示器列表；设备断开时要求用户重新选择，自动识别主屏不静默落盘新方案。
 * @returns 显示器列表、当前选择与刷新操作。
 */
export function useLayoutMonitors() {
  /** 与方案仓库绑定，切换方案时目标显示器自动跟随。 */
  const { activePreset, updateActivePreset } = useMultiPresets();
  const [monitors, setMonitors] = useState<LayoutMonitor[]>([]);
  /** 方案未显式指定显示器时仅在内存记录默认主屏，避免首次只读访问静默写入方案文件。 */
  const [detectedId, setDetectedId] = useState('');
  const [monitorError, setMonitorError] = useState('');
  const monitorId = activePreset.monitorId || detectedId;
  /** 用户显式选择显示器时保存到当前方案。@param next 设备标识。@returns 无返回值。 */
  const setMonitorId = useCallback(
    (next: string) => {
      try {
        updateActivePreset((preset) =>
          preset.monitorId === next ? preset : { ...preset, monitorId: next },
        );
      } catch {
        /* 存储不可用时不阻断界面操作。 */
      }
    },
    [updateActivePreset],
  );
  /** 手动刷新以处理显示器连接和断开。@returns 重新读取操作。 */
  const refreshMonitors = useCallback(async () => {
    try {
      /** items 由系统枚举，空列表不当作可用屏幕。 */
      const items = await invoke<LayoutMonitor[]>('list_layout_monitors');
      if (!Array.isArray(items) || items.length === 0) throw new Error('未检测到显示器');
      setMonitors(items);
      setDetectedId((items.find((item) => item.primary) ?? items[0]).id);
      setMonitorError('');
    } catch (reason) {
      setMonitors([]);
      setMonitorError(`识别显示器失败：${String(reason)}`);
    }
  }, []);
  useEffect(() => {
    void refreshMonitors();
  }, [refreshMonitors]);
  /** monitor 是当前选中设备，原保存设备断开时保持 null 并要求重新选择。 */
  const monitor = monitors.find((item) => item.id === monitorId) ?? null;
  return {
    monitors,
    monitorId,
    setMonitorId,
    monitor,
    monitorError:
      monitorError ||
      (monitors.length > 0 && activePreset.monitorId && !monitor
        ? '原显示器已断开，请重新选择。'
        : ''),
    refreshMonitors,
  };
}
