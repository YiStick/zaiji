/** @file 结合当前显示器形态与《阴阳师》多开实战场景的快捷网格推荐（只改列数与对齐，绝不修改窗口宽高）。 */
import type { MonitorLayoutPreset } from '@zaiji/game-assets';
import { resolveGridOptions } from './grid-options';
import type { LayoutMonitor, LayoutSettings } from './layout-types';

/** 阴阳师多开推荐快捷版式标识。 */
export type QuickPresetId =
  'dualHunt' | 'tripleFarm' | 'portraitStack' | 'centerFocus' | 'sideIdle';

/** 根据目标显示器分辨率与纵横比动态推荐 4 个贴合《阴阳师》多开实战的快捷网格方案。
 * @param monitor 当前选中的目标显示器。
 * @returns 供 MonitorLayoutCanvas 渲染的快捷版式胶囊列表。
 */
export function buildRecommendedPresets(
  monitor: LayoutMonitor | null,
): readonly (MonitorLayoutPreset & { readonly id: QuickPresetId })[] {
  const w = monitor?.width ?? 1920;
  const h = monitor?.height ?? 1080;
  const isPortrait = h > w;
  const isUltrawide = w / Math.max(1, h) >= 2.1;
  const col2 = Math.floor(w / 2);
  const col3 = Math.floor(w / 3);

  const dualHunt = {
    id: 'dualHunt' as const,
    label: isPortrait ? '双列并排' : '双开魂土',
    title: `按 2 列均分工作区（每列约 ${col2}px），窗口原尺寸居中落位，适合魂土双开或四开`,
  };
  const tripleFarm = {
    id: 'tripleFarm' as const,
    label: '三开横排',
    title: `按 3 列均分并垂直居中（每列约 ${col3}px），窗口原尺寸一字排开，适合三开挖土/司机打手`,
  };
  const portraitStack = {
    id: 'portraitStack' as const,
    label: '竖屏单列',
    title: `竖屏按 1 列上下居中叠排（列宽 ${w}px），窗口原尺寸零裁切`,
  };
  const centerFocus = {
    id: 'centerFocus' as const,
    label: '居中聚拢',
    title: '所有窗口紧贴聚拢在屏幕正中，保持原尺寸，鼠标点御魂与准备距离最短',
  };
  const sideIdle = {
    id: 'sideIdle' as const,
    label: '侧边挂机',
    title: '游戏窗口靠右紧贴排布，保持原尺寸，左侧留出桌面方便看攻略或聊天',
  };

  if (isPortrait) return [portraitStack, dualHunt, centerFocus, sideIdle];
  if (isUltrawide) return [tripleFarm, dualHunt, centerFocus, sideIdle];
  return [dualHunt, tripleFarm, centerFocus, sideIdle];
}

/** 根据当前排列设置反推命中的推荐快捷版式标识。
 * @param layout 当前排列设置。
 * @returns 匹配的快捷版式标识或 null。
 */
export function resolveActiveQuickPreset(layout: LayoutSettings): QuickPresetId | null {
  if (layout.mode !== 'grid') return null;
  const opts = resolveGridOptions(layout);
  if (opts.gridStyle === 'columns' && layout.columns === 1) return 'portraitStack';
  if (opts.gridStyle === 'columns' && layout.columns === 2) return 'dualHunt';
  if (opts.gridStyle === 'columns' && layout.columns === 3) return 'tripleFarm';
  if (opts.gridStyle === 'compact' && opts.alignX === 'center' && opts.alignY === 'center') {
    return 'centerFocus';
  }
  if (opts.gridStyle === 'compact' && opts.alignX === 'end' && opts.alignY === 'start') {
    return 'sideIdle';
  }
  return null;
}

/** 将推荐快捷版式标识映射为纯整齐网格参数补丁（绝不改动窗口宽高，也不触碰堆叠或自定义模式）。
 * @param presetId 快捷版式标识。
 * @returns 整齐网格参数补丁或 null。
 */
export function gridQuickPresetPatch(presetId: string): Partial<LayoutSettings> | null {
  if (presetId === 'dualHunt') {
    return { mode: 'grid', columns: 2, gridStyle: 'columns', alignX: 'center', alignY: 'start' };
  }
  if (presetId === 'tripleFarm') {
    return { mode: 'grid', columns: 3, gridStyle: 'columns', alignX: 'center', alignY: 'center' };
  }
  if (presetId === 'portraitStack') {
    return { mode: 'grid', columns: 1, gridStyle: 'columns', alignX: 'center', alignY: 'center' };
  }
  if (presetId === 'centerFocus') {
    return { mode: 'grid', gridStyle: 'compact', alignX: 'center', alignY: 'center' };
  }
  if (presetId === 'sideIdle') {
    return { mode: 'grid', gridStyle: 'compact', alignX: 'end', alignY: 'start' };
  }
  return null;
}
