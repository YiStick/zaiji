/** @file 色彩基因与色板检视色块原语（支持激活勾选态与一键复制）。 */

/** ColorSwatch 组件属性。 */
export interface ColorSwatchProps {
  /** 展示的色值（如 '#3B5CCC'）。 */
  readonly color: string;
  /** 可选色块名称。 */
  readonly label?: string;
  /** 是否处于当前选中激活态。 */
  readonly selected?: boolean;
  /** 点击选中或复制回调。 */
  readonly onClick?: () => void;
  /** 尺寸，默认 28px。 */
  readonly size?: number;
}

/**
 * 渲染带边框对比保护与选中指示环的色块原语。
 * @param props 颜色、名称与点击回调。
 * @returns 色块节点。
 */
export function ColorSwatch({
  color,
  label,
  selected = false,
  onClick,
  size = 28,
}: ColorSwatchProps) {
  return (
    <button
      type="button"
      aria-label={label ? `${label} (${color})` : color}
      aria-pressed={selected}
      onClick={onClick}
      className="z-focusable"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        minWidth: 0,
        maxWidth: "100%",
        padding: label ? "4px 6px 4px 4px" : 2,
        borderRadius: "var(--z-radius-ctrl)",
        border: `1.5px solid ${selected ? "var(--z-brand-primary)" : "var(--z-border-default)"}`,
        background: selected ? "var(--z-brand-soft-bg)" : "var(--z-bg-surface)",
        color: "var(--z-text-1)",
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: size,
          height: size,
          borderRadius: "calc(var(--z-radius-ctrl) - 3px)",
          background: color,
          border: "1px solid rgb(0 0 0 / 12%)",
          flexShrink: 0,
        }}
      />
      {label && (
        <span style={{ minWidth: 0, textAlign: "left", lineHeight: 1.2 }}>
          <span
            style={{
              display: "block",
              fontSize: 12,
              fontWeight: 600,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </span>
          <span
            style={{
              display: "block",
              fontSize: 10.5,
              fontFamily: "var(--z-font-mono)",
              color: "var(--z-text-3)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {color}
          </span>
        </span>
      )}
    </button>
  );
}
