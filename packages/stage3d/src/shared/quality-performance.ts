/** @file 4 档 3D 渲染画质性能消耗占比与硬件占用标定模型（桌面友好型标定 · R7 9700X + RTX 4070 SUPER）。 */
import type { Stage3DQualityTier } from "../core/quality-profiles.ts";

/** 单档位内部三大渲染子管线的算力消耗构成百分比（总和 100%）。 */
export interface Stage3DPipelineShare {
  /** 超采样像素填充与 MSAA/AF 纹理过滤占比（%）。 */
  readonly pixelFillPct: number;
  /** 多光源着色与 1024² 实时地面柔影 Pass 占比（%）。 */
  readonly lightingShadowPct: number;
  /** 骨骼蒙皮矩阵更新与氛围粒子占比（%）。 */
  readonly skinningParticlePct: number;
}

/** 单个画质档位的性能消耗占比与基准硬件占用明细。 */
export interface Stage3DPerformanceMetrics {
  readonly tier: Stage3DQualityTier;
  /** 相对极致臻彩（ultra = 100%）的综合渲染算力消耗占比（%）。 */
  readonly performanceSharePct: number;
  /** 相对极致档节省的算力百分比（%）。 */
  readonly savedSharePct: number;
  /** 每秒像素吞吐预算（MPix/s = stageFps × pixelBudget / 1e6）。 */
  readonly throughputMPixPerSec: number;
  /** 基准显卡 RTX 4070 SUPER 单实例实测标定占用率（%）。 */
  readonly baselineGpuPct: number;
  /** 基准处理器 Ryzen 7 9700X 单实例主线程标定占用率（%）。 */
  readonly baselineCpuPct: number;
  /** 档位内部子管线消耗占比拆解（总和 100%）。 */
  readonly pipelineShare: Stage3DPipelineShare;
}

/** 桌面友好型 4 档 3D 渲染性能消耗占比权威标定字典。 */
export const STAGE3D_PERFORMANCE_METRICS: Readonly<
  Record<Stage3DQualityTier, Stage3DPerformanceMetrics>
> = {
  eco: {
    tier: "eco",
    performanceSharePct: 8,
    savedSharePct: 92,
    throughputMPixPerSec: 12,
    baselineGpuPct: 1.4,
    baselineCpuPct: 0.7,
    pipelineShare: {
      pixelFillPct: 50,
      lightingShadowPct: 14,
      skinningParticlePct: 36,
    },
  },
  balanced: {
    tier: "balanced",
    performanceSharePct: 24,
    savedSharePct: 76,
    throughputMPixPerSec: 33,
    baselineGpuPct: 3.6,
    baselineCpuPct: 1.2,
    pipelineShare: {
      pixelFillPct: 62,
      lightingShadowPct: 16,
      skinningParticlePct: 22,
    },
  },
  high: {
    tier: "high",
    performanceSharePct: 56,
    savedSharePct: 44,
    throughputMPixPerSec: 99,
    baselineGpuPct: 7.8,
    baselineCpuPct: 1.9,
    pipelineShare: {
      pixelFillPct: 70,
      lightingShadowPct: 16,
      skinningParticlePct: 14,
    },
  },
  ultra: {
    tier: "ultra",
    performanceSharePct: 100,
    savedSharePct: 0,
    throughputMPixPerSec: 288,
    baselineGpuPct: 14.5,
    baselineCpuPct: 2.6,
    pipelineShare: {
      pixelFillPct: 68,
      lightingShadowPct: 23,
      skinningParticlePct: 9,
    },
  },
} as const;

/** 查询指定画质档位的性能消耗占比与单行摘要文本。 */
export function getStage3DPerformanceSummary(tier: Stage3DQualityTier): {
  readonly metrics: Stage3DPerformanceMetrics;
  readonly badgeText: string;
  readonly breakdownText: string;
} {
  const m = STAGE3D_PERFORMANCE_METRICS[tier];
  return {
    metrics: m,
    badgeText: `消耗占比 ${m.performanceSharePct}% · GPU ~${m.baselineGpuPct}%`,
    breakdownText: `填充 ${m.pipelineShare.pixelFillPct}% · 光影 ${m.pipelineShare.lightingShadowPct}% · 骨骼 ${m.pipelineShare.skinningParticlePct}%`,
  };
}
