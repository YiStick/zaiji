/** @file 捕获启动布局版本与装饰快照，同一轮的提前定位和收尾禁止读取更新中的表单。 */
import { useRef } from 'react';
import type { LayoutMonitor, LayoutSettings } from '../model/layout-types';
import type { StartupLayoutSession } from '../model/startup-session';
import type { StartupLayoutTiming } from '../model/startup-layout';
import type { WindowProfile } from '../model/window-types';
import { loadLaunchExperiments } from '../services/launch-experiments';
import { readPureModeSnapshot } from '../services/pure-mode-store';
import { completeStartupLayout } from '../services/startup-layout';
import { completeStartupLayoutLegacy } from '../services/startup-layout-legacy';
import { startupPlacements } from '../services/startup-placements';
import { loadWindowFrames } from '../services/window-frame-cache';

/** 提供固定启动会话，独立调用arrangeReady仍立即捕获当次参数。
 * @param layout 当前表单。@param monitor 当前目标屏幕。@param arrange 旧协议对照。
 * @param setBusy 操作反馈。@param setMessage 结果反馈。@param revise 几何刷新。
 * @returns 会话工厂和兼容调用入口。
 */
export function useStartupLayout(
  layout: LayoutSettings,
  monitor: LayoutMonitor | null,
  arrange: (windows: WindowProfile[], profiles: WindowProfile[]) => Promise<boolean>,
  setBusy: (busy: boolean) => void,
  setMessage: (message: string) => void,
  revise: (update: (previous: number) => number) => void,
) {
  /** 兼容手动读取的最近诊断，真正启动会话独立保留自己的结果。 */
  const startupTiming = useRef<StartupLayoutTiming | undefined>(undefined);
  /** 捕获后不再读取layoutRef或另一轮缓存。@returns 新版本的独立启动会话。 */
  function captureStartup(): StartupLayoutSession {
    /** settings/screen/frames/pureMode 固定本轮物理布局来源，experiments 固定对照条件。 */
    const settings = { ...layout };
    const screen = monitor ? { ...monitor } : null;
    const frames = loadWindowFrames();
    const pureMode = readPureModeSnapshot();
    const experiments = loadLaunchExperiments();
    const planVersion = crypto.randomUUID();
    /** completion合并重复收尾；timing只属于本次，失败时保持缺失。 */
    let completion: Promise<boolean> | undefined;
    let timing: StartupLayoutTiming | undefined;
    /** 执行固定版本，屏幕移除由原生按原ID明确报错，不切换其他屏幕。
     * @param profiles 本轮持久窗口快照。@returns 精确排列是否成功。
     */
    async function complete(profiles: WindowProfile[]) {
      startupTiming.current = undefined;
      setBusy(true);
      setMessage('');
      try {
        if (!experiments.nativeLayout) return await completeStartupLayoutLegacy(profiles, arrange);
        if (!screen) throw new Error('请先选择可用显示器');
        const result = await completeStartupLayout(profiles, settings, screen, {
          planVersion,
          experiments,
          frames,
          pureMode,
        });
        timing = result.timing;
        startupTiming.current = timing;
        revise((previous) => previous + 1);
        setMessage(`已排列 ${result.count} 个窗口。`);
        return true;
      } catch (reason) {
        setMessage('启动后排列失败：' + String(reason));
        return false;
      } finally {
        setBusy(false);
      }
    }
    return {
      planVersion,
      experiments,
      startupPlacements: (profiles) =>
        startupPlacements(profiles, settings, screen, frames, pureMode),
      onWindowReady: (profiles) => (completion ??= complete(profiles)),
      readLayoutTiming: () => timing,
    };
  }
  return {
    startupTiming,
    captureStartup,
    arrangeReady: (profiles: WindowProfile[]) => captureStartup().onWindowReady(profiles),
    startupPlacements: (profiles: WindowProfile[]) => startupPlacements(profiles, layout, monitor),
  };
}
