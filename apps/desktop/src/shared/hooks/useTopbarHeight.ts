/** @file 将顶栏实际高度同步到所在应用壳，防止窄窗口换行后遮挡停靠内容，同时避免窗口缩放期间强制回流。 */
import { useEffect } from 'react';
import type { RefObject } from 'react';

/**
 * 优先从 ResizeObserver 的 borderBoxSize 读取高度，缺失时回退到 getBoundingClientRect。
 * @param element 已挂载的顶栏元素。
 * @param entries 尺寸观察回调条目。
 * @returns 向上取整后的 CSS 像素高度。
 */
function measureTopbarHeight(
  element: HTMLElement,
  entries?: readonly ResizeObserverEntry[],
): number {
  const entry = entries?.[0];
  const borderBox = Array.isArray(entry?.borderBoxSize)
    ? entry.borderBoxSize[0]
    : entry?.borderBoxSize;
  const blockSize = borderBox?.blockSize;
  const raw =
    typeof blockSize === 'number' && Number.isFinite(blockSize) && blockSize > 0
      ? blockSize
      : element.getBoundingClientRect().height;
  return Math.ceil(raw);
}

/** 跟踪顶栏尺寸并在卸载时恢复变量，仅在高度真变化时写入样式以消除缩放期无效重排。@param reference 已挂载顶栏的引用。@returns 无。 */
export function useTopbarHeight(reference: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    /** element、shell 为本顶栏及其所属壳；previous 保留原本的行内变量以便恢复。 */
    const element = reference.current;
    const shell = element?.closest<HTMLElement>('.app-shell');
    if (!element || !shell) return;
    const previous = shell.style.getPropertyValue('--topbar-height');
    let lastHeight = 0;

    /** 同步真实高度；测试环境或未布局时的零高度不替代可用的共享默认值，相同高度不重复写回 DOM。@param entries 可选观察条目。@returns 无。 */
    function syncHeight(entries?: readonly ResizeObserverEntry[]): void {
      if (!element || !shell) return;
      /** height 使用 CSS 像素，不混入设备缩放后的物理像素。 */
      const height = measureTopbarHeight(element, entries);
      if (height > 0 && height !== lastHeight) {
        lastHeight = height;
        shell.style.setProperty('--topbar-height', `${height}px`);
      }
    }

    syncHeight();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver((entries) => syncHeight(entries));
      observer.observe(element);
      return () => {
        observer.disconnect();
        if (previous) shell.style.setProperty('--topbar-height', previous);
        else shell.style.removeProperty('--topbar-height');
      };
    }

    /** 仅在缺少 ResizeObserver 的环境中回退监听窗口 resize 事件。 */
    const onResize = (): void => syncHeight();
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (previous) shell.style.setProperty('--topbar-height', previous);
      else shell.style.removeProperty('--topbar-height');
    };
  }, [reference]);
}
