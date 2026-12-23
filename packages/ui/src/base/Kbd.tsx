/** @file 等宽键盘快捷键键帽展示原语（如 Ctrl + K）。 */

/** Kbd 组件属性。 */
export interface KbdProps {
  /** 组合按键字符串列表（如 ['Ctrl', 'K']）或单个键名。 */
  readonly keys: string | readonly string[];
  /** 附加类名。 */
  readonly className?: string;
}

/**
 * 渲染紧凑等宽快捷键提示键帽。
 * @param props 键名列表。
 * @returns 键帽组。
 */
export function Kbd({ keys, className }: KbdProps) {
  const list = typeof keys === "string" ? [keys] : keys;
  return (
    <span
      className={className}
      style={{ display: "inline-flex", alignItems: "center", gap: 3 }}
    >
      {list.map((keyLabel, idx) => (
        <span
          key={`${keyLabel}-${idx}`}
          style={{ display: "inline-flex", alignItems: "center", gap: 3 }}
        >
          {idx > 0 && (
            <span
              aria-hidden="true"
              style={{ fontSize: 10, color: "var(--z-text-3)" }}
            >
              +
            </span>
          )}
          <kbd className="z-kbd">{keyLabel}</kbd>
        </span>
      ))}
    </span>
  );
}
