/** @file 带快捷键提示与一键清空的 SearchBar 及列表分页器 ListPagination。 */
import { Button } from "../base/Button.tsx";
import { ChoiceMenu } from "../base/ChoiceMenu.tsx";
import { IconButton } from "../base/IconButton.tsx";
import { Input } from "../base/Input.tsx";
import { Kbd } from "../base/Kbd.tsx";
import { UiIcon } from "../icons/UiIcon.tsx";

/** SearchBar 组件属性。 */
export interface SearchBarProps {
  readonly value: string;
  readonly onChange: (next: string) => void;
  readonly placeholder?: string;
  /** 可选右侧快捷键键帽提示（如 ['Ctrl', 'K']）。 */
  readonly shortcutKeys?: readonly string[];
  readonly ariaLabel?: string;
  readonly className?: string;
}

/** 渲染带前置放大镜、非空一键清除与快捷键提示的检索栏。 */
export function SearchBar({
  value,
  onChange,
  placeholder = "输入关键词搜索…",
  shortcutKeys,
  ariaLabel = "关键词搜索",
  className,
}: SearchBarProps) {
  return (
    <Input
      type="search"
      aria-label={ariaLabel}
      value={value}
      placeholder={placeholder}
      className={className}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && value) {
          e.preventDefault();
          e.stopPropagation();
          onChange("");
        }
      }}
      leading={<UiIcon name="search" size="sm" />}
      trailing={
        value ? (
          <IconButton
            label="清空搜索词"
            icon="close"
            size="sm"
            onClick={() => onChange("")}
          />
        ) : shortcutKeys ? (
          <Kbd keys={shortcutKeys} />
        ) : undefined
      }
    />
  );
}

/** ListPagination 分页控制栏属性。 */
export interface ListPaginationProps {
  /** 当前页码（1 起始）。 */
  readonly page: number;
  /** 每页条数。 */
  readonly pageSize: number;
  /** 总记录条数。 */
  readonly total: number;
  /** 页码切换回调。 */
  readonly onPageChange: (nextPage: number) => void;
  /** 可选每页条数选项列表（如 [8, 9, 12]）。 */
  readonly pageSizeOptions?: readonly number[];
  /** 修改每页条数回调。 */
  readonly onPageSizeChange?: (nextSize: number) => void;
  /** 仅有一页且未超出单页容量时自动隐藏整条分页栏，默认 false。 */
  readonly hideOnSinglePage?: boolean;
  /** 附加外层容器类名。 */
  readonly className?: string;
}

/** 渲染带等宽总计、可选每页条数选择与上下翻页边界保护的分页栏。 */
export function ListPagination({
  page,
  pageSize,
  total,
  onPageChange,
  pageSizeOptions,
  onPageSizeChange,
  hideOnSinglePage = false,
  className,
}: ListPaginationProps) {
  const safeSize = Math.max(1, pageSize);
  if (hideOnSinglePage && total <= safeSize) return null;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const cur = Math.max(1, Math.min(totalPages, page));

  return (
    <nav
      aria-label="分页导航"
      className={className}
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        fontSize: "var(--z-type-meta)",
        color: "var(--z-text-2)",
      }}
    >
      <span className="z-num">
        共{" "}
        <strong style={{ color: "var(--z-text-1)" }}>
          {total.toLocaleString("en-US")}
        </strong>{" "}
        条 · 第 {cur} / {totalPages} 页
      </span>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        {pageSizeOptions && pageSizeOptions.length > 0 && onPageSizeChange && (
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span>每页</span>
            <ChoiceMenu
              size="sm"
              ariaLabel="每页显示条数"
              value={String(safeSize)}
              options={pageSizeOptions.map((opt) => ({
                value: String(opt),
                label: `${opt} 项`,
              }))}
              onChange={(next) => {
                const parsed = Number(next);
                if (Number.isFinite(parsed) && parsed > 0) {
                  onPageSizeChange(parsed);
                }
              }}
            />
          </div>
        )}
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Button
            size="sm"
            variant="secondary"
            disabled={cur <= 1}
            onClick={() => onPageChange(cur - 1)}
          >
            上一页
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={cur >= totalPages}
            onClick={() => onPageChange(cur + 1)}
          >
            下一页
          </Button>
        </div>
      </div>
    </nav>
  );
}
