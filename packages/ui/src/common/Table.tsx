/** @file 语义表格原语族 Table / TableHead / TableBody / TableRow / TableHeaderCell / TableCell。 */
import type {
  HTMLAttributes,
  ReactNode,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from "react";
import { ScrollTableBox } from "../layout/ScrollTableBox.tsx";

/** 单元格水平对齐方向。 */
export type TableCellAlign = "left" | "center" | "right";

/** Table 语义表根组件属性。 */
export interface TableProps extends TableHTMLAttributes<HTMLTableElement> {
  /** 表格无障碍说明（同步透传给外层滚动容器与 table）。 */
  readonly ariaLabel?: string;
  /** 是否内置 ScrollTableBox 横向滚动容器，默认 true。 */
  readonly scrollable?: boolean;
  /** 是否开启表头吸顶，默认 false。 */
  readonly stickyHeader?: boolean;
  /** 外层滚动容器附加类名。 */
  readonly containerClassName?: string;
  readonly children: ReactNode;
}

/** TableHead 表头区块属性。 */
export type TableHeadProps = HTMLAttributes<HTMLTableSectionElement>;

/** TableBody 表体区块属性。 */
export type TableBodyProps = HTMLAttributes<HTMLTableSectionElement>;

/** TableRow 表格行属性。 */
export interface TableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  /** 是否处于选中高亮态。 */
  readonly selected?: boolean;
  /** 是否显示可点击指针。 */
  readonly interactive?: boolean;
}

/** TableHeaderCell 表头单元格属性。 */
export interface TableHeaderCellProps extends ThHTMLAttributes<HTMLTableCellElement> {
  /** 对齐方向。 */
  readonly align?: TableCellAlign;
  /** 是否开启等宽数字排版。 */
  readonly numeric?: boolean;
}

/** TableCell 数据单元格属性。 */
export interface TableCellProps extends TdHTMLAttributes<HTMLTableCellElement> {
  /** 对齐方向。 */
  readonly align?: TableCellAlign;
  /** 是否开启等宽数字排版。 */
  readonly numeric?: boolean;
}

/** 渲染遵循 .z-table 视觉契约的语义表格容器，供矩阵表与自定义结构表复用。 */
export function Table({
  ariaLabel,
  scrollable = true,
  stickyHeader = false,
  className,
  containerClassName,
  children,
  ...rest
}: TableProps) {
  const tableClass = [
    "z-table",
    stickyHeader ? "z-table-sticky" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const tableNode = (
    <table
      aria-label={ariaLabel ?? rest["aria-label"]}
      className={tableClass}
      {...rest}
    >
      {children}
    </table>
  );

  if (!scrollable) return tableNode;
  return (
    <ScrollTableBox ariaLabel={ariaLabel} className={containerClassName}>
      {tableNode}
    </ScrollTableBox>
  );
}

/** 语义表头容器 thead。 */
export function TableHead({ children, ...rest }: TableHeadProps) {
  return <thead {...rest}>{children}</thead>;
}

/** 语义表体容器 tbody。 */
export function TableBody({ children, ...rest }: TableBodyProps) {
  return <tbody {...rest}>{children}</tbody>;
}

/** 语义表格行 tr，支持选中态与可交互指针。 */
export function TableRow({
  selected,
  interactive,
  className,
  style,
  children,
  ...rest
}: TableRowProps) {
  const mergedClass = className ? `z-table-row ${className}` : "z-table-row";
  return (
    <tr
      data-selected={selected || undefined}
      className={mergedClass}
      style={interactive ? { cursor: "pointer", ...style } : style}
      {...rest}
    >
      {children}
    </tr>
  );
}

/** 语义表头单元格 th，支持 col/row 作用域与等宽数字。 */
export function TableHeaderCell({
  align,
  numeric = false,
  className,
  style,
  children,
  ...rest
}: TableHeaderCellProps) {
  const mergedClass = ["z-table-th", numeric ? "z-num" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <th
      className={mergedClass}
      style={align ? { textAlign: align, ...style } : style}
      {...rest}
    >
      {children}
    </th>
  );
}

/** 语义数据单元格 td，支持对齐与等宽数字。 */
export function TableCell({
  align,
  numeric = false,
  className,
  style,
  children,
  ...rest
}: TableCellProps) {
  const mergedClass = ["z-table-td", numeric ? "z-num" : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <td
      className={mergedClass}
      style={align ? { textAlign: align, ...style } : style}
      {...rest}
    >
      {children}
    </td>
  );
}
