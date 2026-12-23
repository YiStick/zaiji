/** @file 分段切换器原语：支持图标、辅助提示、紧凑尺寸、roving tabindex 与全方向键盘导航。 */
import { useRef, type KeyboardEvent, type ReactNode } from "react";

/** 分段切换单项配置。 */
export interface SegmentedOption<T extends string = string> {
  readonly value: T;
  readonly label: ReactNode;
  /** 可选前置图标。 */
  readonly icon?: ReactNode;
  /** 可选简短附注（如星级范围）。 */
  readonly hint?: string;
  readonly disabled?: boolean;
}

/** SegmentedControl 组件属性。 */
export interface SegmentedControlProps<T extends string = string> {
  /** 当前选中项值。 */
  readonly value: T;
  /** 切换回调。 */
  readonly onChange: (next: T) => void;
  /** 分段项数组。 */
  readonly options: readonly SegmentedOption<T>[];
  /** 高度尺寸：'default'（默认）或 'compact'（紧凑操作台）。 */
  readonly size?: "default" | "compact";
  /** 无障碍组说明。 */
  readonly ariaLabel?: string;
  /** 整组禁用态。 */
  readonly disabled?: boolean;
  /** 附加类名。 */
  readonly className?: string;
}

/** 渲染紧凑内凹槽承载的分段切换器，遵循 WAI-ARIA radiogroup roving tabindex。 */
export function SegmentedControl<T extends string = string>({
  value,
  onChange,
  options,
  size = "default",
  ariaLabel,
  disabled = false,
  className,
}: SegmentedControlProps<T>) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value && !opt.disabled),
  );

  const findEnabled = (start: number, step: 1 | -1): number | null => {
    for (let offset = 1; offset <= options.length; offset += 1) {
      const idx = (start + offset * step + options.length) % options.length;
      if (!options[idx]?.disabled) return idx;
    }
    return null;
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (disabled || e.ctrlKey || e.altKey || e.metaKey || options.length === 0)
      return;
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = findEnabled(activeIndex, 1);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = findEnabled(activeIndex, -1);
    } else if (e.key === "Home") {
      const first = options.findIndex((opt) => !opt.disabled);
      nextIdx = first >= 0 ? first : null;
    } else if (e.key === "End") {
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i]?.disabled) {
          nextIdx = i;
          break;
        }
      }
    } else {
      return;
    }
    if (nextIdx === null) return;
    e.preventDefault();
    const target = options[nextIdx];
    if (!target) return;
    if (target.value !== value) onChange(target.value);
    buttonRefs.current[nextIdx]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      data-size={size}
      onKeyDown={handleKeyDown}
      className={className ? `z-segmented ${className}` : "z-segmented"}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        const itemDisabled = disabled || opt.disabled;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={idx === activeIndex && !itemDisabled ? 0 : -1}
            disabled={itemDisabled}
            onClick={() => {
              if (!active && !itemDisabled) onChange(opt.value);
            }}
            className="z-segmented-item z-focusable"
          >
            {opt.icon && (
              <span className="z-segmented-icon" aria-hidden="true">
                {opt.icon}
              </span>
            )}
            <span>{opt.label}</span>
            {opt.hint && <span className="z-segmented-hint">{opt.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}
