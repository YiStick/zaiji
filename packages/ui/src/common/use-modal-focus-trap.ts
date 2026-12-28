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
  "summary",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const activeTraps: FocusTrapEntry[] = [];
let nextTrapOrder = 0;
let trapListenerAttached = false;

/** 校验元素及其全部祖先均处于真实可见（含 CSS 类 display:none 与闭合 <details> 折叠排除）、未退场、非惰性且未禁用的可聚焦态。 */
function isVisiblyFocusable(el: HTMLElement): boolean {
  if (el.hidden || (el as HTMLButtonElement).disabled === true) return false;
  if (
    el.closest("[hidden],[inert],[aria-hidden='true'],[data-state='exiting']")
  ) {
    return false;
  }
  if (el.tagName === "SUMMARY" && !el.hasAttribute("tabindex")) {
    const parent = el.parentElement;
    const firstSummary =
      parent instanceof HTMLDetailsElement
        ? Array.from(parent.children).find((c) => c.tagName === "SUMMARY")
        : null;
    if (el !== firstSummary) return false;
  }
  const hasComputed =
    typeof window !== "undefined" &&
    typeof window.getComputedStyle === "function";
  if (hasComputed && window.getComputedStyle(el).visibility === "hidden") {
    return false;
  }
  let cur: HTMLElement | null = el;
  while (cur) {
    if (cur.style.display === "none") return false;
    if (hasComputed && window.getComputedStyle(cur).display === "none") {
      return false;
    }
    const parent: HTMLElement | null = cur.parentElement;
    if (parent instanceof HTMLDetailsElement && !parent.open) {
      const firstSummary = Array.from(parent.children).find(
        (child) => child.tagName === "SUMMARY",
      );
      if (cur !== firstSummary) return false;
    }
    cur = parent;
  }
  return true;
}

/** 枚举容器内所有可参与 Tab 循环的未禁用、非隐藏、非退场后代节点。 */
function queryTabbableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR),
  ).filter(isVisiblyFocusable);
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
 * 在模态层打开期间将 Tab / Shift+Tab 闭环锁定于栈顶模态容器内，
 * 关闭时仅向仍连接、可见且未处于 exiting 退场态的触发器归还焦点，否则回落至下层活跃模态。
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
      if (
        savedTrigger &&
        savedTrigger.isConnected &&
        isVisiblyFocusable(savedTrigger)
      ) {
        savedTrigger.focus?.();
        return;
      }
      const nextModal =
        activeTraps[activeTraps.length - 1]?.containerRef.current;
      if (
        nextModal &&
        nextModal.isConnected &&
        isVisiblyFocusable(nextModal) &&
        !nextModal.contains(document.activeElement)
      ) {
        nextModal.focus?.();
      }
    };
  }, [active, containerRef, initialFocus]);
}
