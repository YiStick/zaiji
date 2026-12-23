/** @file OperationNotice 自动消失定时器管理 Hook（按 item.id 与 message 稳定保活，防止轮询重渲染重置倒计时）。 */
import { useEffect, useRef, type ReactNode } from "react";

/** 定时器追踪所需的最小通知项字段。 */
export interface TimedNoticeEntry {
  readonly id: string;
  readonly message: ReactNode;
  readonly persistent?: boolean;
  readonly durationMs?: number;
}

interface ActiveNoticeTimer {
  readonly timer: ReturnType<typeof setTimeout>;
  readonly message: ReactNode;
}

/**
 * 按通知 id 维护独立自动关闭定时器：
 * - 同一 id 且 message 未变时，父组件轮询重渲染绝不重置倒计时；
 * - 同一 id 替换为新 message 或新 id 进入时启动新计时；
 * - 通知移除、切为 persistent 或组件卸载时精准清理。
 */
export function useOperationNoticeTimers(
  items: readonly TimedNoticeEntry[],
  onDismiss: (id: string) => void,
): void {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const timersRef = useRef<Map<string, ActiveNoticeTimer>>(new Map());

  useEffect(() => {
    const map = timersRef.current;
    const activeIds = new Set(
      items.filter((item) => !item.persistent).map((item) => item.id),
    );

    for (const [id, entry] of map.entries()) {
      if (!activeIds.has(id)) {
        clearTimeout(entry.timer);
        map.delete(id);
      }
    }

    for (const item of items) {
      if (item.persistent) continue;
      const existing = map.get(item.id);
      if (existing && existing.message === item.message) continue;
      if (existing) clearTimeout(existing.timer);
      const timer = setTimeout(() => {
        map.delete(item.id);
        onDismissRef.current(item.id);
      }, item.durationMs ?? 3600);
      map.set(item.id, { timer, message: item.message });
    }
  }, [items]);

  useEffect(() => {
    const map = timersRef.current;
    return () => {
      for (const entry of map.values()) clearTimeout(entry.timer);
      map.clear();
    };
  }, []);
}
