/** @file 浏览器内滚动态顶栏遮挡与筛选条粘性边界探针：防止正文或浮层在滚动时压盖面包屑顶栏。 */
import type { Page } from 'playwright-core';
import type { GeometryViolation } from './types.ts';

/**
 * 驱动 #z-shell-main 滚动至多个关键位置，验证顶栏命中栈顶归属与筛选条定位边界。
 * @param page Playwright 页面实例。
 * @param context 页面与风格上下文标识。
 * @returns 检出的顶栏遮挡或筛选条定位违规明细。
 */
export async function auditScrolledTopbarOcclusion(
  page: Page,
  context: string,
): Promise<readonly GeometryViolation[]> {
  return page.evaluate(async (ctx) => {
    const topbar = document.querySelector<HTMLElement>('#z-shell-topbar');
    const main = document.querySelector<HTMLElement>('#z-shell-main');
    if (!topbar || !main) return [];

    const describe = (el: Element): string => {
      const idPart = el.id ? `#${el.id}` : '';
      const cls = [...el.classList]
        .slice(0, 3)
        .map((c) => `.${c}`)
        .join('');
      return `${el.tagName.toLowerCase()}${idPart}${cls}`;
    };

    const waitFrames = (): Promise<void> =>
      new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    const violations: GeometryViolation[] = [];
    const seen = new Set<string>();
    const pushUnique = (
      selector: string,
      detail: string,
      kind: GeometryViolation['kind'] = 'topbar-occlusion',
    ): void => {
      const key = `${kind}|${selector}|${detail}`;
      if (seen.has(key)) return;
      seen.add(key);
      violations.push({ kind, context: ctx, selector, detail });
    };

    // 校验满宽 Popover/Tooltip 锚点未被 inline-flex 塌缩且短键值标签未异常拆行
    for (const host of main.querySelectorAll<HTMLElement>(
      '.preset-equipment > span, [data-full-width="true"]',
    )) {
      const parent = host.parentElement;
      if (!parent) continue;
      const pr = parent.getBoundingClientRect();
      const hr = host.getBoundingClientRect();
      if (pr.width >= 60 && hr.width >= 4 && pr.width - hr.width > 12) {
        pushUnique(
          describe(host),
          `满宽浮层触发器发生塌缩（wrapperWidth=${Math.round(hr.width)}px < parentWidth=${Math.round(pr.width)}px）`,
          'trigger-collapsed',
        );
      }
    }
    for (const dt of main.querySelectorAll<HTMLElement>('dl dt')) {
      const r = dt.getBoundingClientRect();
      const text = (dt.textContent ?? '').trim();
      const lh = Number.parseFloat(getComputedStyle(dt).lineHeight) || 20;
      if (r.width >= 4 && text.length > 0 && text.length <= 12 && r.height > lh * 1.75) {
        pushUnique(
          describe(dt),
          `键值短标签异常折行（"${text}" height=${Math.round(r.height)}px）`,
          'trigger-collapsed',
        );
      }
    }

    const maxScroll = Math.max(0, main.scrollHeight - main.clientHeight);
    if (maxScroll < 8) return violations;

    const mainRect = main.getBoundingClientRect();
    const stops = new Set<number>([
      Math.min(180, maxScroll),
      Math.min(420, maxScroll),
      Math.round(maxScroll * 0.5),
    ]);
    for (const bar of main.querySelectorAll<HTMLElement>('.z-filter-toolbar')) {
      const r = bar.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
      const offsetInMain = Math.round(r.top - mainRect.top + main.scrollTop);
      const nearTop = Math.max(1, Math.min(maxScroll, offsetInMain - 12));
      stops.add(nearTop);
    }

    const prevScrollTop = main.scrollTop;
    const xRatios = [0.15, 0.35, 0.5, 0.7, 0.85];
    const yRatios = [0.25, 0.5, 0.75];

    try {
      for (const targetTop of stops) {
        main.scrollTop = targetTop;
        await waitFrames();

        const tbRect = topbar.getBoundingClientRect();
        if (tbRect.width < 4 || tbRect.height < 4) continue;

        for (const xr of xRatios) {
          for (const yr of yRatios) {
            const x = tbRect.left + tbRect.width * xr;
            const y = tbRect.top + tbRect.height * yr;
            const hits = document.elementsFromPoint(x, y);
            const topHit = hits[0];
            if (topHit && main.contains(topHit)) {
              pushUnique(
                describe(topHit),
                `scrollTop=${targetTop}px 时正文节点浮于顶栏之上（采样点 ${Math.round(x)},${Math.round(y)}）`,
              );
            }
          }
        }

        for (const bar of main.querySelectorAll<HTMLElement>('.z-filter-toolbar')) {
          const st = getComputedStyle(bar);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          const isSticky = bar.getAttribute('data-sticky') === 'true';
          if (!isSticky && st.position === 'sticky') {
            pushUnique(
              describe(bar),
              `未启用 sticky 的 FilterToolbar 仍表现为 position: sticky（scrollTop=${targetTop}px）`,
            );
          }
          if (isSticky) {
            const br = bar.getBoundingClientRect();
            if (br.height > 2 && br.top < tbRect.bottom - 1) {
              pushUnique(
                describe(bar),
                `吸顶 FilterToolbar 越界压盖顶栏（barTop=${Math.round(br.top)} < topbarBottom=${Math.round(tbRect.bottom)}）`,
              );
            }
          }
        }
      }
    } finally {
      main.scrollTop = prevScrollTop;
      await waitFrames();
    }

    return violations;
  }, context);
}
