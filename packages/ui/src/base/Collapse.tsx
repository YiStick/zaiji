/** @file 可折叠面板 Collapse 与手风琴分组 Accordion 原语。 */
import { useState, type ReactNode } from "react";
import { UiIcon } from "../icons/UiIcon.tsx";

/** Collapse 单个折叠面板属性。 */
export interface CollapseProps {
  /** 面板标题。 */
  readonly title: ReactNode;
  /** 右侧辅助摘要。 */
  readonly extra?: ReactNode;
  /** 受控展开态（省略则走内部非受控 defaultOpen）。 */
  readonly open?: boolean;
  /** 非受控初始展开态，默认 false。 */
  readonly defaultOpen?: boolean;
  /** 展开切换回调。 */
  readonly onOpenChange?: (next: boolean) => void;
  /** 折叠正文。 */
  readonly children: ReactNode;
}

/** 渲染单个无障碍折叠面板。 */
export function Collapse({
  title,
  extra,
  open,
  defaultOpen = false,
  onOpenChange,
  children,
}: CollapseProps) {
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const isOpen = open ?? internalOpen;

  const toggle = (): void => {
    const next = !isOpen;
    if (open === undefined) setInternalOpen(next);
    onOpenChange?.(next);
  };

  return (
    <div
      style={{
        borderRadius: "var(--z-radius-recessed)",
        border: "1px solid var(--z-border-subtle)",
        background: "var(--z-bg-surface)",
        overflow: "hidden",
      }}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={toggle}
        className="z-focusable"
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "10px 14px",
          border: 0,
          background: "transparent",
          color: "var(--z-text-1)",
          fontSize: "var(--z-type-group)",
          fontWeight: 600,
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <span
            className="z-collapse-chevron"
            data-open={isOpen ? "true" : "false"}
          >
            <UiIcon name="chevron-down" size="xs" />
          </span>
          <span>{title}</span>
        </span>
        {extra && (
          <span
            style={{
              fontSize: "var(--z-type-meta)",
              fontWeight: 400,
              color: "var(--z-text-3)",
            }}
          >
            {extra}
          </span>
        )}
      </button>
      <div
        className="z-collapse-region"
        data-open={isOpen ? "true" : "false"}
        aria-hidden={!isOpen}
      >
        <div className="z-collapse-inner">
          <div
            style={{
              padding: "10px 14px 12px",
              borderTop: "1px solid var(--z-border-subtle)",
            }}
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}

/** 手风琴单项定义。 */
export interface AccordionItem {
  readonly id: string;
  readonly title: ReactNode;
  readonly extra?: ReactNode;
  readonly content: ReactNode;
}

/** Accordion 组件属性。 */
export interface AccordionProps {
  readonly items: readonly AccordionItem[];
  /** 是否仅允许同时展开一项，默认 true。 */
  readonly single?: boolean;
  /** 默认展开项 ID 列表。 */
  readonly defaultOpenIds?: readonly string[];
}

/** 渲染支持互斥单开或多开的手风琴列表。 */
export function Accordion({
  items,
  single = true,
  defaultOpenIds = [],
}: AccordionProps) {
  const [openIds, setOpenIds] = useState<readonly string[]>(defaultOpenIds);

  const handleToggle = (id: string, next: boolean): void => {
    if (single) {
      setOpenIds(next ? [id] : []);
    } else {
      setOpenIds((prev) =>
        next ? [...prev, id] : prev.filter((item) => item !== id),
      );
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {items.map((item) => (
        <Collapse
          key={item.id}
          title={item.title}
          extra={item.extra}
          open={openIds.includes(item.id)}
          onOpenChange={(next) => handleToggle(item.id, next)}
        >
          {item.content}
        </Collapse>
      ))}
    </div>
  );
}
