/** @file 单窗启动共用原生连续任务，显式回退实验仍保留旧等待协议。 */
import { invoke } from '@tauri-apps/api/core';
import type { StartupPlacement, StartupControls } from '../model/startup-task';
import type { ResizeOutcome, WindowProfile } from '../model/window-types';
import { initializeWindow } from './initialize-window';
import type { LaunchExperiments } from '../model/launch-experiments';
import { loadLaunchExperiments } from './launch-experiments';
import type { LaunchPerformance } from './launch-performance';
import { waitForInstance } from './wait-for-instance';

/** 初始化已创建的单窗；尺寸失败不丢失主窗口可见状态。
 * @param profile 当前目标窗口。
 * @param configuration 固定策略。
 * @param placement 可选的同屏预设位置。
 * @param diagnostics 同一轮布局版本及采样开关。
 * @param experiments 启动开始时固定的实验参数。
 * @returns 实际可见、尺寸结果及错误。
 */
export async function initializeSingleWindow(
  profile: WindowProfile,
  configuration: LaunchPerformance,
  placement?: StartupPlacement,
  diagnostics?: StartupControls,
  experiments: LaunchExperiments = loadLaunchExperiments(),
) {
  if (experiments.nativePipeline)
    return initializeWindow(
      profile,
      configuration,
      undefined,
      experiments.earlyPlacement ? placement : undefined,
      undefined,
      diagnostics,
    );
  await waitForInstance(profile.id, () => false);
  try {
    const resized = await invoke<ResizeOutcome | null>('resize_instance', {
      id: profile.id,
      width: profile.width,
      height: profile.height,
      starting: true,
      tuning: {
        adaptive: configuration.profile === 'adaptive',
        asynchronous: configuration.asynchronous,
      },
    });
    if (!resized) throw new Error('窗口尚未准备好，无法设置尺寸。');
    return { visible: true, ready: true, error: null };
  } catch (reason) {
    return { visible: true, ready: false, error: String(reason) };
  }
}
