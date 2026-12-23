/** @file 多开方案启停状态评估纯函数，供工作台与桌宠右键菜单共用。 */
import { sortedPresets } from './preset-helpers';
import type { MultiPreset, PresetRunSummary } from './preset-types';

/** 方案不可启动时的稳定原因标识。 */
export type PresetLaunchDisabledReason =
  | ''
  | 'busy'
  | 'no-root'
  | 'no-preset'
  | 'no-selected'
  | 'all-running'
  | 'monitor-offline'
  | 'unknown';

/** 评估单个方案启停可用态的输入参数。 */
export interface PresetRunEvaluationInput {
  /** 目标多开方案；无可用方案时为空。 */
  readonly preset: MultiPreset | null;
  /** 目标方案勾选窗口的聚合运行统计。 */
  readonly summary: PresetRunSummary | null;
  /** 是否已配置有效的共享游戏安装根目录。 */
  readonly rootConfigured: boolean;
  /** 当前客户端是否存在运行中的多开启动或关闭任务。 */
  readonly isBusy: boolean;
  /** 当前忙碌任务是否正作用于该方案。 */
  readonly isPresetBusy?: boolean;
  /** 方案绑定的目标显示器是否已离线。 */
  readonly monitorOffline?: boolean;
}

/** 单个方案在工作台与桌宠菜单通用的启停可用态汇总。 */
export interface PresetRunState {
  /** 勾选窗口是否已全部运行。 */
  readonly allRunning: boolean;
  /** 是否仅有部分勾选窗口运行。 */
  readonly isPartial: boolean;
  /** 是否至少有一个勾选窗口正在运行。 */
  readonly hasRunning: boolean;
  /** 是否允许发起一键启动或补启剩余。 */
  readonly canLaunch: boolean;
  /** 是否允许发起一键关闭。 */
  readonly canClose: boolean;
  /** 紧凑按钮展示文案（启动中… / 已运行 / 补启剩余 / 一键启动）。 */
  readonly launchLabel: string;
  /** 不可启动时的结构化原因；可启动时为空串。 */
  readonly launchDisabledReason: PresetLaunchDisabledReason;
}

/**
 * 按置顶优先、最近修改倒序选取首选方案，与工作台标题栏展示逻辑保持一致。
 * @param presets 已保存的多开方案列表。
 * @returns 首选方案；列表为空时返回 null。
 */
export function getFeaturedPreset(presets: readonly MultiPreset[]): MultiPreset | null {
  return sortedPresets(presets)[0] ?? null;
}

/**
 * 统一计算指定多开方案的启停可用状态、紧凑按钮文案与不可启动原因。
 * @param input 方案、运行统计、目录配置态与忙碌状态。
 * @returns 可供工作台和桌宠右键菜单复用的运行态评估结果。
 */
export function evaluatePresetRunState(input: PresetRunEvaluationInput): PresetRunState {
  /** 解构各判断前提，确保所有入口使用完全一致的启停口径。 */
  const {
    preset,
    summary,
    rootConfigured,
    isBusy,
    isPresetBusy = false,
    monitorOffline = false,
  } = input;
  const allRunning = Boolean(preset && summary && summary.status === 'running');
  const isPartial = Boolean(preset && summary && summary.status === 'partial');
  const hasRunning = Boolean(preset && summary && summary.running > 0);
  const canLaunch = Boolean(
    preset &&
    summary &&
    rootConfigured &&
    !isBusy &&
    !allRunning &&
    summary.selected > 0 &&
    summary.startable > 0 &&
    !monitorOffline,
  );
  const canClose = Boolean(preset && hasRunning && !isBusy);
  const launchLabel = isPresetBusy
    ? '启动中…'
    : allRunning
      ? '已运行'
      : isPartial
        ? '补启剩余'
        : '一键启动';
  const launchDisabledReason: PresetLaunchDisabledReason = isBusy
    ? 'busy'
    : !rootConfigured
      ? 'no-root'
      : !preset
        ? 'no-preset'
        : !summary || summary.selected === 0
          ? 'no-selected'
          : allRunning
            ? 'all-running'
            : monitorOffline
              ? 'monitor-offline'
              : summary.startable === 0
                ? 'unknown'
                : '';

  return {
    allRunning,
    isPartial,
    hasRunning,
    canLaunch,
    canClose,
    launchLabel,
    launchDisabledReason,
  };
}
