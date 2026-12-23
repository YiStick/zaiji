/** @file 提供 PVE 矩阵与辅助默认选项构建及缓存签名序列化工具。 */
import { pveSpeedDpsPresets } from './pve-speed-dps-presets';
import type { PveAssistOptions, PveMatrixOptions } from './pve-types';

/** PVE 缓存结构版本；计算口径或预设变更时递增以自动失效旧缓存。 */
export const pveCacheVersion = 3;

/**
 * 生成默认输出矩阵选项（须佐之男、满暴、六星 +15、4 列默认首领）。
 * @param heroId 可选标杆式神编号，默认须佐之男。
 * @returns 默认输出矩阵求解选项。
 */
export function createDefaultPveMatrixOptions(heroId = '389'): PveMatrixOptions {
  return {
    heroId,
    fullCritOnly: true,
    superStar: false,
    minSpeed: null,
    validInnateOnly: false,
    includeExtendedColumns: false,
    maxLevelOnly: true,
    sixStarOnly: true,
  };
}

/**
 * 生成默认常规辅助求解选项（六星 +15、全部 18 位辅助）。
 * @returns 默认常规辅助求解选项。
 */
export function createDefaultPveAssistOptions(): PveAssistOptions {
  return {
    maxLevelOnly: true,
    sixStarOnly: true,
    validInnateOnly: false,
  };
}

/** 规范化矩阵选项为稳定可序列化对象。@param opt 矩阵选项。@returns 规范化对象或空。 */
function normalizeMatrixSignature(opt: PveMatrixOptions | null) {
  if (!opt) return null;
  return {
    h: opt.heroId,
    bp: opt.customBasePanel ?? null,
    mo: opt.metricOverride ?? null,
    fc: opt.fullCritOnly,
    ss: opt.superStar,
    ms: opt.minSpeed ?? null,
    vi: opt.validInnateOnly,
    ec: opt.includeExtendedColumns,
    ml: opt.maxLevelOnly,
    sx: opt.sixStarOnly,
    ql: opt.qualifiedLine ?? null,
    gl: opt.graduatedLine ?? null,
    ex: [...(opt.extraSuitIds ?? [])].sort(),
    mb: opt.maxBranches ?? null,
  };
}

/** 规范化辅助选项为稳定可序列化对象。@param opt 辅助选项。@returns 规范化对象或空。 */
function normalizeAssistSignature(opt: PveAssistOptions | null) {
  if (!opt) return null;
  /** thresholds 按方案编号排序后展开，防止对象键顺序导致签名漂移。 */
  const thresholds = opt.customThresholds
    ? Object.keys(opt.customThresholds)
        .sort()
        .map((key) => [key, opt.customThresholds![key]])
    : null;
  return {
    ml: opt.maxLevelOnly,
    sx: opt.sixStarOnly,
    vi: opt.validInnateOnly,
    ep: [...(opt.enabledPresetIds ?? [])].sort(),
    ct: thresholds,
    mb: opt.maxBranches ?? null,
  };
}

/**
 * 为缓存键生成稳定的选项签名字符串，避免不同开关配置误命中同一缓存。
 * @param matrixOptions 输出矩阵选项（可空）。
 * @param assistOptions 辅助求解选项（可空）。
 * @returns 规范化的签名文本。
 */
export function buildPveOptionsSignature(
  matrixOptions: PveMatrixOptions | null,
  assistOptions: PveAssistOptions | null,
): string {
  return JSON.stringify({
    v: pveCacheVersion,
    sd: pveSpeedDpsPresets.map((preset) => preset.id),
    m: normalizeMatrixSignature(matrixOptions),
    a: normalizeAssistSignature(assistOptions),
  });
}
