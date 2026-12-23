/** @file 多开方案的排序、缩略图预览与运行状态汇总纯函数。 */
import type { LayoutMonitor, LayoutSettings } from './layout-types';
import type { MultiAccount } from './multi-account-types';
import type {
  MultiPreset,
  PresetMiniPreview,
  PresetPreviewRect,
  PresetRunSummary,
} from './preset-types';
import {
  estimateMonitorFrame,
  framedProfiles,
  windowFrameHints,
  ZERO_WINDOW_FRAME,
  type WindowFrame,
} from './window-frames';
import { previewWindows } from './window-preview';
import { windowTitle } from './window-title';
import type { InstanceStatus } from './window-types';

/** 未检测到显示器时迷你预览使用的参考 1080p 工作区。 */
const fallbackMonitor: LayoutMonitor = {
  id: '',
  primary: true,
  screen_left: 0,
  screen_top: 0,
  screen_width: 1920,
  screen_height: 1080,
  left: 0,
  top: 0,
  width: 1920,
  height: 1040,
};

/** 将排列模式枚举转为界面可读中文名称。
 * @param mode 排列模式标识。
 * @returns 中文模式名。
 */
export function presetModeLabel(mode: LayoutSettings['mode']): string {
  if (mode === 'cascade') return '错落排列';
  if (mode === 'custom') return '自定义坐标';
  return '整齐网格';
}

/** 按置顶优先、更新时间倒序排列方案，不修改原数组。
 * @param presets 原始方案列表。
 * @returns 排序后的新数组。
 */
export function sortedPresets(presets: readonly MultiPreset[]): MultiPreset[] {
  /** indexed 保留原顺序，确保更新时间相同时排序稳定。 */
  return presets
    .map((preset, index) => ({ preset, index }))
    .sort((a, b) => {
      if (a.preset.pinned !== b.preset.pinned) return a.preset.pinned ? -1 : 1;
      if (a.preset.updatedAt !== b.preset.updatedAt) return b.preset.updatedAt - a.preset.updatedAt;
      return a.index - b.index;
    })
    .map((item) => item.preset);
}

/** 为显示器生成面向用户的简短标签。
 * @param monitor 已识别的显示器。
 * @param index 在显示器列表中的序号。
 * @returns 简短显示器标签。
 */
function formatMonitorLabel(monitor: LayoutMonitor, index: number): string {
  /** number 提取系统设备编号，缺失时按列表顺序编号。 */
  const number = monitor.id.match(/DISPLAY(\d+)$/i)?.[1] ?? String(index + 1);
  return `${monitor.primary ? '主屏' : `屏幕 ${number}`} · ${monitor.screen_width}×${monitor.screen_height}`;
}

/** 计算工作台方案卡的轻量 SVG 排列缩略图数据。
 * @param preset 目标方案。
 * @param accounts 已加载账号档案，用于解析窗口显示标题。
 * @param monitors 当前系统显示器列表，缺省时按 1080p 估算。
 * @param frames 可选同屏装饰缓存，缺失时自动估算标题栏高度。
 * @param pureMode 是否启用游戏纯享模式，开启时按零标题栏零边框计算。
 * @returns 可直接渲染 SVG 缩略图的纯几何数据。
 */
export function computePresetMiniPreview(
  preset: MultiPreset,
  accounts: readonly MultiAccount[] = [],
  monitors: readonly LayoutMonitor[] = [],
  frames: readonly WindowFrame[] = [],
  pureMode = false,
): PresetMiniPreview {
  /** matched 精确匹配方案显示器；离线或未指定时回退主屏或参考屏。 */
  const matchedIndex = preset.monitorId
    ? monitors.findIndex((item) => item.id === preset.monitorId)
    : -1;
  const primaryIndex = monitors.findIndex((item) => item.primary);
  const resolvedIndex = matchedIndex >= 0 ? matchedIndex : primaryIndex >= 0 ? primaryIndex : 0;
  const monitor = monitors[resolvedIndex] ?? fallbackMonitor;
  const monitorOffline = Boolean(preset.monitorId && monitors.length > 0 && matchedIndex < 0);
  const monitorLabel =
    monitors.length === 0
      ? '默认参考屏 1920×1080'
      : monitorOffline
        ? '原显示器已离线'
        : formatMonitorLabel(monitor, resolvedIndex);
  /** displayProfiles 统一解析绑定角色或默认标题，与真实游戏窗一致。 */
  const accountList = [...accounts];
  const displayProfiles = preset.profiles.map((profile, index) => ({
    ...profile,
    title: windowTitle(profile, index, accountList),
  }));
  const hints = pureMode
    ? {}
    : windowFrameHints(displayProfiles, [...frames], monitor.id || undefined);
  const framed = framedProfiles(
    displayProfiles,
    hints,
    {},
    pureMode ? ZERO_WINDOW_FRAME : estimateMonitorFrame(monitor),
  );
  const planned = previewWindows(framed, preset.layout, monitor);
  const edgeMargin = preset.layout.mode === 'custom' ? 0 : preset.layout.margin;
  /** 纯享模式无细边框容差归零；常规无缓存时按分辨率估算单边细边框容差，避免贴边误报越界。 */
  const fallbackBorder = pureMode
    ? 0
    : Math.max(monitor.screen_width, monitor.screen_height) >= 2400
      ? 2
      : 1;
  /** rects 逐窗检测是否越界或接缝冲突，供缩略图高亮提示。 */
  const rects: PresetPreviewRect[] = planned.map((item, index) => {
    const measured = Boolean(hints[item.id]);
    const allowLeft =
      edgeMargin === 0
        ? measured
          ? item.borderLeft
          : Math.max(item.borderLeft, fallbackBorder)
        : 0;
    const allowRight =
      edgeMargin === 0
        ? measured
          ? item.borderRight
          : Math.max(item.borderRight, fallbackBorder)
        : 0;
    const allowBottom =
      edgeMargin === 0
        ? measured
          ? item.borderBottom
          : Math.max(item.borderBottom, fallbackBorder)
        : 0;
    const overflow =
      Boolean(item.conflict) ||
      item.width < 1 ||
      item.width > 8192 ||
      item.height < 1 ||
      item.height > 4832 ||
      item.x < (edgeMargin === 0 ? -allowLeft : edgeMargin) ||
      item.y < edgeMargin ||
      item.x + item.width > monitor.width - edgeMargin + allowRight ||
      item.y + item.height > monitor.height - edgeMargin + allowBottom;
    return {
      id: item.id,
      title: item.title,
      shortLabel: String(index + 1),
      x: item.x,
      y: item.y,
      width: item.width,
      height: item.height,
      overflow,
    };
  });
  return {
    screenWidth: monitor.screen_width,
    screenHeight: monitor.screen_height,
    workX: monitor.left - monitor.screen_left,
    workY: monitor.top - monitor.screen_top,
    workWidth: monitor.width,
    workHeight: monitor.height,
    monitorLabel,
    monitorOffline,
    hasOverflow: rects.some((item) => item.overflow),
    rects,
  };
}

/** 汇总方案内已勾选窗口的运行状态，供工作台卡片按钮与徽标使用。
 * @param preset 目标方案。
 * @param states 按窗口标识索引的实时进程状态。
 * @returns 窗口运行数量与聚合状态。
 */
export function summarizePresetRun(
  preset: MultiPreset,
  states: Readonly<Record<string, InstanceStatus>>,
): PresetRunSummary {
  /** selectedProfiles 决定一键启动与关闭的目标范围。 */
  const selectedProfiles = preset.profiles.filter((profile) => profile.selected);
  let running = 0;
  let startable = 0;
  let unknown = 0;
  for (const profile of selectedProfiles) {
    const state = states[profile.id];
    if (state === undefined) unknown += 1;
    else if (state.running) running += 1;
    else startable += 1;
  }
  const status: PresetRunSummary['status'] =
    selectedProfiles.length === 0
      ? 'idle'
      : running === selectedProfiles.length
        ? 'running'
        : running > 0
          ? 'partial'
          : unknown === selectedProfiles.length
            ? 'unknown'
            : 'idle';
  return {
    total: preset.profiles.length,
    selected: selectedProfiles.length,
    running,
    startable,
    unknown,
    status,
  };
}
