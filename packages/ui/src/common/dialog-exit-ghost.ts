/** @file 弹框条件卸载退场残影工具：当父级以 {show && <Dialog open />} 直接卸载时，在 body 上平滑播放退场收回动效。 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** 退场残影兜底销毁额外缓冲时间（ms），防止 animationend 未触发时残留节点。 */
const EXIT_GHOST_FALLBACK_BUFFER_MS = 80;

/** 克隆树中需要剥离的无障碍、表单命名与自动聚焦属性，防止污染无障碍树或产生重复 id/name。 */
const STRIP_ATTRS = [
  "id",
  "name",
  "autofocus",
  "role",
  "aria-modal",
  "aria-labelledby",
  "aria-describedby",
] as const;

/** 克隆树中需剥离媒体源的标签集合，防止残影挂载到 body 时重复发起音视频网络请求或播放。 */
const MEDIA_SRC_TAGS = new Set(["VIDEO", "AUDIO", "SOURCE"]);

/** 单个滚动容器的偏移快照。 */
interface ScrollSnapshot {
  readonly index: number;
  readonly top: number;
  readonly left: number;
}

/** 检测当前环境是否启用了减弱动效无障碍偏好。 */
function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** 采集源子树内所有存在滚动偏移的后代节点索引及滚动值。 */
function captureScrollSnapshots(root: HTMLElement): readonly ScrollSnapshot[] {
  const nodes = [root, ...root.querySelectorAll("*")];
  const snapshots: ScrollSnapshot[] = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    if (el && (el.scrollTop !== 0 || el.scrollLeft !== 0)) {
      snapshots.push({ index: i, top: el.scrollTop, left: el.scrollLeft });
    }
  }
  return snapshots;
}

/** 将源滚动偏移回放至已挂载克隆树的对应节点，防止退场瞬间滚动条跳回顶部。 */
function restoreScrollSnapshots(
  clone: HTMLElement,
  snapshots: readonly ScrollSnapshot[],
): void {
  if (snapshots.length === 0) return;
  const nodes = [clone, ...clone.querySelectorAll("*")];
  for (const snap of snapshots) {
    const el = nodes[snap.index];
    if (el) {
      el.scrollTop = snap.top;
      el.scrollLeft = snap.left;
    }
  }
}

/** 清洗克隆树的语义属性、媒体源与交互能力，保证残影完全惰性且不阻挡底层页面操作。 */
function sanitizeGhostTree(clone: HTMLElement): void {
  const allNodes = [clone, ...clone.querySelectorAll("*")];
  for (const node of allNodes) {
    for (const attr of STRIP_ATTRS) {
      node.removeAttribute(attr);
    }
    if (MEDIA_SRC_TAGS.has(node.tagName)) {
      node.removeAttribute("src");
      node.removeAttribute("autoplay");
    }
    if (node !== clone) {
      node.removeAttribute("tabindex");
    }
  }
  clone.inert = true;
  clone.setAttribute("inert", "");
  clone.setAttribute("aria-hidden", "true");
  clone.setAttribute("data-dialog-exit-ghost", "true");
  clone.tabIndex = -1;
  clone.style.pointerEvents = "none";
}

/**
 * 克隆即将被条件卸载的弹框外层容器并在 document.body 播放完整退场动画后自动清理。
 * @param wrapper 弹框 Portal 根包装节点（包含 .z-backdrop 与 .z-dialog-panel）。
 * @param exitDurationMs 退场动画时长（ms），默认 200ms。
 * @returns 提前销毁残影的清理函数；若处于减弱动效或面板无真实尺寸则返回 null。
 */
export function spawnDialogExitGhost(
  wrapper: HTMLElement,
  exitDurationMs = 200,
): (() => void) | null {
  if (typeof document === "undefined" || prefersReducedMotion()) return null;
  const srcPanel = wrapper.querySelector<HTMLElement>(".z-dialog-panel");
  if (!srcPanel || srcPanel.offsetWidth <= 0 || srcPanel.offsetHeight <= 0) {
    return null;
  }

  const scrollSnapshots = captureScrollSnapshots(wrapper);
  const clone = wrapper.cloneNode(true) as HTMLElement;
  sanitizeGhostTree(clone);

  const clonePanel = clone.querySelector<HTMLElement>(".z-dialog-panel");
  if (clonePanel) {
    const ox = srcPanel.style.getPropertyValue("--z-dialog-origin-x");
    const oy = srcPanel.style.getPropertyValue("--z-dialog-origin-y");
    if (ox) clonePanel.style.setProperty("--z-dialog-origin-x", ox);
    if (oy) clonePanel.style.setProperty("--z-dialog-origin-y", oy);
    clonePanel.setAttribute("data-state", "exiting");
    clonePanel.style.pointerEvents = "none";
  }
  for (const backdrop of clone.querySelectorAll<HTMLElement>(".z-backdrop")) {
    backdrop.setAttribute("data-state", "exiting");
    backdrop.style.pointerEvents = "none";
  }

  document.body.appendChild(clone);
  restoreScrollSnapshots(clone, scrollSnapshots);

  let disposed = false;
  let fallbackTimer = 0;
  const cleanup = (): void => {
    if (disposed) return;
    disposed = true;
    window.clearTimeout(fallbackTimer);
    clonePanel?.removeEventListener("animationend", handleAnimationEnd);
    clone.remove();
  };
  const handleAnimationEnd = (event: AnimationEvent): void => {
    if (event.target === clonePanel) cleanup();
  };

  clonePanel?.addEventListener("animationend", handleAnimationEnd);
  fallbackTimer = window.setTimeout(
    cleanup,
    Math.max(0, exitDurationMs) + EXIT_GHOST_FALLBACK_BUFFER_MS,
  );
  return cleanup;
}

/**
 * 监听弹框在 open === true 状态下被父级直接条件卸载的场景，自动生成惰性退场残影。
 * 经 requestAnimationFrame 标记已真实绘制，确保 React StrictMode 开发态双重挂载绝不误触发。
 * @param wrapperRef 弹框 Portal 根包装节点引用。
 * @param open 当前弹框开关态。
 * @param exitDurationMs 退场动画时长（ms），默认 200ms。
 */
export function useDialogExitGhost(
  wrapperRef: RefObject<HTMLElement | null>,
  open: boolean,
  exitDurationMs = 200,
): void {
  const openRef = useRef(open);
  openRef.current = open;
  const exitMsRef = useRef(exitDurationMs);
  exitMsRef.current = exitDurationMs;
  const wasPaintedRef = useRef(false);

  useEffect(() => {
    wasPaintedRef.current = false;
    if (!open || typeof window === "undefined") return undefined;
    const rafId = window.requestAnimationFrame(() => {
      wasPaintedRef.current = true;
    });
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [open]);

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    return () => {
      if (openRef.current && wasPaintedRef.current && wrapper) {
        spawnDialogExitGhost(wrapper, exitMsRef.current);
      }
    };
  }, [open, wrapperRef]);
}
