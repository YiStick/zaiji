/** @file 边界自适应浮层定位纯函数引擎（同时避开侧边栏安全区与视口四边）。 */

/** 支持的浮层首选弹出方位。 */
export type FloatingPlacement =
  "bottom" | "top" | "right" | "left" | "bottom-start" | "bottom-end";

/** 指向三角箭头挂载在浮层卡片哪一侧。 */
export type ArrowMountSide = "top" | "bottom" | "left" | "right";

/** 矩形几何边界描述。 */
export interface RectBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** 浮层边界避障定位输入参数。 */
export interface ComputeFloatingPositionInput {
  /** 触发锚点矩形。 */
  readonly anchor: RectBox;
  /** 浮层自身宽高。 */
  readonly floating: { readonly width: number; readonly height: number };
  /** 视口宽高。 */
  readonly viewport: { readonly width: number; readonly height: number };
  /** 首选方位，默认 'bottom'。 */
  readonly placement?: FloatingPlacement;
  /** 与锚点的像素间距，默认 10。 */
  readonly offset?: number;
  /** 距视口四边的安全内边距，默认 12。 */
  readonly edgePadding?: number;
  /** 左侧边栏安全避让宽度（避免浮层压盖导航栏），默认 0。 */
  readonly safeLeftInset?: number;
}

/** 计算得出的浮层屏幕坐标与箭头偏移结果。 */
export interface FloatingPositionResult {
  readonly top: number;
  readonly left: number;
  readonly arrowSide: ArrowMountSide;
  readonly arrowOffsetPx: number;
}

/** 将数值限制在 [min, max] 区间。 */
function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * 计算避开视口四边与左侧导航栏的浮层坐标及指向箭头位置。
 * @param input 锚点、浮层尺寸、视口及避障边距。
 * @returns 浮层 fixed 坐标与箭头边偏移。
 */
export function computeFloatingPosition(
  input: ComputeFloatingPositionInput,
): FloatingPositionResult {
  const placement = input.placement ?? "bottom";
  const gap = input.offset ?? 10;
  const pad = input.edgePadding ?? 12;
  const minX = Math.max(pad, (input.safeLeftInset ?? 0) + pad);
  const maxX = Math.max(
    minX,
    input.viewport.width - input.floating.width - pad,
  );
  const minY = pad;
  const maxY = Math.max(
    minY,
    input.viewport.height - input.floating.height - pad,
  );

  const anchorMidX = input.anchor.left + input.anchor.width / 2;
  const anchorMidY = input.anchor.top + input.anchor.height / 2;

  if (placement === "right" || placement === "left") {
    const canRight =
      input.anchor.left + input.anchor.width + gap + input.floating.width <=
      input.viewport.width - pad;
    const canLeft = input.anchor.left - gap - input.floating.width >= minX;
    const placeRight =
      placement === "right" ? canRight || !canLeft : !canLeft && canRight;
    const left = placeRight
      ? clamp(input.anchor.left + input.anchor.width + gap, minX, maxX)
      : clamp(input.anchor.left - gap - input.floating.width, minX, maxX);
    const top = clamp(anchorMidY - input.floating.height / 2, minY, maxY);
    const arrowOffsetPx = clamp(
      anchorMidY - top - 5,
      14,
      Math.max(14, input.floating.height - 24),
    );
    return {
      top: Math.round(top),
      left: Math.round(left),
      arrowSide: placeRight ? "left" : "right",
      arrowOffsetPx: Math.round(arrowOffsetPx),
    };
  }

  const wantTop = placement === "top";
  const canBelow =
    input.anchor.top + input.anchor.height + gap + input.floating.height <=
    input.viewport.height - pad;
  const canAbove = input.anchor.top - gap - input.floating.height >= minY;
  const placeBelow = wantTop ? !canAbove && canBelow : canBelow || !canAbove;

  const top = placeBelow
    ? clamp(input.anchor.top + input.anchor.height + gap, minY, maxY)
    : clamp(input.anchor.top - gap - input.floating.height, minY, maxY);

  const rawLeft =
    placement === "bottom-start"
      ? input.anchor.left
      : placement === "bottom-end"
        ? input.anchor.left + input.anchor.width - input.floating.width
        : anchorMidX - input.floating.width / 2;
  const left = clamp(rawLeft, minX, maxX);
  const arrowOffsetPx = clamp(
    anchorMidX - left - 5,
    16,
    Math.max(16, input.floating.width - 26),
  );

  return {
    top: Math.round(top),
    left: Math.round(left),
    arrowSide: placeBelow ? "top" : "bottom",
    arrowOffsetPx: Math.round(arrowOffsetPx),
  };
}
