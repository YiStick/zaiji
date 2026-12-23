/** @file 吸顶筛选工具条原语（低高屏 H<=600px 自动退回 static 防挤压）。 */
import type { ReactNode } from "react";
import { Button } from "../base/Button.tsx";

/** FilterToolbar 组件属性。 */
export interface FilterToolbarProps {
  /** 左侧主筛选区（搜索框、页签或 FilterChip 组）。 */
  readonly filters: ReactNode;
  /** 右侧排序、卡片/列表切换或统计计数槽位。 */
  readonly trailing?: ReactNode;
  /** 当前是否存在已激活筛选条件（为 true 且传入 onReset 时展示清空按钮）。 */
  readonly hasActiveFilters?: boolean;
  /** 一键重置全部筛选回调。 */
  readonly onReset?: () => void;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染列表与图鉴页（catalog）标准吸顶筛选控制栏。
 * @param props 筛选控件、右侧动作与重置回调。
 * @returns 筛选工具条。
 */
export function FilterToolbar({
  filters,
  trailing,
  hasActiveFilters = false,
  onReset,
  className,
}: FilterToolbarProps) {
  return (
    <div
      role="region"
      aria-label="筛选与排序工具栏"
      className={
        className ? `z-filter-toolbar ${className}` : "z-filter-toolbar"
      }
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
          minWidth: 0,
        }}
      >
        {filters}
        {hasActiveFilters && onReset && (
          <Button variant="ghost" size="sm" onClick={onReset}>
            清空筛选
          </Button>
        )}
      </div>
      {trailing && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 8,
          }}
        >
          {trailing}
        </div>
      )}
    </div>
  );
}
