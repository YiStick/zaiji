/** @file 将多开窗口配置与显示器工作区参数转换为 MonitorLayoutCanvas 所需几何、内缩边框与瓦片数据。 */
import type { MonitorWorkArea, WindowInsetBorders, WindowTileRect } from '@zaiji/game-assets';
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

/** 传入画布预览的窗口摘要（兼容完整 WindowProfile 与轻量预览条目）。 */
export interface MultiCanvasWindowItem {
  readonly id: string;
  readonly title: string;
  readonly selected?: boolean;
  readonly width?: number;
  readonly height?: number;
  readonly x?: number;
  readonly y?: number;
}

/** 根据目标显示器计算相对显示器左上角的可用工作区矩形。@param monitor 目标显示器。@returns 工作区或 undefined。 */
export function resolveCanvasWorkArea(
  monitor: LayoutMonitor | null | undefined,
): MonitorWorkArea | undefined {
  if (!monitor) return undefined;
  return {
    x: monitor.left - monitor.screen_left,
    y: monitor.top - monitor.screen_top,
    width: monitor.width,
    height: monitor.height,
  };
}

/** 根据目标显示器与纯享模式生成画布级默认 DWM 内缩边框像素。@param monitor 目标显示器。@param pureMode 是否开启游戏纯享模式。@returns 默认内缩边框或 undefined。 */
export function resolveCanvasInsetBorders(
  monitor: LayoutMonitor | null | undefined,
  pureMode: boolean,
): Partial<WindowInsetBorders> | undefined {
  if (!monitor) return undefined;
  if (pureMode) return { left: 0, top: 0, right: 0, bottom: 0 };
  const est = estimateMonitorFrame(monitor);
  return {
    left: est.borderLeft,
    top: est.borderTop,
    right: est.borderRight,
    bottom: est.borderBottom,
  };
}

/** 缺少真实显示器与布局参数时的百分比网格回退瓦片构造。@param items 窗口列表。@returns 百分比瓦片数组。 */
function buildFallbackTiles(items: readonly MultiCanvasWindowItem[]): WindowTileRect[] {
  const visible = items.slice(0, 6);
  if (visible.length === 0) return [];
  const cols = visible.length <= 2 ? visible.length : visible.length <= 4 ? 2 : 3;
  const rows = Math.ceil(visible.length / cols);
  const gap = 3;
  const wPct = Number(((100 - gap * (cols + 1)) / cols).toFixed(1));
  const hPct = Number(((100 - gap * (rows + 1)) / rows).toFixed(1));
  return visible.map((item, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    return {
      id: item.id,
      label: item.title,
      xPct: Number((gap + col * (wPct + gap)).toFixed(1)),
      yPct: Number((gap + row * (hPct + gap)).toFixed(1)),
      wPct,
      hPct,
    };
  });
}

/** 将具备完整几何字段的条目转为 WindowProfile 以复用真实排布预览引擎。@param items 窗口条目。@returns 完整配置数组或 null。 */
function toFullProfiles(items: readonly MultiCanvasWindowItem[]): WindowProfile[] | null {
  if (items.length === 0) return null;
  const full: WindowProfile[] = [];
  for (const item of items) {
    if (
      typeof item.width !== 'number' ||
      typeof item.height !== 'number' ||
      typeof item.x !== 'number' ||
      typeof item.y !== 'number'
    ) {
      return null;
    }
    full.push({
      id: item.id,
      title: item.title,
      selected: item.selected ?? true,
      width: item.width,
      height: item.height,
      x: item.x,
      y: item.y,
    });
  }
  return full;
}

/** 构建 MonitorLayoutCanvas 瓦片：优先使用真实显示器像素坐标与 DWM 内缩边框，缺参时回退百分比网格。
 * @param params 窗口列表、显示器、排布设置、实测几何、边框缓存及纯享模式标记。
 * @returns 供 MonitorLayoutCanvas 渲染的瓦片数组。
 */
export function buildMonitorCanvasTiles(params: {
  readonly profiles: readonly MultiCanvasWindowItem[];
  readonly monitor?: LayoutMonitor | null;
  readonly layout?: LayoutSettings;
  readonly geometries?: Record<string, Geometry>;
  readonly frames?: readonly WindowFrame[];
  readonly pureMode: boolean;
}): WindowTileRect[] {
  const { profiles, monitor, layout, geometries, frames, pureMode } = params;
  const fullProfiles = monitor && layout ? toFullProfiles(profiles) : null;
  if (monitor && layout && fullProfiles) {
    const prepared = framedProfiles(
      fullProfiles,
      pureMode ? {} : windowFrameHints(fullProfiles, [...(frames ?? [])], monitor.id),
      geometries ?? {},
      pureMode ? ZERO_WINDOW_FRAME : estimateMonitorFrame(monitor),
    );
    const planned = previewWindows(prepared, layout, monitor);
    if (planned.length > 0) {
      return planned.map((item) => ({
        id: item.id,
        label: item.title,
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height,
        insetBorders: {
          left: item.borderLeft,
          top: item.borderTop,
          right: item.borderRight,
          bottom: item.borderBottom,
        },
      }));
    }
  }
  return buildFallbackTiles(profiles);
}
