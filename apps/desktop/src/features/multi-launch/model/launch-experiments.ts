/** @file 内部性能实验采用独立快照和有界参数，正常启动启用已验证机制，资源预读默认关闭。 */

/** 实验配置不包含账号、路径或凭据，保存到计时中用于分组对照。 */
export interface LaunchExperiments {
  /** 原生连续创建，关闭时使用逐窗IPC单因素对照。 */ nativeCreation: boolean;
  /** 原生连续初始化与同屏提前定位。 */ nativePipeline: boolean;
  earlyPlacement: boolean;
  /** 集体观察移窗与建窗阶段只读负载采样，可单独关闭用于对照。 */ asynchronousMovement: boolean;
  loadSampling: boolean;
  /** 定位复用尺寸等待；观察兜底只允许已验证的100/500ms。 */ overlapPlacement: boolean;
  discoveryIntervalMs: number;
  /** 实验只允许600或750ms；标准继续750ms。 */ confirmationMs: number;
  /** 一次原生调用完成启动排列；关闭时独立回退旧收尾协议。 */ nativeLayout: boolean;
  /** 每组创建数及组间毫秒；默认每组 2 窗、组间 450ms 错峰以削平启动峰值。 */ groupSize: number;
  staggerMs: number;
  /** 小范围只读资源预热预算，零表示不预热。 */ prefetchMiB: number;
  /** 启动期进程优先级：默认低于正常以保障前台办公窗与桌崽流畅，不接受实时优先级。 */ priority:
    'below-normal' | 'normal' | 'above-normal';
}

/** 默认启用平稳流畅多开策略：每组 2 窗、组间 450ms 错峰、启动期临时低于正常优先级。 */
const defaults: LaunchExperiments = {
  nativePipeline: true,
  nativeCreation: true,
  earlyPlacement: true,
  asynchronousMovement: true,
  loadSampling: true,
  overlapPlacement: true,
  discoveryIntervalMs: 100,
  confirmationMs: 750,
  nativeLayout: true,
  groupSize: 2,
  staggerMs: 450,
  prefetchMiB: 0,
  priority: 'below-normal',
};

/** 解析本次内部实验快照，无效配置整体回退默认值，不影响正常启动。
 * @param value 未知的本机或构建实验配置。
 * @returns 经过完整边界验证的独立副本。
 */
export function parseLaunchExperiments(value: unknown): LaunchExperiments {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ...defaults };
  /** record只允许已知小型配置，配置缺项沿用正常默认值。 */
  const record = { ...defaults, ...value };
  if (
    typeof record.nativePipeline !== 'boolean' ||
    typeof record.nativeCreation !== 'boolean' ||
    typeof record.earlyPlacement !== 'boolean' ||
    typeof record.nativeLayout !== 'boolean' ||
    typeof record.asynchronousMovement !== 'boolean' ||
    typeof record.loadSampling !== 'boolean' ||
    typeof record.overlapPlacement !== 'boolean'
  )
    return { ...defaults };
  if (![100, 500].includes(record.discoveryIntervalMs)) return { ...defaults };
  if (![600, 750].includes(record.confirmationMs)) return { ...defaults };
  if (!Number.isInteger(record.groupSize) || record.groupSize < 1 || record.groupSize > 50)
    return { ...defaults };
  if (!Number.isInteger(record.staggerMs) || record.staggerMs < 0 || record.staggerMs > 1000)
    return { ...defaults };
  if (!Number.isInteger(record.prefetchMiB) || record.prefetchMiB < 0 || record.prefetchMiB > 64)
    return { ...defaults };
  if (
    record.priority !== 'below-normal' &&
    record.priority !== 'normal' &&
    record.priority !== 'above-normal'
  )
    return { ...defaults };
  return {
    nativePipeline: record.nativePipeline,
    nativeCreation: record.nativeCreation,
    earlyPlacement: record.earlyPlacement,
    asynchronousMovement: record.asynchronousMovement,
    loadSampling: record.loadSampling,
    overlapPlacement: record.overlapPlacement,
    discoveryIntervalMs: record.discoveryIntervalMs,
    confirmationMs: record.confirmationMs,
    nativeLayout: record.nativeLayout,
    groupSize: record.groupSize,
    staggerMs: record.staggerMs,
    prefetchMiB: record.prefetchMiB,
    priority: record.priority,
  };
}
