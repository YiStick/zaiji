/** @file 一次原生调用连续创建全部窗口，通道仅更新数量，最终结果逐项校验并保留部分成功。 */
import { Channel, invoke } from '@tauri-apps/api/core';
import type { LaunchOptions } from '../hooks/useLaunchActions';
import type { useLaunchProgress } from '../hooks/useLaunchProgress';
import type { WindowProfile } from '../model/window-types';
import { parseNativeCreation, type CreationTiming } from '../model/native-creation';
import { windowTitle } from '../model/window-title';
import { updateStageLabel } from '../model/game-update';
import { parseLaunchPreparation, type LaunchPreparation } from '../model/launch-preparation';
import type { LaunchExperiments } from './launch-experiments';
import type { LaunchPerformance } from './launch-performance';

/** 原生创建共用准备token；所有真实进程由旧创建逻辑逐窗登记后才返回。
 * @param options 固定启动上下文。@param selected 选中配置。@param progress 真实进度。
 * @param token 本轮准备标识。@param cancelled 仅取消后续创建。@param configuration 尺寸并发策略。
 * @param experiments 本轮固定单因素实验。@returns 已创建项、部分失败和创建诊断。
 */
export async function createNativeBatchProcesses(
  options: LaunchOptions,
  selected: WindowProfile[],
  progress: ReturnType<typeof useLaunchProgress>,
  token: string,
  cancelled: () => boolean,
  configuration: LaunchPerformance,
  experiments: LaunchExperiments,
) {
  /** cleanup在准备发起前置真，失败也释放同token；诊断只在本轮内使用。 */
  let needsCleanup = false;
  let preparation: LaunchPreparation | undefined;
  const failures: string[] = [];
  const entries: Array<{ profile: WindowProfile; pid: number }> = [];
  /** active与单调进度防止晚到通道消息污染下一轮；取消IPC仅发一次。 */
  let active = true;
  let lastSlot = 0;
  let lastCreated = 0;
  let cancelling = false;
  let cancelError = '';
  let cancelTask: Promise<void> | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let creationTiming: CreationTiming | undefined;
  /** 仅在原生确认首窗已更新且退出后提示重开。 */
  let restartRequired = false;
  const indices = new Map(options.saved.profiles.map((profile, index) => [profile.id, index]));
  /** 取消只标记对应原生任务，失败保留反馈，不能宣称实际停止。
   * @returns 无返回值；请求在finally等待完成。
   */
  function requestCancel() {
    if (!active || cancelling || !cancelled()) return;
    cancelling = true;
    cancelTask = invoke<unknown>('cancel_batch_creation', { token })
      .then((accepted) => {
        if (typeof accepted !== 'boolean') cancelError = '取消请求返回了无效结果。';
      })
      .catch((reason: unknown) => {
        cancelError = '取消后续创建失败：' + String(reason);
      });
  }
  try {
    if (cancelled())
      return { entries, failures, needsCleanup, preparation, creationTiming, restartRequired };
    needsCleanup = true;
    const accepted: unknown = await invoke('begin_launch_batch', {
      root: options.saved.root.trim(),
      ids: selected.map((profile) => profile.id),
      token,
      concurrency: configuration.concurrency,
      prefetchMib: experiments.prefetchMiB,
    });
    if (accepted !== true) throw new Error('批量启动准备结果无效。');
    if (experiments.prefetchMiB > 0)
      preparation = parseLaunchPreparation(
        await invoke<unknown>('launch_batch_diagnostics', { token }),
      );
    if (cancelled())
      return { entries, failures, needsCleanup, preparation, creationTiming, restartRequired };
    /** 浏览器测试允许没有通道，最终经过校验的返回值仍是唯一事实来源。 */
    let channel: Channel<unknown> | undefined;
    if (Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')) {
      channel = new Channel<unknown>();
      channel.onmessage = (value: unknown) => {
        if (
          !active ||
          typeof value !== 'object' ||
          value === null ||
          !('slot' in value) ||
          !('created' in value)
        )
          return;
        const slot = Number(value.slot);
        const created = Number(value.created);
        if (
          !Number.isInteger(value.slot) ||
          !Number.isInteger(value.created) ||
          slot < lastSlot ||
          slot < 1 ||
          slot > selected.length ||
          created < lastCreated ||
          created < 0 ||
          created > slot
        )
          return;
        lastSlot = slot;
        lastCreated = created;
        /** 只有本批原生通道的已知更新状态可以修改阶段说明。 */
        const stage = 'update' in value ? updateStageLabel(value.update) : undefined;
        progress.update({
          current: slot,
          created,
          title: windowTitle(
            selected[slot - 1],
            indices.get(selected[slot - 1].id) ?? slot - 1,
            options.accounts,
          ),
          stage: stage ?? '创建游戏进程',
        });
        requestCancel();
      };
    }
    const began = performance.now();
    const pending = invoke<unknown>('create_batch_instances', {
      input: {
        token,
        root: options.saved.root.trim(),
        highDpi: options.highDpi,
        priority: experiments.priority,
        groupSize: experiments.groupSize,
        staggerMs: experiments.staggerMs,
        entries: selected.map(({ id, accountId, width, height }) => ({
          id,
          accountId: accountId ?? null,
          width,
          height,
        })),
      },
      ...(channel ? { onEvent: channel } : {}),
    });
    timer = setInterval(requestCancel, 50);
    const result = parseNativeCreation(await pending, selected.length);
    restartRequired = result.restartRequired;
    creationTiming = { ...result.timing, roundtrip_ms: performance.now() - began };
    for (const item of result.entries) {
      const profile = selected[item.slot - 1];
      options.setStates((previous) => ({
        ...previous,
        [profile.id]: { pid: item.pid, running: true },
      }));
      if (item.created) {
        entries.push({ profile, pid: item.pid });
        options.sized.current[profile.id] = item.pid;
      }
    }
    progress.update({ current: result.entries.length, created: entries.length });
    if (result.failure) {
      const profile = selected[result.failure.slot - 1];
      failures.push(
        windowTitle(profile, indices.get(profile.id) ?? result.failure.slot - 1, options.accounts) +
          '：' +
          result.failure.error,
      );
    }
  } catch (reason) {
    failures.push(String(reason));
  } finally {
    active = false;
    if (timer !== undefined) clearInterval(timer);
    await cancelTask;
    if (cancelError) failures.push(cancelError);
  }
  return { entries, failures, needsCleanup, preparation, creationTiming, restartRequired };
}
