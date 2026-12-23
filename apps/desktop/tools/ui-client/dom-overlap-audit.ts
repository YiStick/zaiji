/** @file 浏览器内同级块级元素/卡片几何碰撞重叠采集器（含可见溢出子项视觉包络扩展）。 */
import type { Page } from 'playwright-core';
import {
  evaluateSiblingOverlaps,
  type RawSiblingGroupSample,
  type RectBox,
} from './geometry-rules.ts';
import type { GeometryViolation } from './types.ts';

/**
 * 采集主内容区与打开弹框内所有可见容器的同级块级元素几何重叠样本并判定违规。
 * @param page Playwright 页面实例。
 * @param context 页面与风格上下文标识。
 * @returns 同级几何重叠违规明细。
 */
export async function auditSiblingOverlaps(
  page: Page,
  context: string,
): Promise<readonly GeometryViolation[]> {
  const groups: readonly RawSiblingGroupSample[] = await page.evaluate(() => {
    const describe = (el: Element): string => {
      const idPart = el.id ? `#${el.id}` : '';
      const cls = [...el.classList]
        .slice(0, 3)
        .map((c) => `.${c}`)
        .join('');
      return `${el.tagName.toLowerCase()}${idPart}${cls}`;
    };

    const isHidden = (el: HTMLElement): boolean => {
      let cur: HTMLElement | null = el;
      while (cur) {
        const st = getComputedStyle(cur);
        if (st.display === 'none' || st.visibility === 'hidden') return true;
        if (Number.parseFloat(st.opacity) <= 0.01) return true;
        if (cur.getAttribute('aria-hidden') === 'true') return true;
        if (cur.classList.contains('sr-only') || cur.classList.contains('z-sr-only')) return true;
        cur = cur.parentElement;
      }
      return false;
    };

    const hasNegativeMargin = (st: CSSStyleDeclaration): boolean =>
      (Number.parseFloat(st.marginTop) || 0) < -0.5 ||
      (Number.parseFloat(st.marginBottom) || 0) < -0.5 ||
      (Number.parseFloat(st.marginLeft) || 0) < -0.5 ||
      (Number.parseFloat(st.marginRight) || 0) < -0.5;

    const toBox = (r: DOMRect): RectBox => ({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    });

    const result: RawSiblingGroupSample[] = [];
    const containers = document.querySelectorAll<HTMLElement>(
      '#z-shell-main, #z-shell-main *, .z-dialog-panel, .z-dialog-panel *',
    );
    for (const container of containers) {
      if (container.children.length < 2 || container.closest('svg') || isHidden(container)) {
        continue;
      }
      const cst = getComputedStyle(container);
      if (cst.display === 'inline' || cst.display === 'contents') continue;
      const items: Array<{ selector: string; label: string; rect: RectBox; visualRect: RectBox }> =
        [];
      for (const child of Array.from(container.children)) {
        if (!(child instanceof HTMLElement)) continue;
        if (child.tagName === 'SVG' || child.tagName === 'STYLE' || child.tagName === 'SCRIPT') {
          continue;
        }
        const st = getComputedStyle(child);
        if (
          st.display === 'none' ||
          st.display === 'inline' ||
          st.display === 'contents' ||
          st.visibility === 'hidden' ||
          Number.parseFloat(st.opacity) <= 0.01 ||
          st.position === 'absolute' ||
          st.position === 'fixed' ||
          st.position === 'sticky' ||
          hasNegativeMargin(st)
        ) {
          continue;
        }
        const r = child.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        let vLeft = r.left;
        let vTop = r.top;
        let vRight = r.right;
        let vBottom = r.bottom;
        if (
          st.overflowY === 'visible' &&
          (child.scrollHeight > child.clientHeight + 2 || child.scrollWidth > child.clientWidth + 2)
        ) {
          for (const desc of child.querySelectorAll<HTMLElement>('*')) {
            const dst = getComputedStyle(desc);
            if (
              dst.display === 'none' ||
              dst.visibility === 'hidden' ||
              dst.position === 'absolute' ||
              dst.position === 'fixed'
            ) {
              continue;
            }
            const dr = desc.getBoundingClientRect();
            if (dr.width < 1 || dr.height < 1) continue;
            if (dr.top < vTop) vTop = dr.top;
            if (dr.bottom > vBottom) vBottom = dr.bottom;
            if (st.overflowX === 'visible') {
              if (dr.left < vLeft) vLeft = dr.left;
              if (dr.right > vRight) vRight = dr.right;
            }
          }
        }
        items.push({
          selector: describe(child),
          label: (child.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 18),
          rect: toBox(r),
          visualRect: {
            left: vLeft,
            top: vTop,
            right: vRight,
            bottom: vBottom,
            width: vRight - vLeft,
            height: vBottom - vTop,
          },
        });
      }
      if (items.length < 2) continue;
      let collided = false;
      for (let i = 0; i < items.length && !collided; i += 1) {
        for (let j = i + 1; j < items.length; j += 1) {
          const a = items[i].visualRect;
          const b = items[j].visualRect;
          if (
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
          ) {
            collided = true;
            break;
          }
        }
      }
      if (collided) result.push({ containerSelector: describe(container), items });
    }
    return result;
  });
  return evaluateSiblingOverlaps(context, groups);
}
