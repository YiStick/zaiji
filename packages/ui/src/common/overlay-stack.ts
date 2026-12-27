/** @file 全局 LIFO 模态与浮层 Escape 栈调度器，确保单次 Esc 仅作用于最顶层且不可穿透锁闭弹框。 */
import { useEffect, useRef } from "react";

/** 单个活跃浮层的 Escape 拦截契约。 */
export interface OverlayEscapeLayer {
  /** 可选激活次序戳（用于同次 React 提交内保持父先子后的组件树层级顺序）。 */
  readonly order?: number;
  /** 当前顶层浮层是否允许被 Escape 关闭；为 false 时吞掉本次按键且严禁穿透关闭底层父浮层。 */
  readonly isClosable?: () => boolean;
  /** 顶层允许关闭时触发的回调。 */
  readonly onEscape: () => void;
}

interface OverlayStackEntry {
  readonly id: symbol;
  readonly order: number;
  readonly isClosable: () => boolean;
  readonly onEscape: () => void;
}

const activeLayers: OverlayStackEntry[] = [];
let nextOverlayOrder = 0;
let listenerAttached = false;

function handleDocumentEscape(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  const top = activeLayers[activeLayers.length - 1];
  if (!top) return;
  event.preventDefault();
  event.stopPropagation();
  event.stopImmediatePropagation();
  if (top.isClosable()) {
    top.onEscape();
  }
}

function syncDocumentListener(): void {
  if (typeof document === "undefined") return;
  if (activeLayers.length > 0 && !listenerAttached) {
    document.addEventListener("keydown", handleDocumentEscape);
    if (typeof window !== "undefined") {
      window.addEventListener("keydown", handleDocumentEscape);
    }
    listenerAttached = true;
  } else if (activeLayers.length === 0 && listenerAttached) {
    document.removeEventListener("keydown", handleDocumentEscape);
    if (typeof window !== "undefined") {
      window.removeEventListener("keydown", handleDocumentEscape);
    }
    listenerAttached = false;
  }
}

/**
 * 向全局 LIFO 浮层栈按激活序压入一个活跃层，返回幂等的出栈注销函数。
 * @param layer 浮层关闭判定与回调。
 * @returns 出栈清理函数。
 */
export function registerOverlayLayer(layer: OverlayEscapeLayer): () => void {
  const order = layer.order ?? ++nextOverlayOrder;
  const entry: OverlayStackEntry = {
    id: Symbol("overlay-layer"),
    order,
    isClosable: layer.isClosable ?? (() => true),
    onEscape: layer.onEscape,
  };
  const insertAt = activeLayers.findIndex((item) => item.order > order);
  if (insertAt >= 0) {
    activeLayers.splice(insertAt, 0, entry);
  } else {
    activeLayers.push(entry);
  }
  syncDocumentListener();
  let removed = false;
  return () => {
    if (removed) return;
    removed = true;
    const idx = activeLayers.findIndex((item) => item.id === entry.id);
    if (idx >= 0) activeLayers.splice(idx, 1);
    syncDocumentListener();
  };
}

/**
 * React 组件级 LIFO Escape 浮层栈绑定 Hook（渲染阶段取序以兼容同批次父子嵌套挂载）。
 * @param active 当前浮层是否处于打开活跃态。
 * @param onEscape 顶层允许关闭时的回调。
 * @param closable 是否响应关闭（为 false 时仍在栈顶拦截吞掉 Esc 防穿透），默认 true。
 */
export function useOverlayEscapeLayer(
  active: boolean,
  onEscape: () => void,
  closable = true,
): void {
  const wasActiveRef = useRef(false);
  const orderRef = useRef(0);
  if (active && !wasActiveRef.current) {
    orderRef.current = ++nextOverlayOrder;
  }
  wasActiveRef.current = active;

  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;
  const closableRef = useRef(closable);
  closableRef.current = closable;

  useEffect(() => {
    if (!active || typeof document === "undefined") return undefined;
    return registerOverlayLayer({
      order: orderRef.current,
      isClosable: () => closableRef.current,
      onEscape: () => onEscapeRef.current(),
    });
  }, [active]);
}
