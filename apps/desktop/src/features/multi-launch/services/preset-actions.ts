/** @file 多开方案的启动、重排与关闭异步执行器，不依赖多开页面挂载。 */
import { invoke } from '@tauri-apps/api/core';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { useLaunchProgress } from '../hooks/useLaunchProgress';
import type { LayoutMonitor } from '../model/layout-types';
import type { MultiAccount } from '../model/multi-account-types';
import type { MultiPreset } from '../model/preset-types';
import { windowFrameHints } from '../model/window-frames';
import type { InstanceStatus } from '../model/window-types';
import { launchBatch } from './batch-launch';
import { clearLaunchedWindowOwner } from './launched-preset-titles';
import { loadLaunchExperiments } from './launch-experiments';
import { readSharedGameRoot } from './preset-store';
import { readPureModeSnapshot, zeroWindowFrameHints } from './pure-mode-store';
import { completeStartupLayout } from './startup-layout';
import { startupPlacements } from './startup-placements';
import { loadWindowFrames } from './window-frame-cache';

/** 执行器共用的状态回调与并发控制引用。 */
export interface PresetActionContext {
  /** 已加载账号与当前显示器列表。 */
  readonly accounts: readonly MultiAccount[];
  readonly monitors: readonly LayoutMonitor[];
  readonly states: Readonly<Record<string, InstanceStatus>>;
  /** 进程状态、反馈与进度更新回调。 */
  readonly sized: MutableRefObject<Record<string, number>>;
  readonly initializing: MutableRefObject<Set<string>>;
  readonly cancelBatch: MutableRefObject<boolean>;
  readonly launching: ReturnType<typeof useLaunchProgress>;
  readonly setStates: Dispatch<SetStateAction<Record<string, InstanceStatus>>>;
  readonly setError: Dispatch<SetStateAction<string>>;
  readonly setMessage: (message: string, persistent?: boolean) => void;
  readonly setBusy: (busy: '' | 'launch' | 'arrange' | 'close' | 'front') => void;
  readonly refreshMonitors: () => Promise<LayoutMonitor[]>;
}

/** 解析方案绑定的显示器；原显示器离线时明确报错。
 * @param preset 目标方案。
 * @param monitors 系统已识别的显示器列表。
 * @returns 目标显示器或错误消息。
 */
export function resolvePresetMonitor(
  preset: MultiPreset,
  monitors: readonly LayoutMonitor[],
): { monitor: LayoutMonitor } | { error: string } {
  if (monitors.length === 0) return { error: '未检测到可用显示器，请稍后重试。' };
  if (preset.monitorId) {
    const matched = monitors.find((item) => item.id === preset.monitorId);
    if (!matched) return { error: '原显示器已断开，请前往多开窗口页重新选择显示器。' };
    return { monitor: matched };
  }
  return { monitor: monitors.find((item) => item.primary) ?? monitors[0] };
}

/** 读取本机高 DPI 偏好，默认启用。@returns 是否启用高 DPI 覆盖。 */
function readHighDpi(): boolean {
  try {
    return localStorage.getItem('pinganchong-multi-high-dpi') !== 'off';
  } catch {
    return true;
  }
}

/** 启动或补启指定方案勾选的未运行窗口，并在全部就绪后按方案排列。
 * @param preset 目标方案。
 * @param ctx 共享状态与进度回调。
 * @returns 启动流程结束后的任务。
 */
export async function executePresetLaunch(
  preset: MultiPreset,
  ctx: PresetActionContext,
): Promise<void> {
  const root = readSharedGameRoot().trim();
  if (!root) {
    ctx.setError('请先前往「多开窗口」配置游戏安装目录。');
    return;
  }
  const selected = preset.profiles.filter((profile) => profile.selected);
  if (selected.length === 0) {
    ctx.setError('当前方案没有勾选需要启动的窗口。');
    return;
  }
  const latestMonitors = ctx.monitors.length ? ctx.monitors : await ctx.refreshMonitors();
  const target = resolvePresetMonitor(preset, latestMonitors);
  if ('error' in target) {
    ctx.setError(target.error);
    return;
  }
  const screen = target.monitor;
  const frames = loadWindowFrames();
  const pureMode = readPureModeSnapshot();
  const experiments = loadLaunchExperiments();
  const planVersion = crypto.randomUUID();
  let timing: Awaited<ReturnType<typeof completeStartupLayout>>['timing'] | undefined;
  await launchBatch(
    {
      presetId: preset.id,
      saved: { root, profiles: preset.profiles },
      highDpi: readHighDpi(),
      sized: ctx.sized,
      initializing: ctx.initializing,
      setStates: ctx.setStates,
      setError: ctx.setError,
      setBusy: (value) => ctx.setBusy(value ? 'launch' : ''),
      setMessage: ctx.setMessage,
      accounts: [...ctx.accounts],
      planVersion,
      experiments,
      startupPlacements: (profiles) =>
        preset.profiles.some((item) => ctx.states[item.id]?.running)
          ? {}
          : startupPlacements(profiles, preset.layout, screen, frames, pureMode),
      onWindowReady: async (profiles) => {
        const result = await completeStartupLayout(profiles, preset.layout, screen, {
          planVersion,
          experiments,
          frames,
          pureMode,
        });
        timing = result.timing;
        return true;
      },
      readLayoutTiming: () => timing,
    },
    ctx.launching,
    ctx.cancelBatch,
  );
}

/** 排列指定方案内正在运行的勾选窗口。
 * @param preset 目标方案。
 * @param ctx 共享状态回调。
 * @returns 排列成功返回真。
 */
export async function executePresetArrange(
  preset: MultiPreset,
  ctx: PresetActionContext,
): Promise<boolean> {
  const selected = preset.profiles.filter((profile) => profile.selected);
  const runningIds = selected.filter((item) => ctx.states[item.id]?.running).map((item) => item.id);
  if (runningIds.length === 0) {
    ctx.setError('当前方案没有正在运行的勾选窗口。');
    return false;
  }
  const latestMonitors = ctx.monitors.length ? ctx.monitors : await ctx.refreshMonitors();
  const target = resolvePresetMonitor(preset, latestMonitors);
  if ('error' in target) {
    ctx.setError(target.error);
    return false;
  }
  try {
    const frameHints = readPureModeSnapshot()
      ? zeroWindowFrameHints(selected, target.monitor.id)
      : windowFrameHints(selected, loadWindowFrames(), target.monitor.id);
    const count = await invoke<number>('arrange_instances', {
      windows: selected.map(({ id, width, height, x, y }) => ({ id, width, height, x, y })),
      activeIds: runningIds,
      frameHints,
      ...preset.layout,
      ...(preset.layout.mode === 'custom' ? { gap: 0, margin: 0 } : {}),
      monitorId: target.monitor.id,
    });
    ctx.setMessage(`已按「${preset.name}」排列 ${count} 个窗口。`);
    return true;
  } catch (reason) {
    ctx.setError(`排列失败：${String(reason)}`);
    return false;
  }
}

/** 批量关闭指定方案内正在运行的勾选窗口。
 * @param preset 目标方案。
 * @param force 是否强制结束进程。
 * @param ctx 共享状态回调。
 * @returns 关闭任务。
 */
export async function executePresetClose(
  preset: MultiPreset,
  force: boolean,
  ctx: PresetActionContext,
): Promise<void> {
  const ids = preset.profiles
    .filter((profile) => profile.selected && ctx.states[profile.id]?.running)
    .map((profile) => profile.id);
  if (ids.length === 0) {
    ctx.setMessage(`「${preset.name}」当前没有运行中的窗口。`);
    return;
  }
  const outcomes = await Promise.allSettled(
    ids.map(async (id) => {
      await invoke(force ? 'force_close_instance' : 'close_instance', { id });
      return id;
    }),
  );
  let closed = 0;
  const closedForceIds: string[] = [];
  const failures: string[] = [];
  for (const outcome of outcomes) {
    if (outcome.status === 'fulfilled') {
      closed += 1;
      if (force) closedForceIds.push(outcome.value);
    } else {
      failures.push(String(outcome.reason));
    }
  }
  if (closedForceIds.length > 0) {
    ctx.setStates((previous) => {
      const next = { ...previous };
      for (const id of closedForceIds) {
        clearLaunchedWindowOwner(id);
        next[id] = { pid: null, running: false };
      }
      return next;
    });
  }
  if (closed > 0) ctx.setMessage(`已关闭「${preset.name}」的 ${closed} 个窗口。`);
  else if (failures.length) ctx.setMessage(`「${preset.name}」未能关闭窗口，请查看错误详情。`);
  if (failures.length) ctx.setError(`${failures.length} 个窗口关闭失败：${failures[0]}`);
}
