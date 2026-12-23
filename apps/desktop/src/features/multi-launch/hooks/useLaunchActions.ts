/** @file 统一执行单窗口启动、批量启动与关闭，保留可选账号档案参数。 */
import { Channel, invoke } from '@tauri-apps/api/core';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { useRef } from 'react';
import type { MultiAccount } from '../model/multi-account-types';
import { windowTitle } from '../model/window-title';
import { gameUpdatedMessage, requiresLaunchRestart, updateStageLabel } from '../model/game-update';
import type { InstanceStatus, WindowProfile } from '../model/window-types';
import { launchBatch } from '../services/batch-launch';
import { executeIdsBringToFront } from '../services/bring-to-front';
import { closeManagedInstances } from '../services/close-instances';
import { loadLaunchPerformance } from '../services/launch-performance';
import { initializeSingleWindow } from '../services/initialize-single-window';
import { loadLaunchExperiments } from '../services/launch-experiments';
import {
  applyLaunchedWindowTitle,
  clearLaunchedWindowOwner,
  registerLaunchedWindowOwner,
} from '../services/launched-preset-titles';
import type { StartupPlacement } from '../model/startup-task';
import type { StartupLayoutTiming } from '../model/startup-layout';
import type { StartupLayoutSession } from '../model/startup-session';
import type { Saved } from '../services/window-config';
import { useLaunchProgress } from './useLaunchProgress';

/** 启动操作所需的持久配置与反馈通道。 */
export interface LaunchOptions {
  /** 启动前捕获固定布局，防止收尾读取新表单；参数决定已有窗口时禁用提前定位。 */ captureLayout?: () => StartupLayoutSession;
  /** 本轮内存版本，只传原生作一致性核验，不写计时历史。 */ planVersion?: string;
  /** 固定实验策略，避免任务中途重新读取存储。 */ experiments?: StartupLayoutSession['experiments'];
  /** 窗口配置、DPI 偏好和本次已调整尺寸的进程。 */
  presetId?: string;
  saved: Saved;
  highDpi: boolean;
  sized: MutableRefObject<Record<string, number>>;
  /** 暂停启动队列内窗口的后台尺寸初始化，避免与批量收尾抢操作。 */ initializing: MutableRefObject<
    Set<string>
  >;
  /** 运行状态与界面错误、忙碌、说明的状态更新函数。 */
  setStates: Dispatch<SetStateAction<Record<string, InstanceStatus>>>;
  setError: Dispatch<SetStateAction<string>>;
  setBusy: Dispatch<SetStateAction<string>>;
  /** 显示操作反馈；需要用户阅读的重开提示保持显示。 */
  setMessage: (message: string, persistent?: boolean) => void;
  /** 窗口就绪后应用当前布局，返回是否排列完成。 */
  onWindowReady?: (profiles: WindowProfile[]) => Promise<boolean>;
  /** 只读取本轮经过校验的收尾诊断，不跨轮沿用。 */ readLayoutTiming?: () =>
    StartupLayoutTiming | undefined;
  /** 只为本轮新建且缓存可信的窗口提供提前定位。 */ startupPlacements?: (
    profiles: WindowProfile[],
  ) => Record<string, StartupPlacement>;
  /** 账号默认标题与卡片及实际游戏窗口保持一致。 */ accounts: MultiAccount[];
}
/** 管理启动进度和取消标记。
 * @param options 窗口设置与反馈通道。
 * @returns 单窗口、批量启动及关闭操作。
 */
export function useLaunchActions(options: LaunchOptions) {
  /** 单窗口操作沿用同一份配置及反馈，批量流程交给独立阶段执行器。 */
  const {
    saved,
    highDpi,
    sized,
    initializing,
    setStates,
    setError,
    setBusy,
    setMessage,
    onWindowReady,
    accounts,
  } = options;
  /** 取消标记只停止尚未启动的窗口；进度来自实际窗口状态。 */
  const cancelBatch = useRef(false);
  const launching = useLaunchProgress();
  /** 启动已配置的窗口，报告系统错误，不尝试自动输入凭据。
   * @param profile 用户选择的窗口配置。
   * @returns 启动操作。
   */
  async function start(profile: WindowProfile) {
    if (initializing.current.size > 0) return;
    if (!saved.root.trim()) {
      setError('请选择游戏根目录。');
      return;
    }
    /** configuration 固定本次启动策略，单窗口与批量窗口使用相同实验设置。 */
    const session = options.captureLayout?.();
    const experiments = session?.experiments ?? loadLaunchExperiments();
    const configuration = loadLaunchPerformance();
    /** 未勾选窗口单独启动时仅按自身排布，不被前方未运行的勾选项挤到后排。 */
    const singleLayoutProfiles = profile.selected
      ? saved.profiles
      : [{ ...profile, selected: true }];
    const placements =
      (session?.startupPlacements ?? options.startupPlacements)?.(singleLayoutProfiles) ?? {};
    setBusy(profile.id);
    setError('');
    setMessage('');
    initializing.current.add(profile.id);
    launching.begin(1);
    launching.update({
      current: 1,
      title: windowTitle(
        profile,
        saved.profiles.findIndex((item) => item.id === profile.id),
        accounts,
      ),
      stage: '启动游戏进程',
    });
    try {
      /** 点击后重新核实，防止界面旧状态让已运行的窗口重复进入启动流程。 */
      const status = await invoke<InstanceStatus>('instance_status', { id: profile.id });
      if (status.running) {
        setStates((previous) => ({ ...previous, [profile.id]: status }));
        setMessage('窗口已在运行，无需启动。');
        return;
      }
      /** channel 只在本次调用期间接收游戏更新进度。 */
      let channel: Channel<unknown> | undefined;
      if (Object.prototype.hasOwnProperty.call(window, '__TAURI_INTERNALS__')) {
        channel = new Channel<unknown>();
        channel.onmessage = (value) => {
          /** stage 只接受原生协议定义的状态。 */
          const stage = updateStageLabel(value);
          if (stage) launching.update({ stage });
        };
      }
      /** result 是已登记的 PID 或首窗更新后需要重开的结果。 */
      const result: unknown = await invoke('launch_instance', {
        root: saved.root.trim(),
        id: profile.id,
        highDpi,
        accountId: profile.accountId ?? null,
        initialSize: { width: profile.width, height: profile.height },
        priority: experiments.priority,
        ...(channel ? { onEvent: channel } : {}),
      }).finally(() => {
        if (channel) channel.onmessage = () => {};
      });
      if (requiresLaunchRestart(result)) {
        setMessage(gameUpdatedMessage, true);
        return;
      }
      /** pid 标记已保留的实际进程，不代表已登录。 */
      if (typeof result !== 'number' || !Number.isSafeInteger(result) || result < 1)
        throw new Error('未获取到游戏进程。');
      const pid = result;
      const profileIndex = Math.max(
        0,
        saved.profiles.findIndex((item) => item.id === profile.id),
      );
      registerLaunchedWindowOwner({
        presetId: options.presetId,
        profile,
        index: profileIndex,
        pid,
      });
      setStates((previous) => ({ ...previous, [profile.id]: { pid, running: true } }));
      sized.current[profile.id] = pid;
      launching.update({ created: 1, stage: '等待游戏窗口' });
      const initialized = await initializeSingleWindow(
        profile,
        configuration,
        placements[profile.id],
        {
          planVersion: session?.planVersion,
          loadSampling: experiments.loadSampling,
          asynchronousMovement: experiments.asynchronousMovement,
          overlapPlacement: experiments.overlapPlacement,
          discoveryIntervalMs: experiments.discoveryIntervalMs,
        },
        experiments,
      );
      if (!initialized.visible) throw new Error(initialized.error ?? '游戏窗口未出现。');
      await applyLaunchedWindowTitle(profile, profileIndex, accounts, options.presetId, pid);
      const sizeConfirmed = initialized.ready;
      if (!sizeConfirmed) setError(`窗口尺寸未确认：${initialized.error}`);
      /** 原生启动模式已完成三次稳定复测，直接按实测边界排列；未勾选单窗仅排自身。 */
      launching.update({ ready: sizeConfirmed ? 1 : 0, stage: '应用排列方案' });
      const arranged =
        (await (session?.onWindowReady ?? onWindowReady)?.(singleLayoutProfiles)) ?? false;
      if (arranged) launching.update({ layoutDone: true });
      /** resultMessage 只根据实际排列和尺寸结果选择，不用嵌套条件掩盖部分成功。 */
      let resultMessage = '窗口已启动并排列，请在游戏中登录。';
      if (!arranged) resultMessage = '窗口已启动，自动排列未完成，请查看排列区域提示。';
      else if (!sizeConfirmed) resultMessage = '窗口已应用排列方案，尺寸未确认，请查看尺寸错误。';
      setMessage(resultMessage);
    } catch (reason) {
      delete sized.current[profile.id];
      clearLaunchedWindowOwner(profile.id);
      setError(String(reason));
    } finally {
      initializing.current.delete(profile.id);
      launching.finish();
      setBusy('');
    }
  }
  /** 先创建全部进程，再逐窗等待与确认尺寸，最后统一排列。@returns 批量启动任务。 */
  async function startAll() {
    await launchBatch(options, launching, cancelBatch);
  }
  /** 单个窗口请求正常关闭，批量操作直接结束已核实关联的进程。
   * @param ids 已关联且仍运行的窗口标识。
   * @param force 是否强制结束进程。
   * @returns 关闭请求操作。
   */
  async function close(ids: string[], force = false) {
    await closeManagedInstances(ids, force, { setStates, setError, setBusy, setMessage });
  }
  /** 将已勾选且正在运行的窗口一键前置到前台。@param ids 运行中窗口标识列表。@returns 前置任务。 */
  async function bringToFront(ids: readonly string[]) {
    await executeIdsBringToFront(ids, { setBusy, setError, setMessage });
  }
  return { start, startAll, close, bringToFront, cancelBatch, progress: launching.progress };
}
