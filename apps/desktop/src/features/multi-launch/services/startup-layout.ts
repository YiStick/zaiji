/** @file 单次IPC完成启动后排列，当前装饰由原生统一计算并在成功后写入本机缓存。 */
import { invoke } from '@tauri-apps/api/core';
import type { LayoutMonitor, LayoutSettings } from '../model/layout-types';
import { parseStartupLayout } from '../model/startup-layout';
import type { LaunchExperiments } from '../model/launch-experiments';
import { loadLaunchExperiments } from './launch-experiments';
import { rememberWindowFrames, ZERO_WINDOW_FRAME, type WindowFrame } from '../model/window-frames';
import type { WindowProfile } from '../model/window-types';
import { readPureModeSnapshot, zeroWindowFrameHints } from './pure-mode-store';
import { loadWindowFrames, saveWindowFrames } from './window-frame-cache';

/** 按完整配置一次收尾；运行占用、尺寸和位置均由原生实时核实。
 * @param profiles 当前完整配置，未运行勾选项保留占位。
 * @param layout 固定布局参数。
 * @param monitor 用户选择的目标显示器。
 * @param snapshot 本轮固定版本、实验、装饰缓存与纯享开关快照。
 * @returns 最终完成数量、真实几何及阶段计时。
 */
export async function completeStartupLayout(
  profiles: WindowProfile[],
  layout: LayoutSettings,
  monitor: LayoutMonitor,
  snapshot?: {
    planVersion: string;
    experiments: LaunchExperiments;
    frames: WindowFrame[];
    pureMode?: boolean;
  },
) {
  /** pureMode 为真时全量传入零装饰提示与零兜底，避免未运行槽位误加常规标题栏高度。 */
  const pureMode = snapshot?.pureMode ?? readPureModeSnapshot();
  /** frames只含目标屏幕历史装饰；fallbackHint为最新公共兜底，own索引保留自身优先规则。 */
  const frames = pureMode
    ? []
    : (snapshot?.frames ?? loadWindowFrames()).filter(
        (frame) => !frame.monitorId || frame.monitorId === monitor.id,
      );
  const fallbackHint = pureMode ? ZERO_WINDOW_FRAME : (frames.at(-1) ?? null);
  const own = new Map(frames.map((frame) => [frame.id, frame]));
  const frameHints = pureMode
    ? zeroWindowFrameHints(profiles, monitor.id)
    : Object.fromEntries(
        profiles.flatMap((profile) => {
          const frame = own.get(profile.id);
          return frame ? [[profile.id, frame]] : [];
        }),
      );
  /** began与roundtrip_ms属于前端同一单调时钟；value在协议校验前保持unknown。 */
  const began = performance.now();
  const value: unknown = await invoke('arrange_ready_instances', {
    input: {
      planVersion: snapshot?.planVersion ?? null,
      asynchronousMovement: (snapshot?.experiments ?? loadLaunchExperiments()).asynchronousMovement,
      windows: profiles.map(({ id, width, height, x, y }) => ({ id, width, height, x, y })),
      selectedIds: profiles.filter((profile) => profile.selected).map((profile) => profile.id),
      ...layout,
      ...(layout.mode === 'custom' ? { columns: 1, gap: 0, margin: 0 } : {}),
      ...(layout.mode === 'cascade' ? { columns: 1 } : {}),
      monitorId: monitor.id,
      frameHints,
      fallbackHint,
    },
  });
  if (
    snapshot &&
    (typeof value !== 'object' ||
      value === null ||
      !('plan_version' in value) ||
      value.plan_version !== snapshot.planVersion)
  )
    throw new Error('启动排列布局版本不一致。');
  const roundtrip_ms = performance.now() - began;
  const result = parseStartupLayout(
    value,
    profiles.map((profile) => profile.id),
  );
  saveWindowFrames(rememberWindowFrames(loadWindowFrames(), result.geometries));
  return { ...result, timing: { ...result.timing, roundtrip_ms } };
}
