/** @file 38×22px 胶囊轨道拨动开关原语（支持键盘 Space / Enter 切换）。 */
import type { ReactNode } from "react";

/** Switch 组件属性。 */
export interface SwitchProps {
  /** 受控开启状态。 */
  readonly checked: boolean;
  /** 状态切换回调。 */
  readonly onChange: (checked: boolean) => void;
  /** 伴随显示的标签文案。 */
  readonly label?: ReactNode;
  /** 无可见文案时的无障碍名称。 */
  readonly ariaLabel?: string;
  /** 禁用状态。 */
  readonly disabled?: boolean;
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染遵循 role="switch" 契约的双态开关。
 * @param props 开启态、说明与回调。
 * @returns 开关控件节点。
 */
export function Switch({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  className,
}: SwitchProps) {
  const toggleButton = (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={
        className ? `z-switch z-focusable ${className}` : "z-switch z-focusable"
      }
      style={disabled ? { opacity: 0.48, cursor: "not-allowed" } : undefined}
    >
      <span aria-hidden="true" className="z-switch-thumb" />
    </button>
  );

  if (!label) return toggleButton;

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      {toggleButton}
      <span
        onClick={() => {
          if (!disabled) onChange(!checked);
        }}
        style={{
          fontSize: "var(--z-type-control)",
          color: "var(--z-text-1)",
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.48 : 1,
        }}
      >
        {label}
      </span>
    </div>
  );
}
