/** @file 原生连续初始化批量窗口，前端只汇总进度和分类结果，不接力尺寸命令。 */
import type { LaunchOptions } from '../hooks/useLaunchActions';
import type { useLaunchProgress } from '../hooks/useLaunchProgress';
import type { StartupPlacement } from '../model/startup-task';
import { windowTitle } from '../model/window-title';
import type { BatchEntry } from './batch-window-readiness';
import { initializeWindow } from './initialize-window';
import {
  applyLaunchedWindowTitle,
  clearLaunchedWindowOwner,
  registerLaunchedWindowOwner,
} from './launched-preset-titles';
import type { LaunchPerformance } from './launch-performance';
import type { WindowLaunchTiming } from './launch-timing';

/** 每窗提交一次任务，等待并行、原生许可限流。
 * @param entries 新建窗口。
 * @param options 固定配置和反馈。
 * @param progress 真正完成数量。
 * @param configuration 固定尺寸策略。
 * @param batchBegan JS批次起点，只记录收到进度的时刻。
 * @param token 原生批次。
 * @param placements 已知同屏外框的预设位置。
 * @returns 分类结果及独立的原生阶段诊断。
 */
export async function prepareNativeWindows(
  entries: BatchEntry[],
  options: LaunchOptions,
  progress: ReturnType<typeof useLaunchProgress>,
  configuration: LaunchPerformance,
  batchBegan: number,
  token: string | undefined,
  placements: Record<string, StartupPlacement>,
) {
  /** began是流水线起点；ready只按完整成功结果递增。 */
  const began = performance.now();
  /** 持久顺序索引只构建一次，回调不再逐窗扫描完整配置。 */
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
  const results = await Promise.all(
    entries.map(async (entry, index) => {
      /** timing保留前端观察时刻和独立原生计时，不混合两个时钟。 */
      const timing: WindowLaunchTiming = {
        slot: index + 1,
        waitMs: 0,
        resizeMs: 0,
        visible: false,
        ready: false,
        queueMs: 0,
      };
      const title = windowTitle(
        entry.profile,
        indices.get(entry.profile.id) ?? index,
        options.accounts,
      );
      let waitFailure = '',
        sizeFailure = '';
      /** observed不通过进度宣告尺寸成功。 */
      const observed = () => {
        timing.visible = true;
        timing.visibleAtMs ??= performance.now() - batchBegan;
      };
      try {
        const result = await initializeWindow(
          entry.profile,
          configuration,
          token,
          placements[entry.profile.id],
          observed,
          {
            planVersion: options.planVersion,
            loadSampling: options.experiments?.loadSampling,
            asynchronousMovement: options.experiments?.asynchronousMovement,
            overlapPlacement: options.experiments?.overlapPlacement,
            discoveryIntervalMs: options.experiments?.discoveryIntervalMs,
            confirmationMs: options.experiments?.confirmationMs,
          },
        );
        timing.nativeJob = result.timing;
        timing.diagnostics = result.diagnostics;
        timing.waitMs = result.timing.wait_ms;
        timing.queueMs = result.timing.queue_ms;
        timing.resizeMs = result.timing.resize_ms;
        timing.placedEarly = result.placed;
        const profileIndex = indices.get(entry.profile.id) ?? index;
        if (result.visible) {
          observed();
          await applyLaunchedWindowTitle(
            entry.profile,
            profileIndex,
            options.accounts,
            options.presetId,
            entry.pid,
          );
        }
        timing.visible = result.visible;
        timing.ready = result.ready;
        timing.native = result.native;
        if (result.ready) {
          timing.readyAtMs = performance.now() - batchBegan;
          ready += 1;
          progress.update({ ready });
        } else if (result.visible) sizeFailure = `${title}：${result.error}`;
        else {
          waitFailure = `${title}：${result.error}`;
          delete options.sized.current[entry.profile.id];
          clearLaunchedWindowOwner(entry.profile.id);
        }
      } catch (reason) {
        waitFailure = `${title}：${String(reason)}`;
      }
      return { timing, waitFailure, sizeFailure };
    }),
  );
  return {
    visible: results.filter((item) => item.timing.visible).length,
    ready,
    waitFailures: results.map((item) => item.waitFailure).filter(Boolean),
    sizeFailures: results.map((item) => item.sizeFailure).filter(Boolean),
    windowTimings: results.map((item) => item.timing),
    waitMs: Math.max(0, ...results.map((item) => item.timing.waitMs)),
    resizeMs: Math.max(0, ...results.map((item) => item.timing.resizeMs)),
    pipelineMs: performance.now() - began,
  };
}
