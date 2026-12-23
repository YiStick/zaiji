/** @file 先创建全部勾选进程，再按窗口衔接出现等待与尺寸确认，最后统一排列。 */
import { invoke } from '@tauri-apps/api/core';
import type { MutableRefObject } from 'react';
import type { LaunchOptions } from '../hooks/useLaunchActions';
import { gameUpdatedMessage } from '../model/game-update';
import type { useLaunchProgress } from '../hooks/useLaunchProgress';
import type { BatchEntry } from './batch-window-readiness';
import { prepareBatchWindows } from './batch-window-readiness';
import { createBatchProcesses } from './batch-create-processes';
import { loadLaunchPerformance } from './launch-performance';
import { loadLaunchExperiments } from './launch-experiments';
import { batchLaunchResult } from './batch-launch-result';
import type { WindowLaunchTiming } from './launch-timing';
import type { CreationTiming } from '../model/native-creation';
import type { LaunchPreparation } from '../model/launch-preparation';
import { saveLaunchTiming } from './launch-timing';
import { probeLaunchNetwork } from './launch-network';

/** 批量启动时不让窗口加载和排列阻塞下一次进程创建。
 * @param options 启动环境、配置及界面反馈。
 * @param progress 实际阶段与完成数量的更新通道。
 * @param cancelled 只取消尚未创建的进程，已创建的窗口继续收尾。
 * @returns 所有已创建进程的等待、尺寸与排列完成后的任务。
 */
export async function launchBatch(
  options: LaunchOptions,
  progress: ReturnType<typeof useLaunchProgress>,
  cancelled: MutableRefObject<boolean>,
): Promise<void> {
  /** 捕获后本轮回调不再通过layoutRef读取新设置。 */
  const session = options.captureLayout?.();
  if (session) options = { ...options, ...session };
  /** 本轮使用固定配置快照，避免用户修改表单影响已经启动的窗口。 */
  const { saved, initializing, setBusy, setError, setMessage, onWindowReady } = options;
  const selected = saved.profiles.filter((profile) => profile.selected);
  if (initializing.current.size > 0) return;
  if (!saved.root.trim() || selected.length === 0) {
    setError('请选择游戏根目录并勾选窗口。');
    return;
  }
  /** 阶段计时采用单调时钟，错误逐项保留，已启动窗口仍会统一收尾。 */
  const began = performance.now();
  let entries: BatchEntry[] = [];
  let preparation: LaunchPreparation | undefined;
  /** 本轮原生连续创建诊断，旧路径保持缺失。 */
  let creationNative: CreationTiming | undefined;
  /** token 限定单次准备快照，configuration 固定本批性能策略。 */
  const token = crypto.randomUUID();
  const configuration = loadLaunchPerformance();
  const experiments = options.experiments ?? loadLaunchExperiments();
  options = { ...options, experiments };
  const placements = experiments.earlyPlacement
    ? (options.startupPlacements?.(saved.profiles) ?? {})
    : {};
  /** batchPrepared 标记原生准备已发起；失败也清理同 token，全部已运行时不清理空批次。 */
  let batchPrepared = false;
  const failures: string[] = [];
  /** 尺寸异常单独报告，不能汇总成进程启动失败。 */
  const sizeFailures: string[] = [];
  let createMs = 0,
    waitMs = 0,
    resizeMs = 0,
    layoutMs = 0,
    ready = 0;
  /** 重叠阶段总耗时单独记录，逐窗最大等待与最大尺寸耗时不能直接相加。 */
  let pipelineMs = 0;
  let windowTimings: WindowLaunchTiming[] = [];
  /** 主窗口可见与尺寸通过分别计数，排列不能由尺寸成功数决定。 */
  let visibleCount = 0,
    layoutDone = false;
  cancelled.current = false;
  setBusy('batch');
  setError('');
  setMessage('');
  progress.begin(selected.length);
  /** 网络探测与进程创建并行，不阻塞启动，结果随本轮计时一起保存。 */
  const networkProbe = probeLaunchNetwork();
  selected.forEach((profile) => initializing.current.add(profile.id));
  try {
    const created = await createBatchProcesses(
      options,
      selected,
      progress,
      token,
      () => cancelled.current,
      configuration,
      experiments,
    );
    entries = created.entries;
    preparation = created.preparation;
    creationNative = created.creationTiming;
    batchPrepared = created.needsCleanup;
    failures.push(...created.failures);
    createMs = performance.now() - began;
    if (created.restartRequired) {
      setMessage(gameUpdatedMessage, true);
      return;
    }
    if (entries.length === 0) {
      if (!failures.length)
        setMessage(cancelled.current ? '已取消启动。' : '勾选的窗口均已运行，无需启动。');
      return;
    }
    /** 进度按本轮实际创建的窗口收尾；若创建中途失败，立即在进度框保留原计划数与首个失败原因。 */
    const creationFailure = created.failures[0];
    progress.update({
      total: entries.length,
      current: entries.length,
      title: '',
      stage: creationFailure ? '部分创建失败，正在收尾已创建窗口' : '等待窗口并确认尺寸',
      ...(creationFailure ? { requested: selected.length, creationFailure } : {}),
    });
    /** 每个窗口一出现即开始原生稳定确认，全部收尾后再排列；不额外固定暂停。 */
    const prepared = await prepareBatchWindows(
      entries,
      options,
      progress,
      configuration,
      began,
      token,
      placements,
      experiments.nativePipeline,
    );
    visibleCount = prepared.visible;
    ready = prepared.ready;
    waitMs = prepared.waitMs;
    resizeMs = prepared.resizeMs;
    pipelineMs = prepared.pipelineMs;
    windowTimings = prepared.windowTimings;
    failures.push(...prepared.waitFailures);
    sizeFailures.push(...prepared.sizeFailures);
    progress.update({ stage: '最终排列' });
    const layoutBegan = performance.now();
    const arranged = visibleCount > 0 ? ((await onWindowReady?.(saved.profiles)) ?? false) : false;
    layoutMs = performance.now() - layoutBegan;
    layoutDone = arranged;
    if (arranged) progress.update({ layoutDone: true });
    /** 尺寸异常保留错误，同时准确报告已完成的位置排列。 */
    const unconfirmed = visibleCount - ready;
    const seconds = ((performance.now() - began) / 1000).toFixed(1);
    setMessage(
      batchLaunchResult({
        cancelled: cancelled.current,
        ready,
        started: entries.length,
        visible: visibleCount,
        arranged,
        unconfirmed,
        seconds,
      }),
    );
  } catch (reason) {
    failures.push(String(reason));
  } finally {
    try {
      if (batchPrepared) await invoke('end_launch_batch', { token });
    } catch (reason) {
      failures.push(`批次清理失败：${String(reason)}`);
    }
    if (failures.length || sizeFailures.length)
      setError(
        [
          failures.length ? `启动或窗口等待失败 ${failures.length} 项：${failures[0]}` : '',
          sizeFailures.length
            ? `${visibleCount} 个游戏窗口已显示；${sizeFailures.length} 个窗口尺寸未确认：${sizeFailures[0]}`
            : '',
        ]
          .filter(Boolean)
          .join('；'),
      );
    selected.forEach((profile) => initializing.current.delete(profile.id));
    saveLaunchTiming({
      configuration,
      experiments,
      preparation,
      creationNative,
      environment: {
        logicalCores: navigator.hardwareConcurrency || 0,
        highDpi: options.highDpi,
        targets: selected.map(({ width, height }) => ({ width, height })),
      },
      revision: 'startup-confirmation-v8',
      network: await networkProbe,
      layoutNative: layoutDone ? options.readLayoutTiming?.() : undefined,
      firstVisibleMs:
        visibleCount > 0
          ? Math.min(
              ...windowTimings.filter((item) => item.visible).map((item) => item.visibleAtMs ?? 0),
            )
          : undefined,
      allVisibleMs:
        visibleCount === entries.length && entries.length
          ? Math.max(...windowTimings.map((item) => item.visibleAtMs ?? 0))
          : undefined,
      allReadyMs:
        ready === entries.length && entries.length
          ? Math.max(...windowTimings.map((item) => item.readyAtMs ?? 0))
          : undefined,
      createMs,
      waitMs,
      resizeMs,
      pipelineMs,
      windowTimings,
      layoutMs,
      totalMs: performance.now() - began,
      requested: selected.length,
      started: entries.length,
      ready,
      visible: visibleCount,
      layoutDone,
      failures: failures.length + sizeFailures.length,
      cancelled: cancelled.current,
    });
    progress.finish();
    setBusy('');
  }
}
