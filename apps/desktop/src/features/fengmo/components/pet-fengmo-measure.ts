/** @file 逢魔悬浮查题小窗自然内容高度测量：按真实子元素求和，免疫外层容器拉伸与回缩滞后。 */

/** 逢魔浮窗收起态最小逻辑像素高度，与原生 POPUP_HEIGHT_COLLAPSED 对齐。 */
export const PET_FENGMO_MIN_HEIGHT = 86;

/** 逢魔浮窗展开态最大逻辑像素高度，与原生 POPUP_HEIGHT_EXPANDED 对齐。 */
export const PET_FENGMO_MAX_HEIGHT = 324;

/** 读取元素上下外边距合计（像素）。@param el 目标元素。@returns 上下 margin 总和。 */
function verticalMargin(el: HTMLElement): number {
  const style = getComputedStyle(el);
  return (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
}

/** 读取元素上下边框与内边距合计（像素）。@param el 目标元素。@returns 上下 border + padding 总和。 */
function verticalFrame(el: HTMLElement): number {
  const style = getComputedStyle(el);
  return (
    (parseFloat(style.borderTopWidth) || 0) +
    (parseFloat(style.borderBottomWidth) || 0) +
    (parseFloat(style.paddingTop) || 0) +
    (parseFloat(style.paddingBottom) || 0)
  );
}

/**
 * 累加气泡内非结果区子元素的真实渲染高度（含自身上下边框/内边距），
 * 即使外层窗口仍停留在较大高度或发生容器拉伸，也不会把下方空白误算为顶栏高度。
 * @param popupEl 浮窗气泡根容器。
 * @param excludeEl 需排除的结果滚动容器（收起态为空）。
 * @returns 真实子元素总高；在 jsdom 未布局时返回 0 触发回退。
 */
function measureChildrenChromeHeight(popupEl: HTMLElement, excludeEl: HTMLElement | null): number {
  let sum = 0;
  for (const child of Array.from(popupEl.children)) {
    if (!(child instanceof HTMLElement) || child === excludeEl) continue;
    const h = child.getBoundingClientRect().height;
    if (h > 0) sum += h + verticalMargin(child);
  }
  return sum > 0 ? sum + verticalFrame(popupEl) : 0;
}

/**
 * 读取结果区精确自然高度（含内边距与首子元素亚像素高度及外边距）；
 * 优先使用首子元素真实高度，避免窗口尚未缩回时 `scrollHeight === clientHeight` 导致高度虚大锁死。
 * @param bodyEl 结果列表滚动容器。
 * @param bodyRect 结果容器当前亚像素可视高度。
 * @returns 结果区真实自然逻辑像素高度。
 */
function measureBodyNaturalHeight(bodyEl: HTMLElement, bodyRect: number): number {
  const child = bodyEl.firstElementChild;
  if (child instanceof HTMLElement) {
    const childRect = child.getBoundingClientRect().height;
    if (childRect > 0) {
      const bodyStyle = getComputedStyle(bodyEl);
      const paddingY =
        (parseFloat(bodyStyle.paddingTop) || 0) + (parseFloat(bodyStyle.paddingBottom) || 0);
      return childRect + paddingY + verticalMargin(child);
    }
  }
  return Math.max(bodyEl.scrollHeight, bodyRect);
}

/**
 * 测量逢魔气泡在当前内容下的自然逻辑高度（像素），并钳制在 [86, 324]。
 * 优先按「顶栏/搜索栏真实子元素总高 + 结果区首子元素真实自然高」测量，彻底免疫容器拉伸与回缩滞后；
 * 在 jsdom 或尚未完成真实布局时回退 `offsetHeight / scrollHeight` 与默认高度。
 * @param popupEl 浮窗气泡根容器。
 * @param bodyEl 结果列表滚动容器（收起态为空）。
 * @param expanded 当前是否处于有关键词的展开态。
 * @returns 钳制后的整数逻辑像素高度。
 */
export function measurePetFengmoHeight(
  popupEl: HTMLElement | null,
  bodyEl: HTMLElement | null,
  expanded: boolean,
): number {
  const fallback = expanded ? PET_FENGMO_MAX_HEIGHT : PET_FENGMO_MIN_HEIGHT;
  if (!popupEl) return fallback;
  const popupRect = popupEl.getBoundingClientRect().height;
  const directChrome = measureChildrenChromeHeight(popupEl, bodyEl);
  let natural: number;
  if (bodyEl) {
    const bodyRect = bodyEl.getBoundingClientRect().height;
    const hasRectLayout = popupRect > 0 && popupEl.offsetHeight > 0;
    const fallbackChrome = hasRectLayout
      ? Math.max(0, popupRect - bodyRect)
      : Math.max(0, popupEl.offsetHeight - bodyEl.clientHeight);
    const chromeHeight = directChrome > 0 ? directChrome : fallbackChrome;
    natural = Math.ceil(chromeHeight + measureBodyNaturalHeight(bodyEl, bodyRect));
  } else {
    const rawHeight =
      directChrome > 0
        ? directChrome
        : popupRect > 0
          ? popupRect
          : popupEl.scrollHeight || popupEl.offsetHeight;
    natural = Math.ceil(rawHeight);
  }
  if (!Number.isFinite(natural) || natural <= 0) return fallback;
  return Math.min(PET_FENGMO_MAX_HEIGHT, Math.max(PET_FENGMO_MIN_HEIGHT, natural));
}
