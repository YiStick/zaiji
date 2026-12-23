/** @file 连续或步进区间滑块原语（配合等宽数值读数展示）。 */
import type { ReactNode } from "react";

/** Slider 组件属性。 */
export interface SliderProps {
  /** 当前受控数值。 */
  readonly value: number;
  /** 变更回调。 */
  readonly onChange: (next: number) => void;
  /** 最小值，默认 0。 */
  readonly min?: number;
  /** 最大值，默认 100。 */
  readonly max?: number;
  /** 步进刻度，默认 1。 */
  readonly step?: number;
  /** 是否在右侧展示等宽数值标签，默认 true。 */
  readonly showValue?: boolean;
  /** 单位后缀（如 '%'、'fps'）。 */
  readonly unit?: string;
  /** 自定义右侧读数格式化函数。 */
  readonly formatter?: (value: number) => ReactNode;
  /** 可选控件 id。 */
  readonly id?: string;
  /** 无障碍标签。 */
  readonly ariaLabel?: string;
  /** 禁用态。 */
  readonly disabled?: boolean;
  /** 附加外层容器类名。 */
  readonly className?: string;
}

/**
 * 渲染高对比主题主色染色的区间滑块控件。
 * @param props 数值、范围与回调。
 * @returns 滑块容器。
 */
export function Slider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  showValue = true,
  unit = "",
  formatter,
  id,
  ariaLabel,
  disabled = false,
  className,
}: SliderProps) {
  return (
    <div
      className={className}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        opacity: disabled ? 0.48 : 1,
      }}
    >
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(Number(e.target.value))}
        className="z-focusable"
        style={{
          flex: 1,
          accentColor: "var(--z-brand-btn-bg)",
          cursor: disabled ? "not-allowed" : "pointer",
        }}
      />
      {showValue && (
        <span
          className="z-num"
          style={{
            minWidth: 38,
            textAlign: "right",
            fontSize: "var(--z-type-data)",
            color: "var(--z-text-2)",
          }}
        >
          {formatter ? formatter(value) : `${value}${unit}`}
        </span>
      )}
    </div>
  );
}
