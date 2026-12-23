/** @file 横向排列完整档案卡，按实际可见范围提供翻动和角色定位。 */
import type { ReactNode } from 'react';
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@zaiji/ui';

/** 轨道由档案页提供卡片，默认以当前角色为锚点。 */
interface AccountProfileRailProps {
  /** 当前档案总数与所选角色序号，从零开始；未选中时为 -1。 */
  readonly count: number;
  readonly activeIndex: number;
  /** 直接排列的角色档案卡。 */
  readonly children: ReactNode;
}

/** 仅记录横向轨道中完整可见的角色范围。 */
interface VisibleProfiles {
  /** 可见档案的首末序号，从零开始。 */
  readonly first: number;
  readonly last: number;
  /** 左侧或右侧是否还有可滑动的内容。 */
  readonly previous: boolean;
  readonly next: boolean;
}

/** 浏览器可能报告小数像素，允许边缘舍入误差。 */
const EDGE_EPSILON = 1;

/** 展示横向档案及浏览控件。@param props 卡片、总数与当前角色。@returns 档案列表和翻动位置。 */
export function AccountProfileRail({ count, activeIndex, children }: AccountProfileRailProps) {
  /** rail 供测量及滚动使用，railId 关联两侧翻动按钮。 */
  const rail = useRef<HTMLDivElement>(null);
  const railId = useId();
  /** 无像素布局的测试环境先保留首批位置。 */
  const [visible, setVisible] = useState<VisibleProfiles>({
    first: 0,
    last: Math.min(count, 3) - 1,
    previous: false,
    next: false,
  });

  /** 用实际卡片边缘更新页码和可用按钮。@returns 无返回值。 */
  const measure = useCallback((): void => {
    /** track 可能尚不可见，跳过零尺寸避免给出虚假页码。 */
    const track = rail.current;
    if (!track || track.clientWidth === 0) return;
    /** left/right 包含横向可访问区域，scrolled 判断是否接近首末。 */
    const left = track.getBoundingClientRect().left;
    const right = left + track.clientWidth;
    const scrolled = track.scrollLeft;
    /** complete 收集全部显示的卡片，intersecting 只在连续拖动时提供备选。 */
    const complete: number[] = [];
    const intersecting: number[] = [];
    Array.from(track.children).forEach((card, index) => {
      /** bounds 是当前卡的边缘。 */
      const bounds = card.getBoundingClientRect();
      if (bounds.left >= left - EDGE_EPSILON && bounds.right <= right + EDGE_EPSILON) {
        complete.push(index);
      }
      if (bounds.right > left && bounds.left < right) intersecting.push(index);
    });
    /** preferred 不以露出一小部分的卡片占据已完整显示的编号。 */
    const preferred = complete.length ? complete : intersecting;
    const first = preferred[0] ?? 0;
    const last = preferred.at(-1) ?? first;
    const previous = scrolled > EDGE_EPSILON;
    const next = scrolled + track.clientWidth < track.scrollWidth - EDGE_EPSILON;
    setVisible((current) =>
      current.first === first &&
      current.last === last &&
      current.previous === previous &&
      current.next === next
        ? current
        : { first, last, previous, next },
    );
  }, []);

  useLayoutEffect(() => {
    /** track 的横向宽度变化会改变可见卡数。 */
    const track = rail.current;
    if (!track) return;
    /** observer 在页宽或卡片数量变化后重新检查可见区间。 */
    const observer = new ResizeObserver(measure);
    observer.observe(track);
    measure();
    return () => observer.disconnect();
  }, [measure, count]);

  useLayoutEffect(() => {
    /** 全局切换角色时才定位；手动翻页期间不把用户拉回原角色。 */
    const track = rail.current;
    const active = track?.children.item(activeIndex);
    if (!track || !active) return;
    /** delta 使用轨道相对位移，避免页面被纵向滚动。 */
    const left = track.getBoundingClientRect().left;
    const bounds = active.getBoundingClientRect();
    const delta = bounds.left - left;
    if (delta < -EDGE_EPSILON || bounds.right > left + track.clientWidth + EDGE_EPSILON) {
      track.scrollTo({ left: track.scrollLeft + delta, behavior: 'auto' });
      measure();
    }
  }, [activeIndex, measure, count]);

  /** 按一卡位向前或向后移动。@param direction -1 为向前，1 为向后。@returns 无返回值。 */
  function move(direction: -1 | 1): void {
    /** 以当前轨道最近的卡位为基准，拖动一小段后也能准确翻动。 */
    const track = rail.current;
    const first = track?.children.item(0);
    const second = track?.children.item(1);
    if (!track || !first || !second) return;
    const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    if (step <= 0) return;
    const target = Math.round(track.scrollLeft / step) + direction;
    track.scrollTo({
      left: target * step,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }

  /** countText 缩窄到单张时只显示当前一张的序号。 */
  const countText =
    visible.first === visible.last ? visible.first + 1 : `${visible.first + 1}–${visible.last + 1}`;

  return (
    <>
      <header className="profile-rail-heading">
        <div className="profile-rail-label">
          <h2>角色档案</h2>
          <span>{count} 个角色</span>
        </div>
        {(visible.previous || visible.next) && (
          <div className="profile-rail-navigation">
            <span aria-live="polite">
              {countText} / {count}
            </span>
            <Button
              size="sm"
              variant="secondary"
              className="outline"
              aria-label="上一张档案"
              aria-controls={railId}
              disabled={!visible.previous}
              onClick={() => move(-1)}
            >
              <span aria-hidden="true">‹</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="outline"
              aria-label="下一张档案"
              aria-controls={railId}
              disabled={!visible.next}
              onClick={() => move(1)}
            >
              <span aria-hidden="true">›</span>
            </Button>
          </div>
        )}
      </header>
      <div
        id={railId}
        ref={rail}
        className="profile-rail"
        role="group"
        aria-label="角色档案横向列表"
        onScroll={measure}
      >
        {children}
      </div>
    </>
  );
}
