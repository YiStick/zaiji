/** @file DOM 几何压扁、同级碰撞重叠与双层边框输入框的纯函数判定引擎（可独立单测）。 */
import { parseCssColor } from './contrast.ts';
import type { GeometryViolation } from './types.ts';

/** 标准化元素边界矩形（单位 px）。 */
export interface RectBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
}

/** 单边 CSS 边框采样快照。 */
export interface BorderSideSnapshot {
  readonly width: number;
  readonly style: string;
  readonly color: string;
}

/** 四边 CSS 边框采样快照。 */
export interface BorderBoxSnapshot {
  readonly top: BorderSideSnapshot;
  readonly right: BorderSideSnapshot;
  readonly bottom: BorderSideSnapshot;
  readonly left: BorderSideSnapshot;
}

/** 可见交互控件（按钮/链接）垂直压扁与子元素越界采样。 */
export interface RawControlGeometrySample {
  readonly selector: string;
  readonly text: string;
  readonly clientHeight: number;
  readonly scrollHeight: number;
  readonly overflowY: string;
  readonly childOverflows: ReadonlyArray<{
    readonly selector: string;
    readonly topDelta: number;
    readonly bottomDelta: number;
  }>;
}

/** 同一容器下参与几何碰撞比对的同级块级元素分组采样。 */
export interface RawSiblingGroupSample {
  readonly containerSelector: string;
  readonly items: ReadonlyArray<{
    readonly selector: string;
    readonly label: string;
    readonly rect: RectBox;
    readonly visualRect: RectBox;
  }>;
}

/** 输入框壳体、内层控件与外部紧贴包裹容器的边框采样。 */
export interface RawInputBorderSample {
  readonly shellSelector: string;
  readonly shellRect: RectBox;
  readonly shellBorder: BorderBoxSnapshot;
  readonly innerElements: ReadonlyArray<{
    readonly selector: string;
    readonly border: BorderBoxSnapshot;
  }>;
  readonly outerWrapper?: {
    readonly selector: string;
    readonly rect: RectBox;
    readonly border: BorderBoxSnapshot;
    readonly extraInteractiveCount: number;
  };
}

/** 判断单边 CSS 边框是否真实可见（宽度 >= 0.5px、非 none/hidden 且颜色不透明）。 */
export function isBorderSideVisible(side: BorderSideSnapshot): boolean {
  if (side.width < 0.5) return false;
  if (side.style === 'none' || side.style === 'hidden') return false;
  const parsed = parseCssColor(side.color);
  return parsed !== null && parsed.a > 0.02;
}

/** 判断四边边框是否构成可见盒式边框（至少 3 边可见，避免将单边分隔线误判为双层框）。 */
export function hasVisibleBoxBorder(box: BorderBoxSnapshot): boolean {
  const sides = [box.top, box.right, box.bottom, box.left];
  let visibleCount = 0;
  for (const side of sides) {
    if (isBorderSideVisible(side)) visibleCount += 1;
  }
  return visibleCount >= 3;
}

/** 计算两个边界矩形在 X / Y 方向上的重叠像素量。 */
export function computeRectIntersection(
  a: RectBox,
  b: RectBox,
): { readonly overlapX: number; readonly overlapY: number } {
  const overlapX = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const overlapY = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return {
    overlapX: Number(overlapX.toFixed(1)),
    overlapY: Number(overlapY.toFixed(1)),
  };
}

/**
 * 评估按钮与交互控件是否发生垂直压扁（scrollHeight > clientHeight + 3）或子元素上下越界（> 2px）。
 * @param context 页面与风格上下文标识。
 * @param samples 浏览器采集的控件几何样本。
 * @returns 压扁违规清单。
 */
export function evaluateSquashedControls(
  context: string,
  samples: readonly RawControlGeometrySample[],
): readonly GeometryViolation[] {
  const violations: GeometryViolation[] = [];
  for (const s of samples) {
    const isScrollable = s.overflowY === 'auto' || s.overflowY === 'scroll';
    const scrollOverflow = !isScrollable && s.scrollHeight > s.clientHeight + 3;
    const escapedChildren = s.childOverflows.filter((c) => c.topDelta > 2 || c.bottomDelta > 2);
    if (!scrollOverflow && escapedChildren.length === 0) continue;

    const parts: string[] = [];
    if (scrollOverflow) {
      parts.push(
        `scrollHeight(${Math.round(s.scrollHeight)}) > clientHeight(${Math.round(s.clientHeight)})`,
      );
    }
    if (escapedChildren.length > 0) {
      const worst = escapedChildren[0];
      const delta = Math.max(worst.topDelta, worst.bottomDelta);
      parts.push(`子元素 ${worst.selector} 越界 +${delta.toFixed(1)}px`);
    }
    const label = s.text ? ` "${s.text}"` : '';
    violations.push({
      kind: 'button-squashed',
      context,
      selector: s.selector,
      detail: `${parts.join('；')}${label}`,
    });
  }
  return violations;
}

/**
 * 评估同级块级元素/卡片是否存在 > 2px 的真实矩形几何碰撞重叠。
 * @param context 页面与风格上下文标识。
 * @param groups 同容器下的同级可见块级元素分组。
 * @returns 同级重叠违规清单。
 */
export function evaluateSiblingOverlaps(
  context: string,
  groups: readonly RawSiblingGroupSample[],
): readonly GeometryViolation[] {
  const violations: GeometryViolation[] = [];
  for (const group of groups) {
    const { items } = group;
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        const a = items[i];
        const b = items[j];
        const { overlapX, overlapY } = computeRectIntersection(a.visualRect, b.visualRect);
        if (overlapX > 2 && overlapY > 2) {
          violations.push({
            kind: 'sibling-overlap',
            context,
            selector: `${group.containerSelector} > (${a.selector} ∩ ${b.selector})`,
            detail: `同级块级元素发生 ${overlapX}×${overlapY}px 重叠（"${a.label}" 与 "${b.label}"）`,
          });
        }
      }
    }
  }
  return violations;
}

/**
 * 评估输入框壳体与内层控件或紧贴外层包裹容器是否存在双重可见边框。
 * @param context 页面与风格上下文标识。
 * @param samples 输入框边框采样列表。
 * @returns 双层边框违规清单。
 */
export function evaluateDoubleBorderInputs(
  context: string,
  samples: readonly RawInputBorderSample[],
): readonly GeometryViolation[] {
  const violations: GeometryViolation[] = [];
  for (const sample of samples) {
    if (!hasVisibleBoxBorder(sample.shellBorder)) continue;
    for (const inner of sample.innerElements) {
      if (hasVisibleBoxBorder(inner.border)) {
        violations.push({
          kind: 'double-border-input',
          context,
          selector: `${sample.shellSelector} > ${inner.selector}`,
          detail: '输入壳体与内层输入框/子包裹同时存在可见边框',
        });
      }
    }
    const outer = sample.outerWrapper;
    if (outer && hasVisibleBoxBorder(outer.border) && outer.extraInteractiveCount === 0) {
      const dw = outer.rect.width - sample.shellRect.width;
      const dh = outer.rect.height - sample.shellRect.height;
      if (dw >= 0 && dw <= 24 && dh >= 0 && dh <= 24) {
        violations.push({
          kind: 'double-border-input',
          context,
          selector: `${outer.selector} > ${sample.shellSelector}`,
          detail: `外部紧贴包裹容器（Δ${Math.round(dw)}×${Math.round(dh)}px）与输入壳体形成双层边框`,
        });
      }
    }
  }
  return violations;
}
