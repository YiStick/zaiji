/** @file 弹框触发源点追踪器与面板相对 transform-origin 计算（参考 Ant Design Modal mousePosition）。 */
import { useLayoutEffect, useRef, type RefObject } from "react";

/** 触发源点追踪有效期（毫秒），超期后视为程序触发并回退居中。 */
const DIALOG_ORIGIN_TTL_MS = 250;

/** 优先捕获的交互式触发控件选择器。 */
const TRIGGER_SELECTOR = 'button,[role="button"],a,[tabindex]';

/** 弹框触发源点视口坐标（单位 px）。 */
export interface DialogOriginPoint {
  /** 视口横坐标（px）。 */
  readonly x: number;
  /** 视口纵坐标（px）。 */
  readonly y: number;
}

/** 参与源点相对坐标计算的面板边界矩形最小子集。 */
export interface DialogRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** 计算后的弹框面板 CSS transform-origin 坐标。 */
export interface DialogTransformOrigin {
  /** 写入 --z-dialog-origin-x 的坐标值。 */
  readonly x: string;
  /** 写入 --z-dialog-origin-y 的坐标值。 */
  readonly y: string;
}

/** 最近一次交互源点记录。 */
interface RecordedOrigin {
  readonly point: DialogOriginPoint;
  readonly time: number;
}

let lastRecordedOrigin: RecordedOrigin | null = null;
let lastKeyboardTriggerTime = 0;
let trackerInstalled = false;

/** 提取目标元素的视口中心点，元素不可见或零尺寸时返回 null。 */
function getElementCenter(el: Element | null): DialogOriginPoint | null {
  if (!el || typeof el.getBoundingClientRect !== "function") return null;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 && rect.height <= 0) return null;
  return {
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
  };
}

/** 捕获阶段监听 pointerdown / click，优先记录触发控件中心，其次记录指针坐标。 */
function handlePointerOrClick(event: MouseEvent): void {
  const target = event.target instanceof Element ? event.target : null;
  const trigger = target?.closest(TRIGGER_SELECTOR) ?? null;
  const triggerCenter = getElementCenter(trigger);
  if (triggerCenter) {
    lastRecordedOrigin = { point: triggerCenter, time: Date.now() };
    return;
  }
  const hasPoint =
    Number.isFinite(event.clientX) &&
    Number.isFinite(event.clientY) &&
    (event.type === "pointerdown" ||
      event.clientX !== 0 ||
      event.clientY !== 0);
  if (hasPoint) {
    lastRecordedOrigin = {
      point: { x: event.clientX, y: event.clientY },
      time: Date.now(),
    };
  }
}

/** 捕获阶段监听键盘激活键，供键盘触发展开弹框时回退 activeElement 中心点。 */
function handleKeyDown(event: KeyboardEvent): void {
  if (event.key === "Enter" || event.key === " ") {
    lastKeyboardTriggerTime = Date.now();
  }
}

/**
 * 幂等注册 document 捕获阶段触发源点追踪器（pointerdown / click / keydown）。
 */
export function ensureDialogOriginTracker(): void {
  if (trackerInstalled || typeof document === "undefined") return;
  trackerInstalled = true;
  document.addEventListener("pointerdown", handlePointerOrClick, true);
  document.addEventListener("click", handlePointerOrClick, true);
  document.addEventListener("keydown", handleKeyDown, true);
}

/** 重置最近捕获的弹框触发源点记录（供单测隔离使用）。 */
export function resetDialogOriginRecord(): void {
  lastRecordedOrigin = null;
  lastKeyboardTriggerTime = 0;
}

/**
 * 按优先级解析本次弹框展开源点：
 * 显式 originPoint > 250ms 内点击/指针记录 > 键盘激活时 activeElement 中心 > null（居中）。
 * @param explicit 调用方显式指定的源点（传 null 强制居中）。
 * @returns 视口源点坐标或 null。
 */
export function resolveDialogOriginPoint(
  explicit?: DialogOriginPoint | null,
): DialogOriginPoint | null {
  if (explicit !== undefined) return explicit;
  ensureDialogOriginTracker();
  const now = Date.now();
  if (
    lastRecordedOrigin &&
    now - lastRecordedOrigin.time <= DIALOG_ORIGIN_TTL_MS
  ) {
    return lastRecordedOrigin.point;
  }
  if (
    typeof document !== "undefined" &&
    now - lastKeyboardTriggerTime <= DIALOG_ORIGIN_TTL_MS
  ) {
    const active = document.activeElement;
    if (
      active instanceof Element &&
      active !== document.body &&
      active !== document.documentElement
    ) {
      return getElementCenter(active.closest(TRIGGER_SELECTOR) ?? active);
    }
  }
  return null;
}

/** 将数值保留最多两位小数并格式化为 px 字符串。 */
function formatOriginPx(value: number): string {
  return `${Math.round(value * 100) / 100}px`;
}

/**
 * 获取不受 CSS transform 缩放影响的 1× 真实面板视口矩形。
 * 真实浏览器优先使用 offsetWidth/offsetHeight 与 offsetParent 偏移；
 * JSDOM 等无布局引擎环境（offsetWidth === 0）自动回退 getBoundingClientRect()。
 * @param panel 弹框面板元素。
 * @returns 未缩放的 1× 面板视口矩形。
 */
export function getUnscaledPanelRect(panel: HTMLElement): DialogRectLike {
  const width = panel.offsetWidth;
  const height = panel.offsetHeight;
  if (width > 0 && height > 0) {
    let left = panel.offsetLeft;
    let top = panel.offsetTop;
    const parent = panel.offsetParent;
    if (parent instanceof HTMLElement) {
      const parentRect = parent.getBoundingClientRect();
      left += parentRect.left + parent.clientLeft;
      top += parentRect.top + parent.clientTop;
    }
    return { left, top, width, height };
  }
  const rect = panel.getBoundingClientRect();
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * 根据面板矩形与触发源点计算夹取后的相对 transform-origin（夹取区间 [-0.5*W, 1.5*W] / [-0.5*H, 1.5*H]）。
 * @param panelRect 弹框面板视口矩形。
 * @param origin 视口触发源点；为空时回退 50% 50% 居中。
 * @returns 相对面板的 CSS x/y 坐标。
 */
export function computeDialogOrigin(
  panelRect: DialogRectLike,
  origin: DialogOriginPoint | null | undefined,
): DialogTransformOrigin {
  if (!origin || panelRect.width <= 0 || panelRect.height <= 0) {
    return { x: "50%", y: "50%" };
  }
  const minX = -0.5 * panelRect.width;
  const maxX = 1.5 * panelRect.width;
  const minY = -0.5 * panelRect.height;
  const maxY = 1.5 * panelRect.height;
  const relX = Math.min(maxX, Math.max(minX, origin.x - panelRect.left));
  const relY = Math.min(maxY, Math.max(minY, origin.y - panelRect.top));
  return { x: formatOriginPx(relX), y: formatOriginPx(relY) };
}

/**
 * 在弹框 open 变为 true 的首帧锁定触发源点并写入面板 CSS 变量，exiting 阶段保持同一源点收回。
 * @param panelRef 弹框面板元素引用。
 * @param open 当前弹框开关态。
 * @param explicitOrigin 可选显式源点覆盖。
 */
export function useDialogOrigin(
  panelRef: RefObject<HTMLElement | null>,
  open: boolean,
  explicitOrigin?: DialogOriginPoint | null,
): void {
  const lockedOriginRef = useRef<DialogOriginPoint | null>(null);
  const wasOpenRef = useRef(false);

  useLayoutEffect(() => {
    ensureDialogOriginTracker();
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      lockedOriginRef.current = resolveDialogOriginPoint(explicitOrigin);
    } else if (explicitOrigin !== undefined) {
      lockedOriginRef.current = explicitOrigin;
    }
    const panel = panelRef.current;
    if (!panel) return;
    const origin = computeDialogOrigin(
      getUnscaledPanelRect(panel),
      lockedOriginRef.current,
    );
    panel.style.setProperty("--z-dialog-origin-x", origin.x);
    panel.style.setProperty("--z-dialog-origin-y", origin.y);
  }, [open, explicitOrigin, panelRef]);
}
