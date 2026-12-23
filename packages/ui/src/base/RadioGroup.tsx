/** @file 单选组原语：包装原生语义 input[type="radio"] 支持全键盘方向键导航。 */
import { useId, type ReactNode } from "react";

/** 单个单选项定义。 */
export interface RadioOption<T extends string = string> {
  readonly value: T;
  readonly label: ReactNode;
  readonly description?: ReactNode;
  readonly disabled?: boolean;
}

/** RadioGroup 组件属性。 */
export interface RadioGroupProps<T extends string = string> {
  /** 受控当前值。 */
  readonly value: T;
  /** 变更回调。 */
  readonly onChange: (next: T) => void;
  /** 候选项列表。 */
  readonly options: readonly RadioOption<T>[];
  /** 排列方向，默认 'horizontal'。 */
  readonly direction?: "horizontal" | "vertical";
  /** 组无障碍名称。 */
  readonly ariaLabel?: string;
  /** 整组禁用。 */
  readonly disabled?: boolean;
  /** 附加外层容器类名。 */
  readonly className?: string;
}

/**
 * 渲染遵循 WAI-ARIA radiogroup 语义的单选组。
 * @param props 当前值、选项与变更回调。
 * @returns 单选组容器。
 */
export function RadioGroup<T extends string = string>({
  value,
  onChange,
  options,
  direction = "horizontal",
  ariaLabel,
  disabled = false,
  className,
}: RadioGroupProps<T>) {
  const groupName = useId();
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={className}
      style={{
        display: "flex",
        flexDirection: direction === "vertical" ? "column" : "row",
        flexWrap: "wrap",
        gap: direction === "vertical" ? 8 : 14,
      }}
    >
      {options.map((opt) => {
        const isDisabled = disabled || Boolean(opt.disabled);
        const isChecked = value === opt.value;
        return (
          <label
            key={opt.value}
            data-disabled={isDisabled || undefined}
            className="z-check-label"
          >
            <input
              type="radio"
              name={groupName}
              value={opt.value}
              checked={isChecked}
              disabled={isDisabled}
              onChange={() => onChange(opt.value)}
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                opacity: 0,
                margin: 0,
                pointerEvents: "none",
              }}
            />
            <span
              aria-hidden="true"
              style={{
                display: "inline-grid",
                placeItems: "center",
                width: 16,
                height: 16,
                borderRadius: 999,
                border: `1.5px solid ${isChecked ? "var(--z-brand-btn-bg)" : "var(--z-border-input)"}`,
                background: "var(--z-bg-surface)",
              }}
            >
              {isChecked && (
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: "var(--z-brand-btn-bg)",
                  }}
                />
              )}
            </span>
            <span>
              <span>{opt.label}</span>
              {opt.description && (
                <span
                  style={{
                    display: "block",
                    fontSize: 12,
                    color: "var(--z-text-3)",
                  }}
                >
                  {opt.description}
                </span>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}
