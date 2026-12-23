/** @file 浏览器内多行按钮压扁、双层边框输入框采集与综合 DOM 几何门禁入口。 */
import type { Page } from 'playwright-core';
import { auditSiblingOverlaps } from './dom-overlap-audit.ts';
import {
  evaluateDoubleBorderInputs,
  evaluateSquashedControls,
  type BorderBoxSnapshot,
  type RawControlGeometrySample,
  type RawInputBorderSample,
  type RectBox,
} from './geometry-rules.ts';
import type { GeometryViolation } from './types.ts';

/** 浏览器端控件压扁与双层输入边框原始采集结果。 */
interface ControlAndBorderPayload {
  readonly controls: readonly RawControlGeometrySample[];
  readonly inputBorders: readonly RawInputBorderSample[];
}

/**
 * 在当前页面执行全量按钮压扁、同级块重叠与双层输入框边框检测。
 * @param page Playwright 页面实例。
 * @param context 页面与风格上下文标识（例如 `soul-analysis @ glass`）。
 * @returns 汇总后的全部几何与边框违规明细。
 */
export async function auditDomGeometry(
  page: Page,
  context: string,
): Promise<readonly GeometryViolation[]> {
  const raw: ControlAndBorderPayload = await page.evaluate(() => {
    const describe = (el: Element): string => {
      const idPart = el.id ? `#${el.id}` : '';
      const cls = [...el.classList]
        .slice(0, 3)
        .map((c) => `.${c}`)
        .join('');
      return `${el.tagName.toLowerCase()}${idPart}${cls}`;
    };

    const toBox = (r: DOMRect): RectBox => ({
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    });

    const readBorders = (st: CSSStyleDeclaration): BorderBoxSnapshot => ({
      top: {
        width: Number.parseFloat(st.borderTopWidth) || 0,
        style: st.borderTopStyle,
        color: st.borderTopColor,
      },
      right: {
        width: Number.parseFloat(st.borderRightWidth) || 0,
        style: st.borderRightStyle,
        color: st.borderRightColor,
      },
      bottom: {
        width: Number.parseFloat(st.borderBottomWidth) || 0,
        style: st.borderBottomStyle,
        color: st.borderBottomColor,
      },
      left: {
        width: Number.parseFloat(st.borderLeftWidth) || 0,
        style: st.borderLeftStyle,
        color: st.borderLeftColor,
      },
    });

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

    const controls: RawControlGeometrySample[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.z-btn, button, a, [role="button"]')) {
      if (el.closest('svg') || isHidden(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      const st = getComputedStyle(el);
      const childOverflows: Array<{ selector: string; topDelta: number; bottomDelta: number }> = [];
      for (const child of el.querySelectorAll<HTMLElement>('*')) {
        if (child.closest('svg') && child.tagName.toLowerCase() !== 'svg') continue;
        const cst = getComputedStyle(child);
        if (
          cst.display === 'none' ||
          cst.visibility === 'hidden' ||
          cst.position === 'absolute' ||
          cst.position === 'fixed'
        ) {
          continue;
        }
        const cr = child.getBoundingClientRect();
        if (cr.width < 1 || cr.height < 1) continue;
        const topDelta = rect.top - cr.top;
        const bottomDelta = cr.bottom - rect.bottom;
        if (topDelta > 2 || bottomDelta > 2) {
          childOverflows.push({
            selector: describe(child),
            topDelta: Number(topDelta.toFixed(1)),
            bottomDelta: Number(bottomDelta.toFixed(1)),
          });
          if (childOverflows.length >= 2) break;
        }
      }
      const isScrollable = st.overflowY === 'auto' || st.overflowY === 'scroll';
      if ((!isScrollable && el.scrollHeight > el.clientHeight + 3) || childOverflows.length > 0) {
        controls.push({
          selector: describe(el),
          text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 28),
          clientHeight: el.clientHeight,
          scrollHeight: el.scrollHeight,
          overflowY: st.overflowY,
          childOverflows,
        });
      }
    }

    const inputBorders: RawInputBorderSample[] = [];
    const shellNodes = document.querySelectorAll<HTMLElement>('.z-input-shell, .z-number-input');
    for (const shell of shellNodes) {
      if (isHidden(shell)) continue;
      const shellRect = shell.getBoundingClientRect();
      if (shellRect.width < 4 || shellRect.height < 4) continue;
      const seenInner = new Set<HTMLElement>();
      const innerElements: Array<{ selector: string; border: BorderBoxSnapshot }> = [];
      const targets = shell.querySelectorAll<HTMLElement>(
        'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="hidden"]), textarea, .z-input-shell, .z-number-input',
      );
      for (const target of targets) {
        if (isHidden(target)) continue;
        let cur: HTMLElement | null = target;
        while (cur && cur !== shell) {
          if (!seenInner.has(cur)) {
            seenInner.add(cur);
            innerElements.push({
              selector: describe(cur),
              border: readBorders(getComputedStyle(cur)),
            });
          }
          cur = cur.parentElement;
        }
      }
      const parent = shell.parentElement;
      let outerWrapper: RawInputBorderSample['outerWrapper'];
      if (parent && parent !== document.body && !isHidden(parent)) {
        const pr = parent.getBoundingClientRect();
        const allInteractive = parent.querySelectorAll(
          'input:not([type="hidden"]), textarea, select, button, .z-input-shell, .z-number-input',
        );
        let extraInteractiveCount = 0;
        for (const node of allInteractive) {
          if (node !== shell && !shell.contains(node)) extraInteractiveCount += 1;
        }
        outerWrapper = {
          selector: describe(parent),
          rect: toBox(pr),
          border: readBorders(getComputedStyle(parent)),
          extraInteractiveCount,
        };
      }
      inputBorders.push({
        shellSelector: describe(shell),
        shellRect: toBox(shellRect),
        shellBorder: readBorders(getComputedStyle(shell)),
        innerElements,
        outerWrapper,
      });
    }
    return { controls, inputBorders };
  });

  const overlapViolations = await auditSiblingOverlaps(page, context);
  return [
    ...evaluateSquashedControls(context, raw.controls),
    ...overlapViolations,
    ...evaluateDoubleBorderInputs(context, raw.inputBorders),
  ];
}
