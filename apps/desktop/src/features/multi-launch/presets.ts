/** @file 多开方案跨功能公共入口，仅导出轻量模型、存储订阅与原地运行控制器。 */
import type { LayoutMonitor } from './model/layout-types';
import type { MultiAccount } from './model/multi-account-types';
import {
  computePresetMiniPreview as computePresetMiniPreviewPure,
  presetModeLabel,
  sortedPresets,
  summarizePresetRun,
} from './model/preset-helpers';
import type { MultiPreset, PresetMiniPreview } from './model/preset-types';
import type { WindowFrame } from './model/window-frames';
import { readPureModeSnapshot } from './services/pure-mode-store';
import { loadWindowFrames } from './services/window-frame-cache';

export { presetModeLabel, sortedPresets, summarizePresetRun };
export {
  evaluatePresetRunState,
  getFeaturedPreset,
  type PresetLaunchDisabledReason,
  type PresetRunEvaluationInput,
  type PresetRunState,
} from './model/preset-run-state';
export {
  buildPetFrontMenuEntry,
  buildPetPresetMenuEntry,
  collectSelectedProfileIds,
  type PetPresetMenuEntry,
  type PetPresetMenuIntent,
  type PetPresetSubmenuAction,
  type PetPresetSubmenuDivider,
  type PetPresetSubmenuEntry,
  type PetPresetUnifiedInput,
} from './model/pet-preset-menu-model';
export {
  parsePresetSettingsFromClientSettings,
  parsePresetSettingsValues,
  type PresetSettingsSnapshot,
} from './services/preset-settings-reader';
export { readPresetsStore, readSharedGameRoot } from './services/preset-store';
export type {
  MultiPreset,
  MultiPresetsStoreData,
  PresetLaunchProgress,
  PresetMiniPreview,
  PresetPreviewRect,
  PresetRunSummary,
} from './model/preset-types';
export type { LayoutMonitor, LayoutSettings } from './model/layout-types';
export type { InstanceStatus, WindowProfile } from './model/window-types';
export { BringToFrontButton, type BringToFrontButtonProps } from './components/BringToFrontButton';
export type { BringToFrontResult } from './services/bring-to-front';
export { useMultiPresets } from './hooks/useMultiPresets';
export { usePresetRuntime } from './hooks/usePresetRuntime';
export { usePureMode } from './hooks/usePureMode';
export { readPureModeSnapshot } from './services/pure-mode-store';

/** 计算工作台方案迷你预览；未显式传入装饰缓存或纯享模式时自动读取本机快照。
 * @param preset 目标方案。
 * @param accounts 已加载账号档案，用于解析窗口显示标题。
 * @param monitors 当前系统显示器列表。
 * @param frames 可选装饰缓存；省略时自动读取已保存的同屏实测装饰。
 * @param pureMode 可选游戏纯享模式覆盖；省略时读取当前全局快照。
 * @returns 迷你排列预览数据。
 */
export function computePresetMiniPreview(
  preset: MultiPreset,
  accounts: readonly MultiAccount[] = [],
  monitors: readonly LayoutMonitor[] = [],
  frames?: readonly WindowFrame[],
  pureMode: boolean = readPureModeSnapshot(),
): PresetMiniPreview {
  return computePresetMiniPreviewPure(
    preset,
    accounts,
    monitors,
    frames ?? loadWindowFrames(),
    pureMode,
  );
}
