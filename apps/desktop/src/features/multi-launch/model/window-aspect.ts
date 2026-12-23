/** @file 多开窗口游戏内容区 16:9 比例判定与规整计算。 */

/** 窗口客户区尺寸上下限，与表单及后端约束保持一致。 */
export const clientSizeLimits = {
  /** 自由比例最小宽度、16:9 最小宽度与最大宽度（像素）。 */
  minFreeWidth: 320,
  minRatioWidth: 356,
  maxWidth: 7680,
  /** 客户区最小高度与最大高度（像素）。 */
  minHeight: 200,
  maxHeight: 4320,
  /** 与后端 multi_window_aspect_ratio 保持一致的 16:9 取整容差。 */
  aspectTolerance: 16,
} as const;

/** 判定给定游戏内容区宽高是否满足 16:9 比例容差。
 * @param width 游戏内容区宽度（像素）。
 * @param height 游戏内容区高度（像素）。
 * @returns 满足 16:9 容差时返回真。
 */
export function isClient16x9(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    return false;
  return Math.abs(9 * width - 16 * height) <= clientSizeLimits.aspectTolerance;
}

/** 按宽度推算对应的 16:9 游戏内容区高度，并限制在合法范围内。
 * @param width 目标游戏内容区宽度（像素）。
 * @returns 规整后的合法宽高。
 */
export function normalizeClientSize16x9(width: number): {
  readonly width: number;
  readonly height: number;
} {
  /** clampedWidth 限制在 16:9 允许的合法宽度区间内。 */
  const clampedWidth = Math.max(
    clientSizeLimits.minRatioWidth,
    Math.min(clientSizeLimits.maxWidth, Math.round(width)),
  );
  /** clampedHeight 按 16:9 取整并限制在合法高度区间内。 */
  const clampedHeight = Math.max(
    clientSizeLimits.minHeight,
    Math.min(clientSizeLimits.maxHeight, Math.round((clampedWidth * 9) / 16)),
  );
  return { width: clampedWidth, height: clampedHeight };
}

/** 按高度推算对应的 16:9 游戏内容区宽度，并限制在合法范围内。
 * @param height 目标游戏内容区高度（像素）。
 * @returns 规整后的合法宽高。
 */
export function widthFromHeight16x9(height: number): {
  readonly width: number;
  readonly height: number;
} {
  /** clampedHeight 限制在合法高度区间内。 */
  const clampedHeight = Math.max(
    clientSizeLimits.minHeight,
    Math.min(clientSizeLimits.maxHeight, Math.round(height)),
  );
  /** clampedWidth 按 16:9 反推并限制在合法宽度区间内。 */
  const clampedWidth = Math.max(
    clientSizeLimits.minFreeWidth,
    Math.min(clientSizeLimits.maxWidth, Math.round((clampedHeight * 16) / 9)),
  );
  return { width: clampedWidth, height: clampedHeight };
}
