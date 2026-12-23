/** @file 浏览器内 DOM 文本对比度采集与 Node 侧 Porter-Duff / WCAG 2.1 核验器。 */
import type { Page } from 'playwright-core';
import {
  compositeOver,
  contrastRatio,
  evaluateContrastThreshold,
  parseCssColor,
  type RgbaColor,
} from './contrast.ts';
import { resolveEffectiveBgCandidates, type RawBackgroundLayer } from './gradient-bg.ts';
import type { ContrastViolation, RawTextContrastSample } from './types.ts';

/** 将 RgbaColor 格式化为便于定位排障的 rgba 文本。 */
function formatRgba(c: RgbaColor): string {
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Number(c.a.toFixed(3))})`;
}

/** 依据页面根节点 data-style 解析不透明兜底画布底色。 */
function fallbackCanvasColor(canvasRaw: string, isDark: boolean): RgbaColor {
  const parsed = parseCssColor(canvasRaw);
  const fallback: RgbaColor = isDark
    ? { r: 14, g: 19, b: 32, a: 1 }
    : { r: 255, g: 255, b: 255, a: 1 };
  if (parsed && parsed.a >= 0.99) return parsed;
  if (parsed && parsed.a > 0) return compositeOver(parsed, fallback);
  return fallback;
}

/**
 * 采集指定根容器（默认 document.body）内所有可见非禁用文本节点的原始色彩与祖先背景层。
 * @param page Playwright 页面实例。
 * @param rootSelector 可选限定根选择器（例如浮层容器）。
 * @returns 原始文本样本列表与当前暗色模式标记。
 */
export async function collectRawContrastSamples(
  page: Page,
  rootSelector?: string,
): Promise<{ readonly samples: readonly RawTextContrastSample[]; readonly isDark: boolean }> {
  return page.evaluate((selectorArg) => {
    const root = selectorArg ? document.querySelector(selectorArg) : document.body;
    const isDark = document.documentElement.getAttribute('data-style') === 'obsidian';
    if (!root) return { samples: [], isDark };

    const overlayMatcher =
      '.z-floating-panel, .z-choice-menu, .z-choice-menu-panel, .z-dialog-panel';
    const docStyle = getComputedStyle(document.documentElement);
    const bodyStyle = getComputedStyle(document.body);
    const canvasBg =
      bodyStyle.backgroundColor && bodyStyle.backgroundColor !== 'rgba(0, 0, 0, 0)'
        ? bodyStyle.backgroundColor
        : docStyle.backgroundColor;

    const describeEl = (el: Element): string => {
      const idPart = el.id ? `#${el.id}` : '';
      const clsList = [...el.classList]
        .slice(0, 3)
        .map((c) => `.${c}`)
        .join('');
      return `${el.tagName.toLowerCase()}${idPart}${clsList}`;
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

    const disabledSel =
      '[disabled], [aria-disabled="true"], .is-disabled, [data-disabled="true"], input:disabled, button:disabled';
    const samples: RawTextContrastSample[] = [];
    const seen = new Set<HTMLElement>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
      const el = node.parentElement;
      if (text.length > 0 && el && !seen.has(el) && !el.closest('svg, script, style, noscript')) {
        seen.add(el);
        const rect = el.getBoundingClientRect();
        if (rect.width >= 1 && rect.height >= 1 && !isHidden(el) && !el.closest(disabledSel)) {
          const st = getComputedStyle(el);
          const layersTopToBottom: RawBackgroundLayer[] = [];
          let opacityAcc = 1;
          let cur: HTMLElement | null = el;
          while (cur && cur !== document.documentElement) {
            const curSt = getComputedStyle(cur);
            const curOp = Number.parseFloat(curSt.opacity);
            if (Number.isFinite(curOp) && curOp < 1) opacityAcc *= curOp;
            const bg = curSt.backgroundColor;
            const img = curSt.backgroundImage;
            const isTextClip =
              curSt.backgroundClip === 'text' || curSt.webkitBackgroundClip === 'text';
            const hasColor = Boolean(bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)');
            const hasGrad = Boolean(
              !isTextClip && img && img !== 'none' && img.toLowerCase().includes('gradient('),
            );
            if (hasColor || hasGrad) {
              layersTopToBottom.push({
                ...(hasColor ? { color: bg } : {}),
                ...(hasGrad ? { image: img } : {}),
              });
            }
            cur = cur.parentElement;
          }
          samples.push({
            selector: describeEl(el),
            text: text.slice(0, 36),
            color: st.color,
            fontSizePx: Number.parseFloat(st.fontSize) || 14,
            fontWeight: st.fontWeight || '400',
            opacity: opacityAcc,
            bgLayersBottomToTop: layersTopToBottom.reverse(),
            canvasBg: canvasBg || 'rgb(255, 255, 255)',
            inOverlay: Boolean(el.closest(overlayMatcher)),
          });
        }
      }
      node = walker.nextNode();
    }
    return { samples, isDark };
  }, rootSelector);
}

/**
 * 在 Node 侧复用 contrast.ts 对原始采样执行 Porter-Duff Alpha 合成与 WCAG 2.1 阈值评估。
 * @param context 上下文标识（例如 `workbench @ glass`）。
 * @param samples 浏览器采集到的原始文本样本。
 * @param isDark 是否暗色风格。
 * @returns 采样数、最低实测对比度与全部违规明细。
 */
export function evaluateRawContrastSamples(
  context: string,
  samples: readonly RawTextContrastSample[],
  isDark: boolean,
): {
  readonly sampledCount: number;
  readonly minRatio: number | null;
  readonly violations: readonly ContrastViolation[];
} {
  let minRatio: number | null = null;
  const violations: ContrastViolation[] = [];

  for (const sample of samples) {
    const fgParsed = parseCssColor(sample.color);
    if (!fgParsed) continue;
    const effectiveFg: RgbaColor = {
      ...fgParsed,
      a: fgParsed.a * Math.max(0, Math.min(1, sample.opacity)),
    };
    const canvas = fallbackCanvasColor(sample.canvasBg, isDark);
    const bgCandidates = resolveEffectiveBgCandidates(sample.bgLayersBottomToTop, canvas);
    let worstBg = bgCandidates[0];
    let ratio = contrastRatio(effectiveFg, worstBg);
    for (let i = 1; i < bgCandidates.length; i += 1) {
      const candidateRatio = contrastRatio(effectiveFg, bgCandidates[i]);
      if (candidateRatio < ratio) {
        ratio = candidateRatio;
        worstBg = bgCandidates[i];
      }
    }
    const verdict = evaluateContrastThreshold(ratio, sample.fontSizePx, sample.fontWeight);
    if (minRatio === null || ratio < minRatio) minRatio = ratio;
    if (!verdict.passed) {
      violations.push({
        context,
        selector: sample.selector,
        text: sample.text,
        ratio: Number(ratio.toFixed(2)),
        threshold: verdict.threshold,
        fg: formatRgba(effectiveFg),
        bg: formatRgba(worstBg),
        fontSizePx: Number(sample.fontSizePx.toFixed(1)),
        fontWeight: sample.fontWeight,
        inOverlay: sample.inOverlay,
      });
    }
  }

  return { sampledCount: samples.length, minRatio, violations };
}
