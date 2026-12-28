/** @file 支持 0/1/2 位小数或任意小数精度步进、上下限夹紧与等宽对齐的数值输入原语。 */
import {
  useEffect,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  clampAndRound,
  formatNumberDraft,
  type NumberPrecision,
} from "./number-input-math.ts";

export type { NumberPrecision } from "./number-input-math.ts";

/** NumberInput 组件属性。 */
export interface NumberInputProps {
  /** 受控数值（允许 null 表示空值）。 */
  readonly value: number | null;
  /** 数值变更回调。 */
  readonly onChange: (next: number | null) => void;
  /** 小数位精度，默认 0。 */
  readonly precision?: NumberPrecision;
  /** 是否允许任意小数位（如属性面板 step="any"），默认 false。 */
  readonly allowArbitraryStep?: boolean;
  /** 最小值边界。 */
  readonly min?: number;
  /** 最大值边界。 */
  readonly max?: number;
  /** 步进增量（缺省按精度自动取 1 / 0.1 / 0.01）。 */
  readonly step?: number;
  /** 单位后缀文本（如 '%'、's'）。 */
  readonly unit?: string;
  /** 占位提示文案。 */
  readonly placeholder?: string;
  /** 控件尺寸档位：'sm' 紧凑或 'md' 默认。 */
  readonly size?: "sm" | "md";
  /** 是否显示右侧加减步进按钮，默认 true。 */
  readonly showSteppers?: boolean;
  /** 禁用态。 */
  readonly disabled?: boolean;
  /** 校验错误态。 */
  readonly invalid?: boolean;
  /** 无障碍标签或关联 id。 */
  readonly id?: string;
  readonly ariaLabel?: string;
  /** 附加外层容器类名。 */
  readonly className?: string;
}

/** 渲染带可选步进按钮与键盘上下键微调的精密数字输入框。 */
export function NumberInput({
  value,
  onChange,
  precision = 0,
  allowArbitraryStep = false,
  min,
  max,
  step,
  unit,
  placeholder,
  size = "md",
  showSteppers = true,
  disabled = false,
  invalid = false,
  id,
  ariaLabel,
  className,
}: NumberInputProps) {
  const resolvedStep =
    step ?? (precision === 2 ? 0.01 : precision === 1 ? 0.1 : 1);
  const [draft, setDraft] = useState<string>(() =>
    formatNumberDraft(value, precision, allowArbitraryStep),
  );
  /** 每次提交或步进递增代际，确保受控父组件将 null/越界值兜底回原 value 时草稿仍严格重同步。 */
  const [syncEpoch, setSyncEpoch] = useState(0);

  useEffect(() => {
    setDraft(formatNumberDraft(value, precision, allowArbitraryStep));
  }, [value, precision, allowArbitraryStep, syncEpoch]);

  const commitDraft = (raw: string): void => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (value !== null) {
        onChange(null);
        setSyncEpoch((n) => n + 1);
      } else {
        setDraft("");
      }
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(formatNumberDraft(value, precision, allowArbitraryStep));
      return;
    }
    const next = clampAndRound(parsed, precision, allowArbitraryStep, min, max);
    if (next !== value) {
      onChange(next);
      setSyncEpoch((n) => n + 1);
    }
    setDraft(formatNumberDraft(next, precision, allowArbitraryStep));
  };

  const nudge = (deltaMultiplier: 1 | -1): void => {
    if (disabled) return;
    const trimmed = draft.trim();
    const parsedDraft = trimmed ? Number(trimmed) : Number.NaN;
    const base = Number.isFinite(parsedDraft)
      ? parsedDraft
      : (value ?? min ?? 0);
    const next = clampAndRound(
      base + deltaMultiplier * resolvedStep,
      precision,
      allowArbitraryStep,
      min,
      max,
    );
    if (next !== value) {
      onChange(next);
      setSyncEpoch((n) => n + 1);
    }
    setDraft(formatNumberDraft(next, precision, allowArbitraryStep));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      nudge(1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      nudge(-1);
    } else if (e.key === "Enter") {
      commitDraft(draft);
    }
  };

  /** 阻止加减按钮 mousedown 默认夺焦，避免先触发 input blur 提前舍入草稿并造成双次 onChange。 */
  const keepInputFocusOnStepperDown = (
    e: MouseEvent<HTMLButtonElement>,
  ): void => {
    if (!disabled) e.preventDefault();
  };

  const stepperStyle = {
    border: 0,
    background: "var(--z-bg-recessed)",
    color: "var(--z-text-2)",
    width: 22,
    height: 22,
    borderRadius: 4,
    cursor: disabled ? "not-allowed" : "pointer",
  } as const;

  return (
    <div
      className={className ? `z-input-shell ${className}` : "z-input-shell"}
      data-size={size}
      data-invalid={invalid || undefined}
      data-disabled={disabled || undefined}
    >
      <input
        id={id}
        type="text"
        inputMode={
          precision === 0 && !allowArbitraryStep ? "numeric" : "decimal"
        }
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commitDraft(draft)}
        onKeyDown={handleKeyDown}
        className="z-input-el z-num"
      />
      {unit && (
        <span style={{ fontSize: 12, color: "var(--z-text-3)" }}>{unit}</span>
      )}
      {showSteppers && (
        <div style={{ display: "inline-flex", gap: 2 }}>
          <button
            type="button"
            disabled={disabled}
            aria-label="减少数值"
            onMouseDown={keepInputFocusOnStepperDown}
            onClick={() => nudge(-1)}
            style={stepperStyle}
          >
            −
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-label="增加数值"
            onMouseDown={keepInputFocusOnStepperDown}
            onClick={() => nudge(1)}
            style={stepperStyle}
          >
            +
          </button>
        </div>
      )}
    </div>
  );
}
