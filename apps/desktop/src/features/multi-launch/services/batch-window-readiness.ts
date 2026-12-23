/** @file 按窗口串接出现等待与尺寸确认，让不同窗口的两个阶段重叠执行。 */
import { invoke } from '@tauri-apps/api/core';
import type { LaunchOptions } from '../hooks/useLaunchActions';
import type { useLaunchProgress } from '../hooks/useLaunchProgress';
import { parseNativeResizeTiming } from '../model/resize-timing';
import { windowTitle } from '../model/window-title';
import type { ResizeOutcome, WindowProfile } from '../model/window-types';
import type { WindowLaunchTiming } from './launch-timing';
import { waitForInstance } from './wait-for-instance';
import { createInitializationGate, loadLaunchPerformance } from './launch-performance';
import type { LaunchPerformance } from './launch-performance';
import { loadLaunchExperiments } from './launch-experiments';
import { prepareNativeWindows } from './batch-native-windows';
import {
  applyLaunchedWindowTitle,
  clearLaunchedWindowOwner,
  registerLaunchedWindowOwner,
} from './launched-preset-titles';
import type { StartupPlacement } from '../model/startup-task';

/** 仅包含本轮实际创建的窗口，不重新初始化已经运行的实例。 */
export interface BatchEntry {
  /** 本轮配置快照和新建进程号。 */ profile: WindowProfile;
  pid: number;
}

/** 逐窗等待并确认尺寸，全部收尾后才允许调用者统一排列。
 * @param entries 本轮已经创建的进程。
 * @param options 尺寸设置、初始化保护和标题解析环境。
 * @param progress 真实就绪数量的进度通道。
 * @returns 真实完成数量、分类错误、逐窗耗时及重叠阶段总耗时。
 */
export async function prepareBatchWindows(
  entries: BatchEntry[],
  options: LaunchOptions,
  progress: ReturnType<typeof useLaunchProgress>,
  configuration: LaunchPerformance = loadLaunchPerformance(),
  batchBegan = performance.now(),
  token?: string,
  placements: Record<string, StartupPlacement> = {},
  nativePipeline = loadLaunchExperiments().nativePipeline,
) {
  if (nativePipeline)
    return prepareNativeWindows(
      entries,
      options,
      progress,
      configuration,
      batchBegan,
      token,
      placements,
    );
  /** began 标记重叠阶段起点；ready 是已通过原生稳定校验的数量。 */
  const began = performance.now();
  const indices = new Map(options.saved.profiles.map((profile, index) => [profile.id, index]));
  for (const [index, entry] of entries.entries()) {
    registerLaunchedWindowOwner({
      presetId: options.presetId,
      profile: entry.profile,
      index: indices.get(entry.profile.id) ?? index,
      pid: entry.pid,
    });
  }
  let ready = 0;
  /** initialize 只限制原生尺寸操作；可见性等待始终并行，不因排队低估窗口出现时间。 */
  const initialize = createInitializationGate(configuration.concurrency);
  const results = await Promise.all(
    entries.map(async (entry, index) => {
      /** timing 只记录序号、时间和结果，避免把账号、路径或进程号写入计时记录。 */
      const timing: WindowLaunchTiming = {
        slot: index + 1,
        waitMs: 0,
        resizeMs: 0,
        visible: false,
        ready: false,
        queueMs: 0,
      };
      const waitBegan = performance.now();
      const profileIndex = indices.get(entry.profile.id) ?? index;
      const title = windowTitle(entry.profile, profileIndex, options.accounts);
      let waitFailure = '',
        sizeFailure = '';
      try {
        await waitForInstance(entry.profile.id, () => false);
        timing.visible = true;
        timing.visibleAtMs = performance.now() - batchBegan;
        await applyLaunchedWindowTitle(
          entry.profile,
          profileIndex,
          options.accounts,
          options.presetId,
          entry.pid,
        );
      } catch (reason) {
        delete options.sized.current[entry.profile.id];
        clearLaunchedWindowOwner(entry.profile.id);
        waitFailure = `${title}：${String(reason)}`;
      }
      timing.waitMs = performance.now() - waitBegan;
      if (timing.visible) {
        /** resizeBegan 从自身主窗口出现开始计时，不等待其他窗口出现。 */
        const queuedAt = performance.now();
        try {
          await initialize(async () => {
            /** resizeBegan 仅覆盖实际执行，queueMs 单列槽位等待。 */
            const resizeBegan = performance.now();
            timing.queueMs = resizeBegan - queuedAt;
            try {
              const resized = await invoke<ResizeOutcome | null>('resize_instance', {
                id: entry.profile.id,
                width: entry.profile.width,
                height: entry.profile.height,
                starting: true,
                tuning: {
                  adaptive: configuration.profile === 'adaptive',
                  asynchronous: configuration.asynchronous,
                },
              });
              if (!resized) throw new Error('窗口尚未准备好，无法设置尺寸。');
              /** native 仅在数值和有界序列均通过校验后加入诊断记录。 */
              const native = parseNativeResizeTiming(resized.native_timing);
              if (native) timing.native = native;
              timing.ready = true;
              timing.readyAtMs = performance.now() - batchBegan;
              ready += 1;
              progress.update({ ready });
            } finally {
              timing.resizeMs = performance.now() - resizeBegan;
            }
          });
        } catch (reason) {
          /** 尺寸失败也保留已尝试 PID，避免排列结束后被轮询再次初始化。 */
          sizeFailure = `${title}：${String(reason)}`;
        }
      }
      return { timing, waitFailure, sizeFailure };
    }),
  );
  return {
    visible: results.filter((result) => result.timing.visible).length,
    ready,
    waitFailures: results.map((result) => result.waitFailure).filter(Boolean),
    sizeFailures: results.map((result) => result.sizeFailure).filter(Boolean),
    windowTimings: results.map((result) => result.timing),
    waitMs: Math.max(0, ...results.map((result) => result.timing.waitMs)),
    resizeMs: Math.max(0, ...results.map((result) => result.timing.resizeMs)),
    pipelineMs: performance.now() - began,
  };
}
