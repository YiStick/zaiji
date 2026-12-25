/** @file 式神单行八项基础面板输入条 BaseStatStrip（宽屏 1×8、中屏 2×4、窄屏 4×2 自适应）。 */
import { memo, useId } from "react";
import { NumberInput } from "@zaiji/ui";
import "../styles/soul-workbench-controls.css";

/** 单项基础属性字段定义。 */
export interface BaseStatStripItem {
  /** 属性唯一键（如 attack / speed / crit）。 */
  readonly key: string;
  /** 面向玩家的中文属性名。 */
  readonly label: string;
  /** 当前内部存储值（百分比项采用小数，如 0.12 表示 12%）。 */
  readonly value: number;
  /** 是否按百分比显示与换算（显示值 = value × 100）。 */
  readonly percent?: boolean;
  /** 允许的最小值，默认 0。 */
  readonly min?: number;
}

/** BaseStatStrip 组件属性。 */
export interface BaseStatStripProps {
  /** 基础属性列表（通常为 8 项裸面板）。 */
  readonly items: readonly BaseStatStripItem[];
  /** 任一项数值变更回调（返回换算后的内部口径值）。 */
  readonly onChange: (key: string, nextValue: number) => void;
  /** 是否整体禁用输入（如官方逐级面板加载中）。 */
  readonly disabled?: boolean;
  /** 语义分组标题，默认「基础属性」。 */
  readonly legend?: string;
  /** 附加容器类名。 */
  readonly className?: string;
}

/**
 * 渲染横向紧凑的式神基础面板输入条，宽屏下 8 项单行排布并保持完整小数精度。
 * @param props 属性条目列表、更新回调与禁用态。
 * @returns 基础面板表单分组。
 */
export const BaseStatStrip = memo(function BaseStatStrip({
  items,
  onChange,
  disabled = false,
  legend = "基础属性",
  className = "",
}: BaseStatStripProps) {
  const idPrefix = useId();
  const rootClass = className ? `bss-fieldset ${className}` : "bss-fieldset";

  return (
    <fieldset className={rootClass} disabled={disabled}>
      <legend className="bss-legend">{legend}</legend>
      <div className="bss-grid">
        {items.map((item) => {
          const factor = item.percent ? 100 : 1;
          const inputId = `${idPrefix}-${item.key}`;
          const displayLabel = `${item.label}${item.percent ? " (%)" : ""}`;
          return (
            <div className="bss-cell" key={item.key}>
              <label className="bss-label" htmlFor={inputId}>
                {displayLabel}
              </label>
              <NumberInput
                id={inputId}
                ariaLabel={displayLabel}
                size="sm"
                min={item.min ?? 0}
                allowArbitraryStep
                showSteppers={false}
                disabled={disabled}
                value={Number((item.value * factor).toFixed(6))}
                onChange={(next) => onChange(item.key, (next ?? 0) / factor)}
              />
            </div>
          );
        })}
      </div>
    </fieldset>
  );
});
