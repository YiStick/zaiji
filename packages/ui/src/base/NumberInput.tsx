/** @file 支持 0/1/2 位小数或任意小数精度步进、上下限夹紧与等宽对齐的数值输入原语。 */
import { useEffect, useState, type KeyboardEvent } from "react";

/** 允许的数值小数位精度档位（整数 / 1 位小数如暴伤 / 2 位小数如速度）。 */
export type NumberPrecision = 0 | 1 | 2;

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

/** 按范围与精度归一数值。 */
function clampAndRound(
  val: number,
  precision: NumberPrecision,
  allowArbitraryStep: boolean,
  min?: number,
  max?: number,
): number {
  let next = val;
  if (min !== undefined) next = Math.max(min, next);
  if (max !== undefined) next = Math.min(max, next);
  if (allowArbitraryStep) return Number(next.toFixed(6));
  const factor = 10 ** precision;
  return Math.round(next * factor) / factor;
}

/** 按指定小数位将可控数值格式化为输入框草稿文本。 */
function formatNumberDraft(
  v: number | null,
  precision: number,
  allowArbitraryStep: boolean,
): string {
  if (v === null || !Number.isFinite(v)) return "";
  return allowArbitraryStep
    ? String(Number(v.toFixed(6)))
    : v.toFixed(precision);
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

  useEffect(() => {
    setDraft(formatNumberDraft(value, precision, allowArbitraryStep));
  }, [value, precision, allowArbitraryStep]);

  const commitDraft = (raw: string): void => {
    const trimmed = raw.trim();
    if (!trimmed) {
      onChange(null);
      setDraft("");
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(formatNumberDraft(value, precision, allowArbitraryStep));
      return;
    }
    const next = clampAndRound(parsed, precision, allowArbitraryStep, min, max);
    onChange(next);
    setDraft(formatNumberDraft(next, precision, allowArbitraryStep));
  };

  const nudge = (deltaMultiplier: 1 | -1): void => {
    if (disabled) return;
    const base = value ?? min ?? 0;
    const next = clampAndRound(
      base + deltaMultiplier * resolvedStep,
      precision,
      allowArbitraryStep,
      min,
      max,
    );
    onChange(next);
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
            onClick={() => nudge(-1)}
            style={stepperStyle}
          >
            −
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-label="增加数值"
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
