/** @file LayoutPreview 业务辅助：将预览窗口映射为 MonitorLayoutCanvas 瓦片、实测虚线叠层与越界校验。 */
import type { MonitorActualOutline, WindowTileRect } from '@zaiji/game-assets';
import type { Geometry, LayoutMonitor, LayoutSettings } from './layout-types';
import type { PreviewWindow } from './window-preview';

/** 将 PreviewWindow 列表转换为 MonitorLayoutCanvas 瓦片数据（含悬停运行态与客户区尺寸提示）。 */
export function toPreviewTiles(
  windows: readonly PreviewWindow[],
  runningIds: readonly string[] = [],
): WindowTileRect[] {
  const runningSet = new Set(runningIds);
  return windows.map((item) => {
    const running = runningSet.has(item.id);
    const cw = item.clientWidth ?? item.width;
    const ch = item.clientHeight ?? item.height;
    return {
      id: item.id,
      label: item.title,
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      clientWidth: cw,
      clientHeight: ch,
      tooltip: running
        ? `${item.title} · 窗口运行中 · ${cw} × ${ch}`
        : `${item.title} · 窗口尺寸 ${cw} × ${ch}（设定）`,
      insetBorders: {
        left: item.borderLeft,
        top: item.borderTop,
        right: item.borderRight,
        bottom: item.borderBottom,
      },
    };
  });
}

/** 构造运行中窗口实测外框虚线叠层（按同显示器过滤并转工作区相对坐标）。 */
export function buildActualOutlines(
  windows: readonly PreviewWindow[],
  geometries: Record<string, Geometry>,
  work: LayoutMonitor | null,
): MonitorActualOutline[] {
  if (!work) return [];
  const outlines: MonitorActualOutline[] = [];
  for (const item of windows) {
    const geo = geometries[item.id];
    if (!geo || (geo.monitor_id && geo.monitor_id !== work.id)) continue;
    outlines.push({
      id: item.id,
      x: geo.left - work.left,
      y: geo.top - work.top,
      width: geo.width,
      height: geo.height,
      insetBorders: {
        left: geo.border_left,
        top: geo.border_top,
        right: geo.border_right,
        bottom: geo.border_bottom,
      },
    });
  }
  return outlines;
}

/** 检测任意窗口是否超出目标显示器可用工作区边界。 */
export function hasPreviewOverflow(
  windows: readonly PreviewWindow[],
  layout: LayoutSettings,
  work: LayoutMonitor | null,
  showActual: boolean,
): boolean {
  if (!work) return false;
  const edgeMargin = showActual || layout.mode === 'custom' ? 0 : layout.margin;
  return windows.some(
    (item) =>
      item.width < 1 ||
      item.width > 8192 ||
      item.height < 1 ||
      item.height > 4832 ||
      item.x < (edgeMargin === 0 ? -item.borderLeft : edgeMargin) ||
      item.y < edgeMargin ||
      item.x + item.width > work.width - edgeMargin + (edgeMargin === 0 ? item.borderRight : 0) ||
      item.y + item.height > work.height - edgeMargin + (edgeMargin === 0 ? item.borderBottom : 0),
  );
}
