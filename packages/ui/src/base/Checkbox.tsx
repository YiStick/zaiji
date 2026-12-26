/** @file 三风格自适应复选框原语（zen 柔和圆 / vault 发光菱形 / journal 立体方框）。 */
import type { ReactNode } from "react";

/** Checkbox 组件属性。 */
export interface CheckboxProps {
  /** 受控选中态。 */
  readonly checked: boolean;
  /** 状态变更回调。 */
  readonly onChange: (checked: boolean) => void;
  /** 右侧标签内容。 */
  readonly label?: ReactNode;
  /** 半选态（如表格全选头）。 */
  readonly indeterminate?: boolean;
  /** 几何形状：默认 'auto' 跟随三风格自动变形，'square' 强制圆角方框。 */
  readonly shape?: "auto" | "square";
  /** 禁用态。 */
  readonly disabled?: boolean;
  /** 关联原生 input id。 */
  readonly id?: string;
  /** 悬停提示文案。 */
  readonly title?: string;
  /** 无障碍标签（无可见 label 时提供）。 */
  readonly ariaLabel?: string;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染包装原生语义 input[type="checkbox"] 的无障碍复选框。
 * @param props 选中态、形状与变更回调。
 * @returns label 复选包装节点。
 */
export function Checkbox({
  checked,
  onChange,
  label,
  indeterminate = false,
  shape = "auto",
  disabled = false,
  id,
  title,
  ariaLabel,
  className,
}: CheckboxProps) {
  return (
    <label
      title={title}
      data-disabled={disabled || undefined}
      className={className ? `z-check-label ${className}` : "z-check-label"}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-checked={indeterminate ? "mixed" : checked}
        onChange={(e) => onChange(e.target.checked)}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: 1,
          height: 1,
          opacity: 0,
          margin: 0,
          pointerEvents: "none",
        }}
      />
      <span
        aria-hidden="true"
        data-checked={checked || indeterminate ? "true" : "false"}
        data-shape={shape}
        className="z-check-box"
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          style={{
            display: "block",
            opacity: checked || indeterminate ? 1 : 0,
          }}
        >
          {indeterminate ? (
            <path d="M2.5 6h7" strokeLinecap="round" />
          ) : (
            <path
              d="M2.2 6.2 4.8 8.8 9.8 3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
        </svg>
      </span>
      {label && <span className="z-check-text">{label}</span>}
    </label>
  );
}
