/** @file 计算自适应网格模式下各勾选窗口的计划客户区尺寸映射，确保左侧窗口卡片与右侧画布 100% 同步。 */
import { resolveGridOptions } from './grid-options';
import type { Geometry, LayoutMonitor, LayoutSettings } from './layout-types';
import {
  estimateMonitorFrame,
  framedProfiles,
  windowFrameHints,
  ZERO_WINDOW_FRAME,
  type WindowFrame,
} from './window-frames';
import { previewWindows } from './window-preview';
import type { WindowProfile } from './window-types';

/** 单窗口计划客户区尺寸。 */
export interface PlannedClientSize {
  readonly width: number;
  readonly height: number;
}

/** 仅在「整齐网格 + 自适应网格」且已选显示器时返回各勾选窗口的实时自适应客户区尺寸映射。 */
export function computeAutofitSizeMap(params: {
  readonly profiles: readonly WindowProfile[];
  readonly layout: LayoutSettings;
  readonly monitor: LayoutMonitor | null;
  readonly geometries: Record<string, Geometry>;
  readonly frames: readonly WindowFrame[];
  readonly pureMode: boolean;
}): Record<string, PlannedClientSize> {
  const { profiles, layout, monitor, geometries, frames, pureMode } = params;
  if (!monitor || layout.mode !== 'grid' || resolveGridOptions(layout).gridStyle !== 'autofit') {
    return {};
  }
  const prepared = framedProfiles(
    [...profiles],
    pureMode ? {} : windowFrameHints([...profiles], [...frames], monitor.id),
    geometries,
    pureMode ? ZERO_WINDOW_FRAME : estimateMonitorFrame(monitor),
  );
  const planned = previewWindows(prepared, layout, monitor);
  const map: Record<string, PlannedClientSize> = {};
  for (const item of planned) {
    map[item.id] = {
      width: item.clientWidth ?? item.width,
      height: item.clientHeight ?? item.height,
    };
  }
  return map;
}
