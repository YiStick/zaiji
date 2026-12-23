/** @file 轻量浮层存在感退场钩子：open 为 true 当帧立即挂载以保证 ref/焦点就绪，关闭期间延迟卸载播放退场动画。 */
import { useEffect, useState } from "react";

/** 浮层存在感生命周期状态。 */
export type PresenceState = "entering" | "entered" | "exiting";

/** usePresence 钩子返回值。 */
export interface PresenceResult {
  /** 是否应保留在 DOM 中挂载。 */
  readonly mounted: boolean;
  /** 写入 data-state 的当前动效阶段。 */
  readonly state: PresenceState;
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

/**
 * 管理浮层或过渡容器的即刻挂载与延迟卸载状态，确保首帧 ref 可用且退场动画完整播放。
 * @param open 目标开关态。
 * @param exitDurationMs 退场动画持续毫秒数，默认 160ms。
 * @returns 包含 mounted 与 state 的存在感快照。
 */
export function usePresence(
  open: boolean,
  exitDurationMs = 160,
): PresenceResult {
  const [keepMounted, setKeepMounted] = useState(open);
  const [state, setState] = useState<PresenceState>(
    open ? "entered" : "exiting",
  );
  const mounted = open || keepMounted;

  useEffect(() => {
    if (open) {
      setKeepMounted(true);
      setState("entering");
      const frame = window.setTimeout(() => setState("entered"), 16);
      return () => window.clearTimeout(frame);
    }

    if (!keepMounted) return undefined;
    if (exitDurationMs <= 0 || prefersReducedMotion()) {
      setKeepMounted(false);
      setState("exiting");
      return undefined;
    }

    setState("exiting");
    const timer = window.setTimeout(() => {
      setKeepMounted(false);
    }, exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [open, keepMounted, exitDurationMs]);

  const resolvedState: PresenceState = open
    ? state === "exiting"
      ? "entering"
      : state
    : "exiting";

  return { mounted, state: resolvedState };
}
