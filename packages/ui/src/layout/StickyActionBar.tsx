/** @file 100% 实底零毛玻璃吸底批量操作与未保存草稿提示条原语。 */
import type { ReactNode } from "react";

/** StickyActionBar 组件属性。 */
export interface StickyActionBarProps {
  /** 是否可见（未选中条目且无未保存草稿时传 false 不占位）。 */
  readonly visible?: boolean;
  /** 左侧已选计数或草稿变更摘要。 */
  readonly summary: ReactNode;
  /** 右侧批量动作或保存/放弃按钮组。 */
  readonly actions: ReactNode;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染底部实底吸底动作栏。
 * @param props 可见性、左侧摘要与右侧按钮组。
 * @returns 吸底工具栏或 null。
 */
export function StickyActionBar({
  visible = true,
  summary,
  actions,
  className,
}: StickyActionBarProps) {
  if (!visible) return null;
  return (
    <div
      role="region"
      aria-label="底部批量与草稿操作栏"
      className={
        className ? `z-sticky-action-bar ${className}` : "z-sticky-action-bar"
      }
    >
      <div
        style={{
          fontSize: "var(--z-type-control)",
          fontWeight: 500,
          color: "var(--z-text-1)",
        }}
      >
        {summary}
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
        }}
      >
        {actions}
      </div>
    </div>
  );
}
