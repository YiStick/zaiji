/** @file CommandSearch 单行高亮候选条目组件。 */
import type { CSSProperties } from "react";
import { Badge } from "../base/Badge.tsx";
import { Kbd } from "../base/Kbd.tsx";
import { UiIcon } from "../icons/UiIcon.tsx";
import {
  splitHighlightSegments,
  type CommandSearchItem,
} from "./command-search-utils.ts";

const MARK_STYLE: CSSProperties = {
  background: "var(--z-brand-soft-bg)",
  color: "var(--z-brand-primary)",
  borderRadius: 3,
  padding: "0 2px",
};

const SUBTITLE_STYLE: CSSProperties = {
  fontSize: 11.5,
  color: "var(--z-text-2)",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

export interface CommandSearchRowProps {
  readonly item: CommandSearchItem;
  readonly query: string;
  readonly active: boolean;
  readonly onHover: () => void;
  readonly onSelect: () => void;
}

/** 渲染单条带安全关键词高亮与所属分组徽章的搜索候选项。 */
export function CommandSearchRow({
  item,
  query,
  active,
  onHover,
  onSelect,
}: CommandSearchRowProps) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      onMouseEnter={onHover}
      onClick={onSelect}
      className="z-focusable"
      style={{
        width: "100%",
        padding: "8px 10px",
        borderRadius: "var(--z-radius-recessed)",
        border: active
          ? "1px solid var(--z-brand-soft-border)"
          : "1px solid transparent",
        background: active ? "var(--z-bg-hover)" : "transparent",
        color: "var(--z-text-1)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        textAlign: "left",
        cursor: "pointer",
      }}
    >
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontWeight: 600, fontSize: 13 }}>
          {splitHighlightSegments(item.title, query).map((seg, i) =>
            seg.hit ? (
              <mark key={i} style={MARK_STYLE}>
                {seg.text}
              </mark>
            ) : (
              <span key={i}>{seg.text}</span>
            ),
          )}
        </div>
        {item.subtitle && <div style={SUBTITLE_STYLE}>{item.subtitle}</div>}
      </div>
      <div
        style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}
      >
        {item.group && <Badge tone="neutral">{item.group}</Badge>}
        {item.badge && <Badge tone="brand">{item.badge}</Badge>}
      </div>
    </button>
  );
}

/** 渲染 CommandSearch 模态面板唤起按钮。 */
export function CommandSearchTriggerButton(props: {
  readonly triggerLabel: string;
  readonly shortcutKeys: readonly string[];
  readonly onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={props.onOpen}
      aria-label={props.triggerLabel}
      className="z-focusable"
      style={{
        height: 32,
        padding: "0 10px",
        borderRadius: "var(--z-radius-ctrl)",
        border: "1px solid var(--z-border-default)",
        background: "var(--z-bg-surface)",
        color: "var(--z-text-2)",
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        fontSize: "var(--z-type-control)",
        cursor: "pointer",
        maxWidth: "100%",
      }}
    >
      <UiIcon name="search" size="sm" />
      <span
        style={{
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {props.triggerLabel}
      </span>
      {props.shortcutKeys.length > 0 && <Kbd keys={props.shortcutKeys} />}
    </button>
  );
}
