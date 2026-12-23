/** @file 创建批量进程并复用一次原生准备快照；取消和重复实例仍逐项重新确认。 */
import { createNativeBatchProcesses } from './batch-native-creation';
import { invoke } from '@tauri-apps/api/core';
import type { LaunchOptions } from '../hooks/useLaunchActions';
import type { useLaunchProgress } from '../hooks/useLaunchProgress';
import { windowTitle } from '../model/window-title';
import { requiresLaunchRestart } from '../model/game-update';
import type { InstanceStatus, WindowProfile } from '../model/window-types';
import type { BatchEntry } from './batch-window-readiness';
import { loadLaunchPerformance, type LaunchPerformance } from './launch-performance';
import { loadLaunchExperiments, type LaunchExperiments } from './launch-experiments';
import { parseLaunchPreparation, type LaunchPreparation } from '../model/launch-preparation';

/** 创建本次真正未运行的进程，不等待窗口加载。
 * @param options 本轮固定配置及状态通道。
 * @param selected 本轮勾选项。
 * @param progress 创建数量更新接口。
 * @param token 本轮独占的准备快照标识，由调用者在 finally 释放。
 * @param cancelled 是否停止尚未创建的进程。
 * @returns 已创建项和分类错误，失败不丢失已经创建的进程。
 */
export async function createBatchProcesses(
  options: LaunchOptions,
  selected: WindowProfile[],
  progress: ReturnType<typeof useLaunchProgress>,
  token: string,
  cancelled: () => boolean,
  configuration: LaunchPerformance = loadLaunchPerformance(),
  experiments: LaunchExperiments = loadLaunchExperiments(),
) {
  if (experiments.nativeCreation)
    return createNativeBatchProcesses(
      options,
      selected,
      progress,
      token,
      cancelled,
      configuration,
      experiments,
    );
  /** entries 保存本轮创建成功项；failures 保留原错误；needsCleanup 标记已发起过准备请求。 */
  const entries: BatchEntry[] = [];
  const failures: string[] = [];
  let needsCleanup = false;
  let preparation: LaunchPreparation | undefined;
  /** 首窗更新完成后停在当前位置，本轮已运行的窗口保持原关联。 */
  let restartRequired = false;
  for (const [index, profile] of selected.entries()) {
    if (cancelled()) break;
    /** title 与卡片保持一致，错误提示不暴露内部实例目录。 */
    const title = windowTitle(
      profile,
      options.saved.profiles.findIndex((item) => item.id === profile.id),
      options.accounts,
    );
    progress.update({ current: index + 1, title, stage: '创建游戏进程' });
    try {
      const status = await invoke<InstanceStatus>('instance_status', { id: profile.id });
      if (status.running) {
        options.setStates((previous) => ({ ...previous, [profile.id]: status }));
        continue;
      }
      if (cancelled()) break;
      if (!needsCleanup) {
        needsCleanup = true;
        /** accepted 为原生准备成功标记，未知返回值不能冒充准备完成。 */
        const accepted: unknown = await invoke('begin_launch_batch', {
          root: options.saved.root.trim(),
          ids: selected.map((item) => item.id),
          token,
          concurrency: configuration.concurrency,
          prefetchMib: experiments.prefetchMiB,
        });
        if (accepted !== true) throw new Error('批量启动准备结果无效。');
        if (experiments.prefetchMiB > 0)
          preparation = parseLaunchPreparation(
            await invoke<unknown>('launch_batch_diagnostics', { token }),
          );
      }
      if (cancelled()) break;
      /** 组间等待只由显式实验启用，并计入本轮创建耗时；默认没有暂停。 */
      if (
        entries.length > 0 &&
        entries.length % experiments.groupSize === 0 &&
        experiments.staggerMs > 0
      ) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, experiments.staggerMs));
        if (cancelled()) break;
      }
      const pid: unknown = await invoke('launch_instance', {
        root: options.saved.root.trim(),
        id: profile.id,
        highDpi: options.highDpi,
        accountId: profile.accountId ?? null,
        batchToken: token,
        initialSize: { width: profile.width, height: profile.height },
        priority: experiments.priority,
      });
      if (requiresLaunchRestart(pid)) {
        restartRequired = true;
        break;
      }
      if (!Number.isSafeInteger(pid) || Number(pid) < 1) throw new Error('未获取到游戏进程。');
      const processId = Number(pid);
      entries.push({ profile, pid: processId });
      progress.update({ created: entries.length });
      options.sized.current[profile.id] = processId;
      options.setStates((previous) => ({
        ...previous,
        [profile.id]: { pid: processId, running: true },
      }));
    } catch (reason) {
      failures.push(`${title}：${String(reason)}`);
      break;
    }
  }
  return {
    entries,
    failures,
    needsCleanup,
    preparation,
    creationTiming: undefined,
    restartRequired,
  };
}
