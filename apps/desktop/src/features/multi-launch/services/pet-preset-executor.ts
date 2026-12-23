/** @file 按需动态加载的桌宠多开执行器，负责在收到桌宠委托时实时执行启动/补启、前置或并发关闭。 */
import { invoke } from '@tauri-apps/api/core';
import type { LayoutMonitor } from '../model/layout-types';
import type { MultiAccount } from '../model/multi-account-types';
import { getFeaturedPreset } from '../model/preset-run-state';
import type { MultiPreset } from '../model/preset-types';
import type { InstanceStatus } from '../model/window-types';
import { bringInstancesToFront, formatBringToFrontMessage } from './bring-to-front';
import { clearLaunchedWindowOwner } from './launched-preset-titles';
import { executePresetLaunch, type PresetActionContext } from './preset-actions';
import { readPresetsStore } from './preset-store';

/** 执行结果反馈结构，由调用方统一回推桌宠气泡。 */
export interface PetPresetExecutionFeedback {
  /** 提示级别：常规气泡或错误条。 */
  readonly level: 'info' | 'error';
  /** 面向桌宠气泡的中文反馈文案。 */
  readonly message: string;
}

/** 桌宠委托动作载荷。 */
export interface PetPresetExecutionRequest {
  /** 操作类型：启动/补启、强制关闭或窗口前置。 */
  readonly action: 'start' | 'close' | 'front';
  /** 目标多开方案稳定标识。 */
  readonly presetId: string;
  /** 已加载的共享多开账号档案。 */
  readonly accounts: readonly MultiAccount[];
  /** 当前是否处于 Tauri 桌面运行环境。 */
  readonly desktop: boolean;
  /** 进度气泡回调。 */
  readonly onProgress: (message: string) => void;
}

/** 并发探测方案内勾选窗口的实时运行态，供启动补启、前置与强制关闭复用。
 * @param preset 目标多开方案。
 * @returns 窗口标识到实时状态的映射。
 */
async function probePresetStatuses(preset: MultiPreset): Promise<Record<string, InstanceStatus>> {
  /** selected 为当前方案中已勾选的窗口配置。 */
  const selected = preset.profiles.filter((profile) => profile.selected);
  if (selected.length === 0) return {};
  /** entries 汇总单窗并发查询结果，单窗异常返回空值忽略。 */
  const entries = await Promise.all(
    selected.map(async (profile): Promise<readonly [string, InstanceStatus] | null> => {
      try {
        /** status 为原生返回的单窗进程状态。 */
        const status = await invoke<InstanceStatus>('instance_status', { id: profile.id });
        return status ? [profile.id, status] : null;
      } catch {
        return null;
      }
    }),
  );
  /** states 将成功探测的窗口映射为键值对象。 */
  const states: Record<string, InstanceStatus> = {};
  for (const entry of entries) {
    if (entry) states[entry[0]] = entry[1];
  }
  return states;
}

/** 并发强制关闭目标方案内所有运行中的勾选窗口，保留首个错误文案。
 * @param preset 目标多开方案。
 * @returns 已关闭数量与首个错误文案。
 */
async function closeLiveRunningProfiles(
  preset: MultiPreset,
): Promise<{ readonly closed: number; readonly error: string }> {
  /** states 为实时探测结果；runningIds 筛出正在运行的窗口标识。 */
  const states = await probePresetStatuses(preset);
  const runningIds = Object.entries(states)
    .filter(([, status]) => Boolean(status.running))
    .map(([id]) => id);
  if (runningIds.length === 0) return { closed: 0, error: '' };
  /** outcomes 收集并发强制关闭的逐项结果。 */
  const outcomes = await Promise.allSettled(
    runningIds.map((id) => invoke<void>('force_close_instance', { id })),
  );
  /** closed 与 firstError 分别记录关闭成功数和首条异常详情。 */
  let closed = 0;
  let firstError = '';
  for (const [index, outcome] of outcomes.entries()) {
    if (outcome.status === 'fulfilled') {
      clearLaunchedWindowOwner(runningIds[index]);
      closed += 1;
    } else if (!firstError) {
      firstError = String(outcome.reason);
    }
  }
  return { closed, error: firstError };
}

/** 实时核验并前置目标方案内所有运行中的勾选窗口，返回气泡反馈。
 * @param target 目标多开方案。
 * @param desktop 当前是否处于桌面端。
 * @param onProgress 进度气泡回调。
 * @returns 前置执行反馈。
 */
async function bringLiveRunningProfilesToFront(
  target: MultiPreset,
  desktop: boolean,
  onProgress: (message: string) => void,
): Promise<PetPresetExecutionFeedback> {
  if (!desktop) {
    return {
      level: 'info',
      message: formatBringToFrontMessage({ brought: 0, restored: 0, missing: 0 }, target.name),
    };
  }
  onProgress(`正在前置「${target.name}」…`);
  /** states 为实时探测结果；runningIds 严格沿用方案内窗口顺序，保证首窗置于最前。 */
  const states = await probePresetStatuses(target);
  const runningIds = target.profiles
    .filter((profile) => profile.selected && Boolean(states[profile.id]?.running))
    .map((profile) => profile.id);
  if (runningIds.length === 0) {
    return {
      level: 'info',
      message: formatBringToFrontMessage({ brought: 0, restored: 0, missing: 0 }, target.name),
    };
  }
  try {
    /** result 记录本次原生前置与恢复最小化窗口统计。 */
    const result = await bringInstancesToFront(runningIds);
    return { level: 'info', message: formatBringToFrontMessage(result, target.name) };
  } catch (reason) {
    return { level: 'error', message: `前置窗口失败：${String(reason)}` };
  }
}

/**
 * 按需执行单次桌宠多开方案启停或前置请求，不依赖主窗常驻轮询状态。
 * @param request 动作类型、目标方案标识、账号列表与进度回调。
 * @returns 面向桌宠气泡的最终反馈。
 */
export async function executePetPresetRequest(
  request: PetPresetExecutionRequest,
): Promise<PetPresetExecutionFeedback> {
  /** presets 为本地保存的全部方案；target 优先匹配指定标识，否则回退首选方案。 */
  const { presets } = readPresetsStore();
  const target = presets.find((item) => item.id === request.presetId) ?? getFeaturedPreset(presets);
  if (!target) return { level: 'error', message: '未找到可用的多开方案。' };

  if (request.desktop) {
    try {
      /** busy 检测原生启动队列是否正忙。 */
      const busy = await invoke<unknown>('get_launch_workload');
      if (busy === true) return { level: 'info', message: '多开任务正在执行中，请稍候。' };
    } catch {
      /* 无法查询工作负载时继续走真实执行校验。 */
    }
  }

  if (request.action === 'front') {
    return bringLiveRunningProfilesToFront(target, request.desktop, request.onProgress);
  }

  if (request.action === 'close') {
    if (!request.desktop) {
      return { level: 'info', message: `「${target.name}」当前没有运行中的窗口。` };
    }
    request.onProgress(`正在关闭「${target.name}」…`);
    /** live 为并发关闭后的数量与错误汇总。 */
    const live = await closeLiveRunningProfiles(target);
    if (live.error) return { level: 'error', message: `关闭失败：${live.error}` };
    if (live.closed > 0) {
      return { level: 'info', message: `已关闭「${target.name}」的 ${live.closed} 个窗口。` };
    }
    return { level: 'info', message: `「${target.name}」当前没有运行中的窗口。` };
  }

  request.onProgress(`正在启动「${target.name}」…`);
  /** lastError、lastMessage、localStates 为单次启动执行器收集的瞬态反馈。 */
  let lastError = '';
  let lastMessage = '';
  let localStates = request.desktop ? await probePresetStatuses(target) : {};
  /** 按需读取显示器列表供方案布局使用。@returns 显示器数组。 */
  const refreshMonitors = async (): Promise<LayoutMonitor[]> => {
    try {
      /** items 为原生返回的显示器列表。 */
      const items = await invoke<LayoutMonitor[]>('list_layout_monitors');
      return Array.isArray(items) ? items : [];
    } catch {
      return [];
    }
  };
  /** ctx 构造与工作台同口径的方案执行上下文。 */
  const ctx: PresetActionContext = {
    accounts: request.accounts,
    monitors: [],
    states: localStates,
    sized: { current: {} },
    initializing: { current: new Set<string>() },
    cancelBatch: { current: false },
    launching: { progress: null, begin: () => {}, update: () => {}, finish: () => {} },
    setStates: (updater) => {
      localStates = typeof updater === 'function' ? updater(localStates) : updater;
    },
    setError: (updater) => {
      lastError = typeof updater === 'function' ? updater(lastError) : updater;
    },
    setMessage: (msg) => {
      lastMessage = msg;
    },
    setBusy: () => {},
    refreshMonitors,
  };
  await executePresetLaunch(target, ctx);
  if (lastError) return { level: 'error', message: lastError };
  return { level: 'info', message: lastMessage || `已完成「${target.name}」启动操作。` };
}
