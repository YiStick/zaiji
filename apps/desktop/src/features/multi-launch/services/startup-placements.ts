/** @file 从已验证的同屏装饰缓存预计算新窗口位置，最终排列继续按真实几何核验。 */
import type { LayoutMonitor, LayoutSettings } from '../model/layout-types';
import type { StartupPlacement } from '../model/startup-task';
import { framedProfiles, windowFrameHints, type WindowFrame } from '../model/window-frames';
import { previewWindows } from '../model/window-preview';
import type { WindowProfile } from '../model/window-types';
import { readPureModeSnapshot, zeroWindowFrameHints } from './pure-mode-store';
import { loadWindowFrames } from './window-frame-cache';

/** 仅为完整缓存且无冲突的计划提供提前定位，缺失缓存保持正常最终排列。
 * @param profiles 本次完整配置及选中顺序。
 * @param layout 固定排列参数。
 * @param monitor 当前目标显示器。
 * @param frames 本轮固定装饰快照，独立调用时读取缓存。
 * @param pureMode 是否启用游戏纯享模式，开启时以零装饰覆盖全部选中窗口。
 * @returns 按稳定标识索引的位置，包含原生复核用的外框宽高。
 */
export function startupPlacements(
  profiles: WindowProfile[],
  layout: LayoutSettings,
  monitor: LayoutMonitor | null,
  frames: WindowFrame[] = loadWindowFrames(),
  pureMode: boolean = readPureModeSnapshot(),
): Record<string, StartupPlacement> {
  if (!monitor) return {};
  /** 纯享模式直接使用零装饰，常规模式要求 hints 覆盖全部选中窗口。 */
  const hints = pureMode
    ? zeroWindowFrameHints(profiles, monitor.id)
    : windowFrameHints(profiles, frames, monitor.id);
  if (profiles.some((profile) => profile.selected && !hints[profile.id])) return {};
  const planned = previewWindows(framedProfiles(profiles, hints, {}), layout, monitor);
  if (
    planned.some(
      (item) =>
        item.conflict ||
        item.y < 0 ||
        item.x < -item.borderLeft ||
        item.x + item.width > monitor.width + item.borderRight ||
        item.y + item.height > monitor.height + item.borderBottom,
    )
  )
    return {};
  return Object.fromEntries(
    planned.map((item) => [
      item.id,
      { monitorId: monitor.id, x: item.x, y: item.y, width: item.width, height: item.height },
    ]),
  );
}
