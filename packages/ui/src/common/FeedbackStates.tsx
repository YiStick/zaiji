/** @file 异步视图三段式空状态 EmptyState 与错误恢复状态 ErrorState。 */
import type { ReactNode } from "react";
import { Button } from "../base/Button.tsx";
import { Card } from "../base/Card.tsx";
import { UiIcon, type UiIconName } from "../icons/UiIcon.tsx";

/** EmptyState 三段式空状态属性（发生了什么 + 当前影响 + 明确行动按钮）。 */
export interface EmptyStateProps {
  /** 顶部图标名称，默认 'folder'。 */
  readonly icon?: UiIconName;
  /** 第一段：当前发生了什么（如「尚未读取角色快照」）。 */
  readonly title: ReactNode;
  /** 第二段：对用户当前操作的影响说明。 */
  readonly description: ReactNode;
  /** 第三段：主恢复或引导动作按钮文案。 */
  readonly actionLabel?: string;
  /** 主动作回调。 */
  readonly onAction?: () => void;
  /** 次要辅助操作槽位。 */
  readonly secondaryAction?: ReactNode;
}

/** 渲染诚实温和的三段式空状态卡片。 */
export function EmptyState({
  icon = "folder",
  title,
  description,
  actionLabel,
  onAction,
  secondaryAction,
}: EmptyStateProps) {
  return (
    <Card
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 10,
        padding: "32px 24px",
      }}
    >
      <span
        style={{
          width: 44,
          height: 44,
          borderRadius: 999,
          display: "grid",
          placeItems: "center",
          background: "var(--z-brand-soft-bg)",
          color: "var(--z-brand-primary)",
        }}
      >
        <UiIcon name={icon} size="lg" />
      </span>
      <h3
        style={{ margin: 0, fontSize: "var(--z-type-card)", fontWeight: 600 }}
      >
        {title}
      </h3>
      <p
        style={{
          margin: 0,
          maxWidth: "48ch",
          fontSize: "var(--z-type-body)",
          color: "var(--z-text-2)",
        }}
      >
        {description}
      </p>
      {(actionLabel || secondaryAction) && (
        <div
          style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 4 }}
        >
          {actionLabel && onAction && (
            <Button variant="primary" onClick={onAction}>
              {actionLabel}
            </Button>
          )}
          {secondaryAction}
        </div>
      )}
    </Card>
  );
}

/** ErrorState 异常与就地重试卡片属性。 */
export interface ErrorStateProps {
  /** 人类可读异常标题（禁用裸露技术错误码）。 */
  readonly title: ReactNode;
  /** 当前影响与排查建议。 */
  readonly description: ReactNode;
  /** 就地重试回调。 */
  readonly onRetry?: () => void;
  readonly retryLabel?: string;
  /** 可选折叠技术摘要（供用户复制反馈）。 */
  readonly diagnosticDetail?: string;
}

/** 渲染带就地重试入口与可选诊断摘要的错误恢复视图。 */
export function ErrorState({
  title,
  description,
  onRetry,
  retryLabel = "重新尝试",
  diagnosticDetail,
}: ErrorStateProps) {
  return (
    <Card
      role="alert"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        textAlign: "center",
        gap: 10,
        padding: "28px 24px",
        borderColor: "var(--z-danger-bd)",
      }}
    >
      <span
        style={{
          width: 42,
          height: 42,
          borderRadius: 999,
          display: "grid",
          placeItems: "center",
          background: "var(--z-danger-bg)",
          color: "var(--z-danger-fg)",
        }}
      >
        <UiIcon name="warning" size="lg" />
      </span>
      <h3
        style={{ margin: 0, fontSize: "var(--z-type-card)", fontWeight: 600 }}
      >
        {title}
      </h3>
      <p
        style={{
          margin: 0,
          maxWidth: "52ch",
          fontSize: "var(--z-type-body)",
          color: "var(--z-text-2)",
        }}
      >
        {description}
      </p>
      {diagnosticDetail && (
        <code
          style={{
            padding: "4px 10px",
            borderRadius: "var(--z-radius-ctrl)",
            background: "var(--z-bg-recessed)",
            fontFamily: "var(--z-font-mono)",
            fontSize: 11,
            color: "var(--z-text-3)",
          }}
        >
          {diagnosticDetail}
        </code>
      )}
      {onRetry && (
        <div style={{ marginTop: 4 }}>
          <Button
            variant="primary"
            leadingIcon={<UiIcon name="refresh" size="xs" />}
            onClick={onRetry}
          >
            {retryLabel}
          </Button>
        </div>
      )}
    </Card>
  );
}
