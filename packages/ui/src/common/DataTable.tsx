/** @file 支持列排序、数值右对齐与批量勾选的通用数据表格 DataTable。 */
import type { ReactNode } from "react";
import { Checkbox } from "../base/Checkbox.tsx";
import { UiIcon } from "../icons/UiIcon.tsx";
import { ScrollTableBox } from "../layout/ScrollTableBox.tsx";

/** 表格列定义契约。 */
export interface DataTableColumn<Row> {
  readonly key: string;
  readonly header: ReactNode;
  readonly render: (row: Row) => ReactNode;
  /** 对齐方向（数值列强制推荐 'right' 自动开启等宽数字）。 */
  readonly align?: "left" | "center" | "right";
  /** 是否允许点击表头排序。 */
  readonly sortable?: boolean;
  readonly width?: number | string;
}

/** 表格排序状态。 */
export interface TableSortState {
  readonly key: string;
  readonly direction: "asc" | "desc";
}

/** DataTable 组件属性。 */
export interface DataTableProps<Row> {
  readonly columns: readonly DataTableColumn<Row>[];
  readonly rows: readonly Row[];
  readonly getRowKey: (row: Row) => string;
  readonly sort?: TableSortState | null;
  readonly onSortChange?: (next: TableSortState) => void;
  /** 可选多选已勾选项 ID 集合。 */
  readonly selectedKeys?: ReadonlySet<string>;
  readonly onSelectionChange?: (nextKeys: Set<string>) => void;
  readonly onRowClick?: (row: Row) => void;
  readonly emptyNode?: ReactNode;
  readonly ariaLabel?: string;
}

/** 渲染内嵌于 ScrollTableBox 的无障碍数据表。 */
export function DataTable<Row>({
  columns,
  rows,
  getRowKey,
  sort,
  onSortChange,
  selectedKeys,
  onSelectionChange,
  onRowClick,
  emptyNode = "暂无符合条件的数据",
  ariaLabel = "数据列表",
}: DataTableProps<Row>) {
  const selectable = Boolean(selectedKeys && onSelectionChange);
  const allKeys = rows.map(getRowKey);
  const allChecked =
    selectable &&
    allKeys.length > 0 &&
    allKeys.every((k) => selectedKeys!.has(k));
  const someChecked =
    selectable && !allChecked && allKeys.some((k) => selectedKeys!.has(k));

  const toggleAll = (checked: boolean): void => {
    if (!onSelectionChange || !selectedKeys) return;
    const next = new Set(selectedKeys);
    for (const k of allKeys) {
      if (checked) next.add(k);
      else next.delete(k);
    }
    onSelectionChange(next);
  };

  const toggleOne = (key: string, checked: boolean): void => {
    if (!onSelectionChange || !selectedKeys) return;
    const next = new Set(selectedKeys);
    if (checked) next.add(key);
    else next.delete(key);
    onSelectionChange(next);
  };

  return (
    <ScrollTableBox ariaLabel={ariaLabel}>
      <table className="z-table">
        <thead>
          <tr>
            {selectable && (
              <th className="z-table-th z-table-check-cell">
                <Checkbox
                  checked={allChecked}
                  indeterminate={someChecked}
                  ariaLabel="全选当前页行"
                  onChange={toggleAll}
                />
              </th>
            )}
            {columns.map((col) => {
              const isSorted = sort?.key === col.key;
              const ariaSort = isSorted
                ? sort.direction === "asc"
                  ? "ascending"
                  : "descending"
                : col.sortable
                  ? "none"
                  : undefined;
              return (
                <th
                  key={col.key}
                  aria-sort={ariaSort}
                  className="z-table-th"
                  style={{ textAlign: col.align ?? "left", width: col.width }}
                >
                  {col.sortable && onSortChange ? (
                    <button
                      type="button"
                      onClick={() =>
                        onSortChange({
                          key: col.key,
                          direction:
                            isSorted && sort.direction === "asc"
                              ? "desc"
                              : "asc",
                        })
                      }
                      className="z-focusable"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        border: 0,
                        padding: 0,
                        background: "transparent",
                        color: "inherit",
                        fontWeight: "inherit",
                        cursor: "pointer",
                      }}
                    >
                      <span>{col.header}</span>
                      <UiIcon name="sort" size="xs" />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length + (selectable ? 1 : 0)}
                className="z-table-td"
                style={{
                  textAlign: "center",
                  padding: "28px 16px",
                  color: "var(--z-text-3)",
                }}
              >
                {emptyNode}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const key = getRowKey(row);
              const selected = selectedKeys?.has(key) ?? false;
              return (
                <tr
                  key={key}
                  data-selected={selected || undefined}
                  onClick={() => onRowClick?.(row)}
                  className="z-table-row"
                  style={onRowClick ? { cursor: "pointer" } : undefined}
                >
                  {selectable && (
                    <td
                      className="z-table-td z-table-check-cell"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        checked={selected}
                        ariaLabel={`选择行 ${key}`}
                        onChange={(checked) => toggleOne(key, checked)}
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={
                        col.align === "right"
                          ? "z-table-td z-num"
                          : "z-table-td"
                      }
                      style={{ textAlign: col.align ?? "left" }}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </ScrollTableBox>
  );
}
