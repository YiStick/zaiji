/** @file 横向宽表独立滚动白名单容器（保持 13px 正文不挤压，支持右侧渐隐提示）。 */
import { useEffect, useRef, useState, type ReactNode } from "react";

/** ScrollTableBox 组件属性。 */
export interface ScrollTableBoxProps {
  /** 无障碍区域说明。 */
  readonly ariaLabel?: string;
  /** 附加类名。 */
  readonly className?: string;
  /** 内部 table 或甘特轴节点。 */
  readonly children: ReactNode;
}

/**
 * 渲染允许独立横向滚动的宽表包装盒。
 * @param props 表格子节点与无障碍说明。
 * @returns 横滚表格盒。
 */
export function ScrollTableBox({
  ariaLabel = "横向可滚动数据表",
  className,
  children,
}: ScrollTableBoxProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [hasMoreRight, setHasMoreRight] = useState(false);

  const checkOverflow = (): void => {
    const el = scrollerRef.current;
    if (!el) return;
    setHasMoreRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  };

  useEffect(() => {
    checkOverflow();
    window.addEventListener("resize", checkOverflow);
    return () => window.removeEventListener("resize", checkOverflow);
  }, []);

  return (
    <div style={{ position: "relative" }}>
      <div
        ref={scrollerRef}
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        onScroll={checkOverflow}
        className={
          className
            ? `z-scroll-table-box z-focusable ${className}`
            : "z-scroll-table-box z-focusable"
        }
      >
        {children}
      </div>
      {hasMoreRight && (
        <span
          aria-hidden="true"
          style={{
            position: "absolute",
            top: 1,
            right: 1,
            bottom: 1,
            width: 20,
            pointerEvents: "none",
            borderRadius: "0 var(--z-radius-card) var(--z-radius-card) 0",
            background:
              "linear-gradient(to left, var(--z-bg-surface), transparent)",
          }}
        />
      )}
    </div>
  );
}
