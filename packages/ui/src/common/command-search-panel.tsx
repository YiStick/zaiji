/** @file CommandSearch 分类芯片、关键词高亮与全键盘导航结果面板。 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { FilterChip } from "../base/Badge.tsx";
import { Kbd } from "../base/Kbd.tsx";
import { CommandSearchRow } from "./command-search-row.tsx";
import {
  filterCommandSearchItems,
  type CommandSearchItem,
} from "./command-search-utils.ts";
import { SearchBar } from "./SearchAndPagination.tsx";

export {
  filterCommandSearchItems,
  splitHighlightSegments,
  type CommandSearchItem,
} from "./command-search-utils.ts";

const FOOTER_STYLE: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 8,
  paddingTop: 6,
  borderTop: "1px solid var(--z-border-subtle)",
  fontSize: 11,
  color: "var(--z-text-3)",
};

/** CommandSearchPanel 内部结果面板属性。 */
export interface CommandSearchPanelProps {
  readonly items: readonly CommandSearchItem[];
  readonly onSelect: (item: CommandSearchItem) => void;
  readonly onRequestClose?: () => void;
  readonly placeholder?: string;
  readonly autoFocus?: boolean;
  readonly maxResults?: number;
}

/** 渲染带分类芯片、关键词高亮与上下方向键选择的检索面板。 */
export function CommandSearchPanel({
  items,
  onSelect,
  onRequestClose,
  placeholder = "输入组件名、中文功能或路由路径检索…",
  autoFocus = false,
  maxResults = 36,
}: CommandSearchPanelProps) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState("全部");
  const [activeIndex, setActiveIndex] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const queryRef = useRef(query);
  queryRef.current = query;
  const closeRef = useRef(onRequestClose);
  closeRef.current = onRequestClose;
  const hasCloseHandler = Boolean(onRequestClose);

  const groups = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) if (item.group) set.add(item.group);
    return ["全部", ...set];
  }, [items]);

  const filtered = useMemo(
    () => filterCommandSearchItems(items, query, group, maxResults),
    [items, query, group, maxResults],
  );
  const safeActive =
    filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    if (autoFocus) wrapRef.current?.querySelector("input")?.focus();
  }, [autoFocus]);

  useEffect(() => {
    if (!hasCloseHandler || typeof document === "undefined") return undefined;
    const onGlobalKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      e.stopPropagation();
      if (queryRef.current) {
        setQuery("");
        setActiveIndex(0);
      } else {
        closeRef.current?.();
      }
    };
    document.addEventListener("keydown", onGlobalKey);
    return () => document.removeEventListener("keydown", onGlobalKey);
  }, [hasCloseHandler]);

  return (
    <div
      ref={wrapRef}
      style={{ display: "flex", flexDirection: "column", gap: 10 }}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown" && filtered.length > 0) {
          e.preventDefault();
          setActiveIndex((i) => (i + 1) % filtered.length);
        } else if (e.key === "ArrowUp" && filtered.length > 0) {
          e.preventDefault();
          setActiveIndex((i) => (i - 1 + filtered.length) % filtered.length);
        } else if (e.key === "Enter" && safeActive >= 0) {
          const picked = filtered[safeActive];
          if (picked) {
            e.preventDefault();
            onSelect(picked);
          }
        } else if (e.key === "Escape" && !query && onRequestClose) {
          e.preventDefault();
          e.stopPropagation();
          onRequestClose();
        }
      }}
    >
      <SearchBar
        value={query}
        onChange={(next) => {
          setQuery(next);
          setActiveIndex(0);
        }}
        placeholder={placeholder}
        ariaLabel="全局组件与路由搜索输入"
      />

      {groups.length > 2 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {groups.map((g) => (
            <FilterChip
              key={g}
              active={group === g}
              onToggle={() => {
                setGroup(g);
                setActiveIndex(0);
              }}
            >
              {g}
            </FilterChip>
          ))}
        </div>
      )}

      <div
        role="listbox"
        aria-label="搜索匹配结果"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 4,
          maxHeight: 300,
          overflowY: "auto",
        }}
      >
        {filtered.length === 0 ? (
          <div
            style={{
              padding: "20px 12px",
              textAlign: "center",
              fontSize: "var(--z-type-meta)",
              color: "var(--z-text-3)",
            }}
          >
            未找到与「{query}」匹配的结果
          </div>
        ) : (
          filtered.map((item, idx) => (
            <CommandSearchRow
              key={item.id}
              item={item}
              query={query}
              active={idx === safeActive}
              onHover={() => setActiveIndex(idx)}
              onSelect={() => onSelect(item)}
            />
          ))
        )}
      </div>

      <div style={FOOTER_STYLE}>
        <span className="z-num">共匹配 {filtered.length} 项</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Kbd keys={["↑", "↓"]} /> 切换
          <Kbd keys={["Enter"]} /> 跳转
          {onRequestClose && (
            <>
              <Kbd keys={["Esc"]} /> 关闭
            </>
          )}
        </span>
      </div>
    </div>
  );
}
