/** @file 卡片和详情共用注意事项：详情完整直出，卡片支持默认两行截断并在悬停或聚焦时浮层展示全文。 */
import { useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { recommendationNotes } from '../model/recommendation-notes';
import '../styles/recommendation-notes.css';

/** 浮层纵向展开方向，默认向下展开以保留上方一图流成员区可见，临近视口底部时自动向上翻转。 */
type PopoverPlacement = 'bottom' | 'top';

/** 卡片单行估算字符数，仅在无真实布局测量的测试环境中作为兜底阈值。 */
const FALLBACK_CHARS_PER_LINE = 42;

/** 向下弹出浮层所需的最小剩余视口高度（像素）。 */
const MIN_SPACE_BELOW_PX = 240;

/** 只展示资料原文，层级与截断行为跟随所在卡片或弹框。 */
interface RecommendationNotesProps {
  /** 未处理的原稿说明。 */
  readonly notes: string;
  /** 标题名称及所在层级，卡片使用四级、详情使用三级。 */
  readonly title?: string;
  readonly level?: 3 | 4;
  /** 详情空状态文案；卡片缺少说明时不显示占位。 */
  readonly emptyText?: string;
  /** 可选最大显示行数；设置后默认截断，超出时由悬停或聚焦浮层展示完整内容。 */
  readonly clampLines?: number;
}

/**
 * 无真实布局引擎（如 jsdom）时，按行数与字符数估算说明是否超出指定行数。
 * @param text 已净化的注意事项原文。
 * @param clampLines 允许展示的最大行数。
 * @returns 是否可能发生截断。
 */
function isLikelyOverflowing(text: string, clampLines: number): boolean {
  const lineCount = text.split(/\r?\n/).length;
  return lineCount > clampLines || text.length > clampLines * FALLBACK_CHARS_PER_LINE;
}

/**
 * 测量注意事项正文是否实际超过截断行数，优先使用真实渲染高度。
 * @param element 承载正文内容的段落元素。
 * @param text 已净化的注意事项原文。
 * @param clampLines 允许展示的最大行数。
 * @returns 正文是否已被截断。
 */
function measureOverflow(element: HTMLParagraphElement, text: string, clampLines: number): boolean {
  if (element.clientHeight > 0) {
    return element.scrollHeight > element.clientHeight + 1;
  }
  return isLikelyOverflowing(text, clampLines);
}

/** 展示注意事项。@param props 原文、标题层级、可选空态与截断行数。@returns 完整或可浮层展开的说明区块。 */
export function RecommendationNotes({
  notes,
  title = '注意事项',
  level = 4,
  emptyText,
  clampLines,
}: RecommendationNotesProps) {
  /** text 是两处共用的净化结果，Heading 保留真实标题层级，popoverId 关联键盘辅助浮层。 */
  const text = recommendationNotes(notes) || emptyText;
  const Heading = level === 3 ? 'h3' : 'h4';
  const popoverId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const isClamped = typeof clampLines === 'number' && clampLines > 0;
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [placement, setPlacement] = useState<PopoverPlacement>('bottom');

  useLayoutEffect(() => {
    const element = textRef.current;
    if (!isClamped || !text || !element) {
      setIsOverflowing(false);
      return undefined;
    }

    /** 同步当前渲染容器下的真实溢出状态。 */
    const syncOverflow = (): void => {
      setIsOverflowing(measureOverflow(element, text, clampLines));
    };

    syncOverflow();
    if (typeof ResizeObserver === 'undefined') return undefined;

    const observer = new ResizeObserver(syncOverflow);
    observer.observe(element);
    return () => observer.disconnect();
  }, [isClamped, clampLines, text]);

  /** 根据注意事项区与视口底部的剩余空间选择浮层弹出方向，防止贴底裁切。 */
  function updatePlacement(): void {
    const section = sectionRef.current;
    if (!section || typeof window === 'undefined') return;
    const rect = section.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    setPlacement(spaceBelow < MIN_SPACE_BELOW_PX && spaceAbove > spaceBelow ? 'top' : 'bottom');
  }

  if (!text) return null;

  /** 自定义 CSS 行数变量使截断行数由组件属性统一驱动。 */
  const clampStyle = isClamped
    ? ({ '--notes-clamp-lines': String(clampLines) } as CSSProperties)
    : undefined;

  return (
    <section
      ref={sectionRef}
      className="recommendation-notes"
      aria-label={title}
      data-level={level}
      data-clamped={isClamped ? 'true' : 'false'}
      data-overflowing={isOverflowing ? 'true' : 'false'}
      tabIndex={isOverflowing ? 0 : undefined}
      aria-describedby={isOverflowing ? popoverId : undefined}
      onMouseEnter={isOverflowing ? updatePlacement : undefined}
      onFocus={isOverflowing ? updatePlacement : undefined}
    >
      <div className="recommendation-notes-header">
        <Heading>{title}</Heading>
        {isOverflowing && <span className="recommendation-notes-hint">悬停查看全部</span>}
      </div>
      <p ref={textRef} className="recommendation-notes-text" style={clampStyle}>
        {text}
      </p>
      {isOverflowing && (
        <div
          id={popoverId}
          role="tooltip"
          className="recommendation-notes-popover"
          data-placement={placement}
        >
          <span className="recommendation-notes-popover-title">{title}（完整）</span>
          <div className="recommendation-notes-popover-body">
            <p className="recommendation-notes-popover-text">{text}</p>
          </div>
        </div>
      )}
    </section>
  );
}
