/** @file 紧凑胶囊式稀有度单选筛选条 RarityFilterPills，保留完整 radiogroup 无障碍语义。 */
import { memo } from "react";
import { Button } from "@zaiji/ui";
import "../styles/soul-workbench-controls.css";

/** 阴阳师默认稀有度筛选顺序。 */
export const DEFAULT_RARITY_FILTER_OPTIONS = [
  "全部",
  "UR",
  "SP",
  "SSR",
  "SR",
  "R",
  "N",
] as const;

/** RarityFilterPills 组件属性。 */
export interface RarityFilterPillsProps {
  /** 当前选中的稀有度值。 */
  readonly value: string;
  /** 切换选中稀有度回调。 */
  readonly onChange: (value: string) => void;
  /** 可选稀有度列表，默认含全部与 UR~N。 */
  readonly options?: readonly string[];
  /** 无障碍分组标签，默认「稀有度筛选」。 */
  readonly ariaLabel?: string;
  /** 是否整体禁用。 */
  readonly disabled?: boolean;
  /** 附加容器类名。 */
  readonly className?: string;
}

/**
 * 渲染横向紧凑胶囊风格的稀有度单选条，适配单行式神头栏布局。
 * @param props 当前选中项、切换回调与可选稀有度列表。
 * @returns 具 radiogroup 语义的胶囊筛选条。
 */
export const RarityFilterPills = memo(function RarityFilterPills({
  value,
  onChange,
  options = DEFAULT_RARITY_FILTER_OPTIONS,
  ariaLabel = "稀有度筛选",
  disabled = false,
  className = "",
}: RarityFilterPillsProps) {
  const rootClass = className ? `rfp-group ${className}` : "rfp-group";

  return (
    <div className={rootClass} role="radiogroup" aria-label={ariaLabel}>
      {options.map((item) => {
        const selected = value === item;
        return (
          <Button
            key={item}
            size="xs"
            variant="ghost"
            shape="pill"
            role="radio"
            aria-checked={selected}
            active={selected}
            disabled={disabled}
            className={`rfp-pill${selected ? " active" : ""}`}
            onClick={() => onChange(item)}
          >
            {item}
          </Button>
        );
      })}
    </div>
  );
});
