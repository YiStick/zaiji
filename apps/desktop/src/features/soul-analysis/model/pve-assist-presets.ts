/** @file 汇总 18 位常规 PVE 辅助式神预设并提供按分组或编号筛选的辅助入口。 */
import { pveCoreAssistPartA } from './pve-assist-core-a';
import { pveCoreAssistPartB } from './pve-assist-core-b';
import { pveExtendedAssistPartA } from './pve-assist-ext-a';
import { pveExtendedAssistPartB } from './pve-assist-ext-b';
import type { PveAssistPlan, PveAssistPreset } from './pve-types';

/** 核心 8 位 PVE 辅助预设（保留参考图二全部多方案）。 */
export const pveCoreAssistPresets: readonly PveAssistPreset[] = [
  ...pveCoreAssistPartA,
  ...pveCoreAssistPartB,
];

/** 生态补充 10 位高频 PVE 辅助预设。 */
export const pveExtendedAssistPresets: readonly PveAssistPreset[] = [
  ...pveExtendedAssistPartA,
  ...pveExtendedAssistPartB,
];

/** 完整 18 位常规 PVE 辅助预设清单（核心 8 位 + 扩展 10 位）。 */
export const pveAssistPresets: readonly PveAssistPreset[] = [
  ...pveCoreAssistPresets,
  ...pveExtendedAssistPresets,
];

/**
 * 按预设编号查找单个辅助配置。
 * @param presetId 辅助卡片预设编号。
 * @returns 匹配的辅助预设或空。
 */
export function findAssistPreset(presetId: string): PveAssistPreset | null {
  return pveAssistPresets.find((item) => item.id === presetId) ?? null;
}

/**
 * 按方案编号查找单个辅助方案原始定义（含满暴与主属性约束）。
 * @param planId 辅助方案编号。
 * @returns 匹配的辅助方案定义或空。
 */
export function findAssistPlan(planId: string): PveAssistPlan | null {
  for (const preset of pveAssistPresets) {
    const matched = preset.plans.find((plan) => plan.planId === planId);
    if (matched) return matched;
  }
  return null;
}

/**
 * 根据启用列表筛选本次待计算的辅助式神预设。
 * @param enabledIds 可选的预设编号集合；为空或未传时返回全部 18 位。
 * @returns 待计算的辅助预设数组。
 */
export function selectAssistPresets(enabledIds?: readonly string[]): PveAssistPreset[] {
  if (!enabledIds || enabledIds.length === 0) return [...pveAssistPresets];
  const allowed = new Set(enabledIds);
  return pveAssistPresets.filter((item) => allowed.has(item.id));
}
