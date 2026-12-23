/** @file 顶栏层级路径面包屑 Breadcrumb。 */
import type { ReactNode } from "react";

/** Breadcrumb 单级路径节点。 */
export interface BreadcrumbItem {
  readonly id: string;
  readonly label: ReactNode;
  readonly onClick?: () => void;
}

/** Breadcrumb 组件属性。 */
export interface BreadcrumbProps {
  readonly items: readonly BreadcrumbItem[];
}

/** 渲染顶栏层级面包屑。 */
export function Breadcrumb({ items }: BreadcrumbProps) {
  return (
    <nav aria-label="面包屑导航">
      <ol
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          listStyle: "none",
          margin: 0,
          padding: 0,
          fontSize: "var(--z-type-meta)",
        }}
      >
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li
              key={item.id}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              {idx > 0 && (
                <span aria-hidden="true" style={{ color: "var(--z-text-3)" }}>
                  /
                </span>
              )}
              {!isLast && item.onClick ? (
                <button
                  type="button"
                  onClick={item.onClick}
                  className="z-focusable"
                  style={{
                    border: 0,
                    padding: 0,
                    background: "transparent",
                    color: "var(--z-text-2)",
                    cursor: "pointer",
                    fontSize: "inherit",
                  }}
                >
                  {item.label}
                </button>
              ) : (
                <span
                  aria-current={isLast ? "page" : undefined}
                  style={{
                    color: isLast ? "var(--z-text-1)" : "var(--z-text-2)",
                    fontWeight: isLast ? 600 : 400,
                  }}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
