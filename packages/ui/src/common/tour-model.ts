/** @file 标准漫游式引导模型契约与目标几何测量函数。 */
import type { ReactNode } from "react";
import {
  computeFloatingPosition,
  type ArrowMountSide,
  type FloatingPlacement,
  type RectBox,
} from "./floating-position.ts";

/** 单步漫游式引导配置契约（零业务耦合，通过选择器或回调定位目标）。 */
export interface TourStep {
  readonly id: string;
  /** 目标 DOM 选择器或节点获取函数；省略或缺失时按策略降级。 */
  readonly target?: string | (() => HTMLElement | null);
  /** 顶部微标（如 STEP 01 · 角色胶囊）。 */
  readonly badge?: string;
  /** 步骤主标题。 */
  readonly title: ReactNode;
  /** 步骤说明正文。 */
  readonly description: ReactNode;
  /** 可选顶部封面插图槽位。 */
  readonly cover?: ReactNode;
  /** 首选气泡弹出方位，默认 'bottom'。 */
  readonly placement?: FloatingPlacement;
  /** 聚光灯圆角像素值，默认 12。 */
  readonly spotlightRadius?: number;
}

/** Tour 漫游式引导组件属性。 */
export interface TourProps {
  /** 是否开启漫游引导。 */
  readonly open: boolean;
  /** 分步配置数组。 */
  readonly steps: readonly TourStep[];
  /** 受控当前步索引（0 起始）。 */
  readonly currentStep?: number;
  /** 非受控初始步索引，默认 0。 */
  readonly defaultStep?: number;
  /** 步骤切换回调。 */
  readonly onStepChange?: (nextStep: number) => void;
  /** 用户主动跳过或关闭回调。 */
  readonly onClose: () => void;
  /** 完成最后一步回调。 */
  readonly onFinish?: () => void;
  /** 目标节点缺席时的降级策略：默认 'center-card' 居中展示或 'skip' 自动跳过。 */
  readonly missingTargetStrategy?: "center-card" | "skip";
  /** 点击暗色遮罩是否关闭，默认 true。 */
  readonly maskClosable?: boolean;
}

/** 镂空聚光灯与气泡卡实时几何状态。 */
export interface TourOverlayGeometry {
  /** 目标镂空框（为 null 时表示居中卡片模式，隐藏镂空框与箭头）。 */
  readonly spotlight: (RectBox & { readonly rx: number }) | null;
  readonly popoverTop: number;
  readonly popoverLeft: number;
  readonly arrowSide: ArrowMountSide;
  readonly arrowOffsetPx: number;
}

/** 解析当前步骤对应的真实可见 DOM 元素（非法 CSS 选择器安全返回 null）。 */
export function resolveStepElement(
  target: TourStep["target"],
): HTMLElement | null {
  if (!target || typeof document === "undefined") return null;
  let el: HTMLElement | null = null;
  try {
    el =
      typeof target === "function"
        ? target()
        : document.querySelector<HTMLElement>(target);
  } catch {
    return null;
  }
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return rect.width === 0 && rect.height === 0 && el.offsetParent === null
    ? null
    : el;
}

/** 计算给定目标元素或居中降级的镂空框与气泡坐标。 */
export function computeTourStepGeometry(
  step: TourStep,
  targetEl: HTMLElement | null,
  popoverSize: { readonly width: number; readonly height: number },
  viewport: { readonly width: number; readonly height: number },
  allowScroll: boolean,
): TourOverlayGeometry {
  if (!targetEl) {
    return {
      spotlight: null,
      popoverTop: Math.max(
        12,
        Math.round((viewport.height - popoverSize.height) / 2),
      ),
      popoverLeft: Math.max(
        12,
        Math.round((viewport.width - popoverSize.width) / 2),
      ),
      arrowSide: "top",
      arrowOffsetPx: 24,
    };
  }

  const rect = targetEl.getBoundingClientRect();
  if (allowScroll && (rect.top < 24 || rect.bottom > viewport.height - 24)) {
    targetEl.scrollIntoView?.({
      behavior: "smooth",
      block: "center",
      inline: "nearest",
    });
  }

  const pad = 6;
  const spot = {
    left: Math.max(4, rect.left - pad),
    top: Math.max(4, rect.top - pad),
    width: Math.min(viewport.width - 8, Math.max(24, rect.width + pad * 2)),
    height: Math.min(viewport.height - 8, Math.max(24, rect.height + pad * 2)),
    rx: step.spotlightRadius ?? 12,
  };
  const pos = computeFloatingPosition({
    anchor: spot,
    floating: popoverSize,
    viewport,
    placement: step.placement ?? "bottom",
    offset: 14,
  });

  return {
    spotlight: spot,
    popoverTop: pos.top,
    popoverLeft: pos.left,
    arrowSide: pos.arrowSide,
    arrowOffsetPx: pos.arrowOffsetPx,
  };
}
