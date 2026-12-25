/** @file 视口横向溢出检测与主外壳几何尺寸采集/漂移计算工具。 */
import type { Page } from 'playwright-core';
import type { ShellRects } from './types.ts';

/** 检测根视口及独立主滚动容器 #z-shell-main 是否发生横向溢出（允许表格内部 ScrollTableBox 独立滚动）。 */
export async function measureHorizontalOverflow(page: Page): Promise<{
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly overflowPx: number;
}> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const docClient = doc.clientWidth;
    const docScroll = Math.max(doc.scrollWidth, document.body.scrollWidth);
    const docOverflow = Math.max(0, docScroll - docClient);
    const main = document.querySelector<HTMLElement>('#z-shell-main');
    if (main) {
      const mainOverflow = Math.max(0, main.scrollWidth - main.clientWidth);
      if (mainOverflow > docOverflow) {
        return {
          scrollWidth: main.scrollWidth,
          clientWidth: main.clientWidth,
          overflowPx: mainOverflow,
        };
      }
    }
    return { scrollWidth: docScroll, clientWidth: docClient, overflowPx: docOverflow };
  });
}

/** 采集主外壳关键容器的几何尺寸，供风格切换与交互零抖动比对。 */
export async function captureShellRects(page: Page): Promise<ShellRects> {
  return page.evaluate(() => {
    const pick = (sel: string): { width: number; height: number } | undefined => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return undefined;
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height };
    };
    return {
      shell: pick('.app-shell'),
      sidebar: pick('#z-shell-sidebar'),
      topbar: pick('.app-topbar, .z-app-topbar, header'),
      main: pick('#z-shell-main'),
    };
  });
}

/** 计算两次外壳几何快照间的最大宽高漂移量（px）。 */
export function diffShellRects(
  before: ShellRects,
  after: ShellRects,
): { readonly maxWidthDelta: number; readonly maxHeightDelta: number } {
  const pairs = [
    [before.shell, after.shell],
    [before.sidebar, after.sidebar],
    [before.topbar, after.topbar],
    [before.main, after.main],
  ] as const;
  let maxWidthDelta = 0;
  let maxHeightDelta = 0;
  for (const [a, b] of pairs) {
    if (!a || !b) continue;
    maxWidthDelta = Math.max(maxWidthDelta, Math.abs(b.width - a.width));
    maxHeightDelta = Math.max(maxHeightDelta, Math.abs(b.height - a.height));
  }
  return {
    maxWidthDelta: Number(maxWidthDelta.toFixed(3)),
    maxHeightDelta: Number(maxHeightDelta.toFixed(3)),
  };
}
