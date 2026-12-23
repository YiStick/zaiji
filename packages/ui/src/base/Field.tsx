/** @file 表单字段包装原语：统一上标签、右侧必填星号与底部 13px 帮助/错误文案。 */
import type { ReactNode } from "react";

/** Field 组件属性。 */
export interface FieldProps {
  /** 关联内部输入控件的唯一 DOM ID。 */
  readonly htmlFor?: string;
  /** 字段主标题。 */
  readonly label: ReactNode;
  /** 标签右侧副信息槽位（如当前范围提示）。 */
  readonly extra?: ReactNode;
  /** 是否必填（在标签右侧显示语义星标）。 */
  readonly required?: boolean;
  /** 常规帮助说明文案（13px）。 */
  readonly helpText?: ReactNode;
  /** 校验失败错误文案（有值时优先覆盖 helpText 并以危险色播报）。 */
  readonly errorText?: ReactNode;
  /** 附加类名。 */
  readonly className?: string;
  /** 内部表单控件节点。 */
  readonly children: ReactNode;
}

/**
 * 渲染遵循「首次 onBlur 报错 → onChange 消错」布局契约的表单字段容器。
 * @param props 标签、必填标记、错误说明与控件子节点。
 * @returns 字段容器。
 */
export function Field({
  htmlFor,
  label,
  extra,
  required = false,
  helpText,
  errorText,
  className,
  children,
}: FieldProps) {
  return (
    <div
      className={className ? `z-field ${className}` : "z-field"}
      style={{ display: "flex", flexDirection: "column", gap: 6 }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          fontSize: "var(--z-type-control)",
          fontWeight: 500,
          color: "var(--z-text-1)",
        }}
      >
        <label
          htmlFor={htmlFor}
          style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
        >
          <span>{label}</span>
          {required && (
            <span
              aria-hidden="true"
              style={{ color: "var(--z-danger-fg)", fontWeight: 700 }}
            >
              *
            </span>
          )}
        </label>
        {extra && (
          <span
            style={{ fontSize: "var(--z-type-meta)", color: "var(--z-text-3)" }}
          >
            {extra}
          </span>
        )}
      </div>

      {children}

      {errorText ? (
        <div
          role="alert"
          style={{
            fontSize: "var(--z-type-help)",
            lineHeight: 1.5,
            color: "var(--z-danger-fg)",
          }}
        >
          {errorText}
        </div>
      ) : helpText ? (
        <div
          style={{
            fontSize: "var(--z-type-help)",
            lineHeight: 1.5,
            color: "var(--z-text-3)",
          }}
        >
          {helpText}
        </div>
      ) : null}
    </div>
  );
}
