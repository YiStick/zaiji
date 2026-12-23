/** @file 全仓唯一 4 档 3D 渲染画质预设（桌面友好型标定）与硬件基准常量。 */

/** 本机性能标定硬件基准说明。 */
export const STAGE3D_HARDWARE_BASELINE =
  "Ryzen 7 9700X · RTX 4070 SUPER · 4K 60Hz" as const;

/** 用户自主可控的 4 档画质模式（节能清润 / 均衡高清 / 超清原画 / 极致臻彩）。 */
export type Stage3DQualityTier = "eco" | "balanced" | "high" | "ultra";

/** 渲染目标预算模式：desktop 用于常驻透明桌宠窗，stage 用于页内交互预览舞台。 */
export type Stage3DRenderMode = "desktop" | "stage";

/** 默认画质档位（均衡高清）。 */
export const DEFAULT_STAGE3D_QUALITY: Stage3DQualityTier = "balanced";

/** 4 档画质有序枚举。 */
export const STAGE3D_QUALITY_TIERS: readonly Stage3DQualityTier[] = [
  "eco",
  "balanced",
  "high",
  "ultra",
];

/** 单档画质完整渲染预算、采样过滤、帧率与光影配置。 */
export interface Stage3DQualityProfile {
  readonly id: Stage3DQualityTier;
  readonly shortLabel: string;
  readonly compactLabel: string;
  readonly subtitle: string;
  readonly label: string;
  /** 舞台预览常规帧率上限。 */
  readonly fps: number;
  /** 常驻桌宠常规帧率上限。 */
  readonly desktopFps: number;
  /** 15 秒无互动后的低功耗空闲帧率。 */
  readonly idleFps: number;
  readonly minPixelRatio: number;
  readonly maxPixelRatio: number;
  /** 页内交互舞台像素预算上限。 */
  readonly pixelBudget: number;
  /** 独立透明桌宠离屏像素预算上限。 */
  readonly desktopPixelBudget: number;
  /** 离屏目标请求的最大 MSAA 采样数；0 表示关闭 MSAA 并允许零离屏直出。 */
  readonly maxSamples: number;
  readonly pixelBudgetText: string;
  readonly antialias: boolean;
  readonly alphaToCoverage: boolean;
  readonly anisotropy: number;
  readonly powerPreference: "low-power" | "high-performance";
  readonly rimLightIntensity: number;
  readonly contactShadow: boolean;
  readonly particleCount: number;
  readonly previewPixelRatioCap: number;
}

/** 分辨率与点精灵校正倍率。 */
export interface Stage3DRenderResolution {
  readonly pixelRatio: number;
  readonly particleScale: number;
}

/** 桌面友好型 4 档渲染预设字典（eco 零离屏直出省电，balanced 日常主力，ultra 满血超采+柔影）。 */
export const STAGE3D_QUALITY_PROFILES: Readonly<
  Record<Stage3DQualityTier, Stage3DQualityProfile>
> = {
  eco: {
    id: "eco",
    shortLabel: "节能清润",
    compactLabel: "节能",
    subtitle: "节能",
    label: "节能 20fps",
    fps: 24,
    desktopFps: 20,
    idleFps: 12,
    minPixelRatio: 1.0,
    maxPixelRatio: 1.0,
    pixelBudget: 500_000,
    desktopPixelBudget: 300_000,
    maxSamples: 0,
    pixelBudgetText: "20/24fps · 1.0× 直出 · 1×AF · 0.5M",
    antialias: false,
    alphaToCoverage: false,
    anisotropy: 1,
    powerPreference: "low-power",
    rimLightIntensity: 0,
    contactShadow: false,
    particleCount: 24,
    previewPixelRatioCap: 1.0,
  },
  balanced: {
    id: "balanced",
    shortLabel: "均衡高清",
    compactLabel: "均衡",
    subtitle: "均衡",
    label: "均衡 30fps",
    fps: 30,
    desktopFps: 30,
    idleFps: 15,
    minPixelRatio: 1.0,
    maxPixelRatio: 1.5,
    pixelBudget: 1_100_000,
    desktopPixelBudget: 650_000,
    maxSamples: 2,
    pixelBudgetText: "30fps · 1.5× · 2×MSAA · 4×AF · 1.1M",
    antialias: true,
    alphaToCoverage: true,
    anisotropy: 4,
    powerPreference: "low-power",
    rimLightIntensity: 0.32,
    contactShadow: false,
    particleCount: 44,
    previewPixelRatioCap: 1.5,
  },
  high: {
    id: "high",
    shortLabel: "超清原画",
    compactLabel: "超清",
    subtitle: "超清",
    label: "超清 45fps",
    fps: 45,
    desktopFps: 30,
    idleFps: 15,
    minPixelRatio: 1.5,
    maxPixelRatio: 2.25,
    pixelBudget: 2_200_000,
    desktopPixelBudget: 1_200_000,
    maxSamples: 4,
    pixelBudgetText: "30/45fps · 2.25× · 4×MSAA · 8×AF · 2.2M",
    antialias: true,
    alphaToCoverage: true,
    anisotropy: 8,
    powerPreference: "high-performance",
    rimLightIntensity: 0.62,
    contactShadow: false,
    particleCount: 72,
    previewPixelRatioCap: 2.25,
  },
  ultra: {
    id: "ultra",
    shortLabel: "极致臻彩",
    compactLabel: "极致",
    subtitle: "极致",
    label: "极致 60fps",
    fps: 60,
    desktopFps: 60,
    idleFps: 15,
    minPixelRatio: 2.0,
    maxPixelRatio: 3.0,
    pixelBudget: 4_800_000,
    desktopPixelBudget: 2_400_000,
    maxSamples: 4,
    pixelBudgetText: "60fps · 3.0× SSAA · 16×AF · 柔影 · 4.8M",
    antialias: true,
    alphaToCoverage: true,
    anisotropy: 16,
    powerPreference: "high-performance",
    rimLightIntensity: 0.9,
    contactShadow: true,
    particleCount: 104,
    previewPixelRatioCap: 3.0,
  },
} as const;
