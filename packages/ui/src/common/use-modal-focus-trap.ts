/** @file 模态浮层 LIFO Tab 焦点闭环锁定与卸载安全归还焦点 Hook。 */
import { useEffect, useRef, type RefObject } from "react";

/** useModalFocusTrap 可选配置。 */
export interface UseModalFocusTrapOptions {
  /** 挂载激活时是否立即将焦点移入容器，默认 true（有内部 autoFocus 输入框时可设 false）。 */
  readonly initialFocus?: boolean;
}

interface FocusTrapEntry {
  readonly id: symbol;
  readonly order: number;
  readonly containerRef: RefObject<HTMLElement | null>;
}

const TABBABLE_SELECTOR = [
  "a[href]",
  "button:not(:disabled)",
  "input:not(:disabled):not([type='hidden'])",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const activeTraps: FocusTrapEntry[] = [];
let nextTrapOrder = 0;
let trapListenerAttached = false;

/** 枚举容器内所有可参与 Tab 循环的未禁用、非惰性后代节点。 */
function queryTabbableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR),
  ).filter((el) => !el.hidden && !el.closest("[inert],[aria-hidden='true']"));
}

function handleDocumentTabKey(event: KeyboardEvent): void {
  if (event.key !== "Tab") return;
  const top = activeTraps[activeTraps.length - 1];
  const container = top?.containerRef.current;
  if (!container) return;

  const focusables = queryTabbableElements(container);
  if (focusables.length === 0) {
    event.preventDefault();
    container.focus();
    return;
  }

  const first = focusables[0]!;
  const last = focusables[focusables.length - 1]!;
  const active = document.activeElement as HTMLElement | null;
  const outside = !active || !container.contains(active);

  if (event.shiftKey) {
    if (outside || active === first || active === container) {
      event.preventDefault();
      last.focus();
    }
  } else if (outside || active === last || active === container) {
    event.preventDefault();
    first.focus();
  }
}

function syncTrapListener(): void {
  if (typeof document === "undefined") return;
  if (activeTraps.length > 0 && !trapListenerAttached) {
    document.addEventListener("keydown", handleDocumentTabKey);
    trapListenerAttached = true;
  } else if (activeTraps.length === 0 && trapListenerAttached) {
    document.removeEventListener("keydown", handleDocumentTabKey);
    trapListenerAttached = false;
  }
}

/**
 * 在模态层打开期间将 Tab / Shift+Tab 闭环锁定于栈顶模态容器内，并在关闭时仅向仍连接于 DOM 的触发器归还焦点。
 * @param containerRef 模态面板 DOM 引用。
 * @param active 当前模态是否打开。
 * @param options 初始聚焦策略。
 */
export function useModalFocusTrap(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
  options?: UseModalFocusTrapOptions,
): void {
  const initialFocus = options?.initialFocus ?? true;
  const wasActiveRef = useRef(false);
  const orderRef = useRef(0);
  const triggerRef = useRef<HTMLElement | null>(null);
  if (active && !wasActiveRef.current) {
    orderRef.current = ++nextTrapOrder;
    if (typeof document !== "undefined") {
      triggerRef.current = document.activeElement as HTMLElement | null;
    }
  }
  wasActiveRef.current = active;

  useEffect(() => {
    if (!active || typeof document === "undefined") return undefined;
    const savedTrigger =
      triggerRef.current ?? (document.activeElement as HTMLElement | null);
    if (
      initialFocus &&
      containerRef.current &&
      !containerRef.current.contains(document.activeElement)
    ) {
      containerRef.current.focus();
    }
    const order = orderRef.current;
    const entry: FocusTrapEntry = {
      id: Symbol("modal-focus-trap"),
      order,
      containerRef,
    };
    const insertAt = activeTraps.findIndex((item) => item.order > order);
    if (insertAt >= 0) {
      activeTraps.splice(insertAt, 0, entry);
    } else {
      activeTraps.push(entry);
    }
    syncTrapListener();

    return () => {
      const idx = activeTraps.findIndex((item) => item.id === entry.id);
      if (idx >= 0) activeTraps.splice(idx, 1);
      syncTrapListener();
      if (savedTrigger && savedTrigger.isConnected) {
        savedTrigger.focus?.();
      }
    };
  }, [active, containerRef, initialFocus]);
}
