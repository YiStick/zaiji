/** @file 桌宠运行期帧率上限与真实时间累计节流器：跳帧降载同时按累计真实 dt 保持动画原速。 */

/** 单次渲染允许推进的最大动画增量秒数，防止切屏或长卡顿后骨骼动作跳变。 */
export const MAX_PET_FRAME_DELTA_S = 0.1;

/** 与 StageFrameLoop 对齐的半毫秒抖动容差，避免底层 VSync 刚放行时被二次跳帧。 */
const FRAME_INTERVAL_EPSILON_MS = 0.5;

/** 桌宠帧率节流控制器契约。 */
export interface PetFrameThrottle {
  /** 更新底层功耗追踪器请求的基础帧率，并在存在目标上限时按更低值限流。 */
  readonly syncBaseFps: (fps: number) => void;
  /** 设置或解除运行期帧率上限（null 表示恢复原生/画质默认帧率）。 */
  readonly setTargetFps: (fps: number | null) => void;
  /** 读取当前生效的外部帧率上限，null 表示未限帧。 */
  readonly getTargetFps: () => number | null;
  /** 在暂停切换时清空未消费的累计时间，避免恢复后携带陈旧增量。 */
  readonly reset: () => void;
  /**
   * 判定本帧是否应当绘制并返回需要推进的真实累计时间（秒）；跳帧时返回 null。
   * @param deltaSeconds 距上一次帧回调的真实耗时（秒）。
   * @param nowMs 当前单调毫秒时间戳。
   * @param forceDraw 是否因首帧展示、命中采样或静态刷新而强制绘制。
   * @returns 需要推进动画的累计秒数（已做上限保护），或 null 表示跳过本帧渲染。
   */
  readonly consume: (deltaSeconds: number, nowMs: number, forceDraw?: boolean) => number | null;
}

/**
 * 规整外部传入的帧率上限：仅正有限数生效，其余均视为解除限帧。
 * @param fps 外部请求的目标帧率或 null。
 * @returns 有效正帧率或 null。
 */
export function normalizeTargetFps(fps: number | null): number | null {
  return typeof fps === 'number' && Number.isFinite(fps) && fps > 0 ? fps : null;
}

/**
 * 结合基础画质帧率与外部目标上限计算最终循环帧率。
 * @param baseFps 功耗/画质追踪器请求的基础帧率。
 * @param targetFps 外部运行期上限（如多开启动期的 20fps），null 表示不限。
 * @returns 传给底层帧循环的有效帧率。
 */
export function resolveThrottledFps(baseFps: number, targetFps: number | null): number {
  return targetFps === null ? baseFps : Math.min(baseFps, targetFps);
}

/**
 * 创建桌宠帧率节流器，确保降帧期间 GPU 跳过中间绘制帧，同时以累计真实 dt 保持骨骼 100% 原速。
 * @param initialBaseFps 初始画质基础帧率。
 * @param applyLoopFps 通知底层帧循环切换帧率上限的回调。
 * @returns 帧率节流控制器。
 */
export function createPetFrameThrottle(
  initialBaseFps: number,
  applyLoopFps: (fps: number) => void,
): PetFrameThrottle {
  /** baseFps 记录画质/空闲策略请求的帧率；targetFps 为多开启动期等外部覆盖上限。 */
  let baseFps = initialBaseFps;
  let targetFps: number | null = null;
  /** lastRenderedMs 记录上次实际提交绘制的时间戳；pendingDelta 累计被跳过帧的真实秒数。 */
  let lastRenderedMs: number | null = null;
  let pendingDelta = 0;

  /** 将当前有效帧率同步给底层帧循环。 */
  function syncLoop(): void {
    applyLoopFps(resolveThrottledFps(baseFps, targetFps));
  }

  return {
    syncBaseFps(fps: number): void {
      baseFps = fps;
      syncLoop();
    },
    setTargetFps(fps: number | null): void {
      const normalized = normalizeTargetFps(fps);
      if (normalized === targetFps) return;
      targetFps = normalized;
      if (targetFps === null) lastRenderedMs = null;
      syncLoop();
    },
    getTargetFps(): number | null {
      return targetFps;
    },
    reset(): void {
      lastRenderedMs = null;
      pendingDelta = 0;
    },
    consume(deltaSeconds: number, nowMs: number, forceDraw = false): number | null {
      const safeDelta = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
      if (targetFps === null) {
        const total = Math.min(pendingDelta + safeDelta, MAX_PET_FRAME_DELTA_S);
        pendingDelta = 0;
        lastRenderedMs = nowMs;
        return total;
      }
      const minIntervalMs = 1000 / targetFps - FRAME_INTERVAL_EPSILON_MS;
      const elapsedMs = lastRenderedMs === null ? Infinity : nowMs - lastRenderedMs;
      if (!forceDraw && elapsedMs >= 0 && elapsedMs < minIntervalMs) {
        pendingDelta = Math.min(pendingDelta + safeDelta, MAX_PET_FRAME_DELTA_S);
        return null;
      }
      const total = Math.min(pendingDelta + safeDelta, MAX_PET_FRAME_DELTA_S);
      pendingDelta = 0;
      lastRenderedMs = nowMs;
      return total;
    },
  };
}
