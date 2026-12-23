/** @file 监听主窗口真实尺寸变化并在根节点挂载瞬态缩放标记，零 React 重渲染暂停毛玻璃与过渡开销。 */
import { useEffect } from 'react';

/** 停止窗口边缘缩放后恢复毛玻璃与背景动效的防抖延迟（毫秒）。 */
export const WINDOW_RESIZE_SETTLE_MS = 150;

/**
 * 在窗口真实缩放期间为文档根节点设置 `data-resizing="true"`，静止后自动清除。
 * @param settleMs 缩放停止后的恢复防抖时长（毫秒），默认 150ms。
 * @returns 无返回值。
 */
export function useWindowResizingAttribute(settleMs = WINDOW_RESIZE_SETTLE_MS): void {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const root = document.documentElement;
    let lastWidth = window.innerWidth;
    let lastHeight = window.innerHeight;
    let timer: ReturnType<typeof setTimeout> | null = null;

    /** 仅当可视宽高确实变化时进入缩放态，避免无关焦点或设备事件误触。 */
    function handleResize(): void {
      const nextWidth = window.innerWidth;
      const nextHeight = window.innerHeight;
      if (nextWidth === lastWidth && nextHeight === lastHeight) return;
      lastWidth = nextWidth;
      lastHeight = nextHeight;
      if (root.dataset.resizing !== 'true') {
        root.dataset.resizing = 'true';
      }
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        delete root.dataset.resizing;
      }, settleMs);
    }

    window.addEventListener('resize', handleResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleResize);
      if (timer !== null) clearTimeout(timer);
      delete root.dataset.resizing;
    };
  }, [settleMs]);
}
