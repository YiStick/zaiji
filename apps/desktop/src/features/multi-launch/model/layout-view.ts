/** @file 排列面板视图的纯辅助计算，含目标屏几何筛选、坐标钳制与尺寸偏差统计。 */
import type { Geometry } from './layout-types';
import type { WindowProfile } from './window-types';

/** 钳制自定义坐标至合法存储区间，防止负越界导致重启归零。
 * @param x 相对工作区横坐标。
 * @param y 相对工作区纵坐标。
 * @returns 合法整数坐标。
 */
export function clampStoredPosition(x: number, y: number): { x: number; y: number } {
  return {
    x: Math.max(-16, Math.min(32767, Math.round(x))),
    y: Math.max(0, Math.min(32767, Math.round(y))),
  };
}

/** 仅保留位于目标显示器上的实测几何，同时统计位于其他显示器的窗口数量。
 * @param geometries 全部运行窗口实测几何。
 * @param monitorId 当前目标显示器标识。
 * @returns 同屏实测表与异屏窗口数。
 */
export function partitionMonitorGeometries(
  geometries: Readonly<Record<string, Geometry>>,
  monitorId?: string,
): { sameScreen: Record<string, Geometry>; otherScreens: number } {
  const sameScreen: Record<string, Geometry> = {};
  let otherScreens = 0;
  for (const [id, item] of Object.entries(geometries)) {
    if (item.monitor_id && monitorId && item.monitor_id !== monitorId) otherScreens += 1;
    else sameScreen[id] = item;
  }
  return { sameScreen, otherScreens };
}

/** 统计实测客户区与设定值不一致的运行窗口及是否存在可校正的 1 像素偏差。
 * @param windows 当前勾选且运行中的窗口列表。
 * @param geometries 实测几何表。
 * @returns 差异数量与单像素可校正标记。
 */
export function summarizeSizeDrift(
  windows: readonly WindowProfile[],
  geometries: Readonly<Record<string, Geometry>>,
): { differenceCount: number; correctableDrift: boolean } {
  let differenceCount = 0;
  let correctableDrift = false;
  for (const profile of windows) {
    const actual = geometries[profile.id];
    /** 主动最大化窗口暂不计入尺寸偏差提示，避免误报。 */
    if (!actual || actual.maximized) continue;
    const dx = Math.abs(actual.client_width - profile.width);
    const dy = Math.abs(actual.client_height - profile.height);
    if (dx > 0 || dy > 0) differenceCount += 1;
    if (Math.max(dx, dy) === 1) correctableDrift = true;
  }
  return { differenceCount, correctableDrift };
}
