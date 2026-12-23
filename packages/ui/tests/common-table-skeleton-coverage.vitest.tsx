/** @file 补齐 @zaiji/ui 数据表格空态/勾选/行点击与排序列表拖拽单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Breadcrumb,
  DataTable,
  SortableList,
  type TableSortState,
} from "../src/index.ts";

describe("@zaiji/ui 表格空态/行点击与排序列表拖拽覆盖", () => {
  it("覆盖 Breadcrumb、DataTable 空态/行点击/全选反选与 SortableList 拖拽", () => {
    const onRowClick = vi.fn();

    function TableSortHarness() {
      const [sort, setSort] = useState<TableSortState>({
        key: "v",
        direction: "asc",
      });
      const [sel, setSel] = useState<Set<string>>(() => new Set(["k1", "k2"]));
      const [items, setItems] = useState(["甲", "乙", "丙"]);

      return (
        <div>
          <Breadcrumb
            items={[
              { id: "b1", label: "首页", onClick: () => undefined },
              { id: "b2", label: "无点击中间级" },
              { id: "b3", label: "当前页" },
            ]}
          />
          <DataTable
            rows={[]}
            getRowKey={() => "x"}
            columns={[{ key: "v", header: "列", render: () => null }]}
          />
          <DataTable
            rows={[
              { id: "k1", v: 10 },
              { id: "k2", v: 20 },
            ]}
            getRowKey={(r) => r.id}
            sort={sort}
            onSortChange={setSort}
            selectedKeys={sel}
            onSelectionChange={setSel}
            onRowClick={onRowClick}
            columns={[
              {
                key: "v",
                header: "数值",
                align: "right",
                sortable: true,
                render: (r) => r.v,
              },
              {
                key: "s",
                header: "静态列",
                sortable: false,
                render: (r) => r.id,
              },
            ]}
          />
          <SortableList
            items={items}
            getKey={(x) => x}
            onReorder={setItems}
            renderItem={(x) => <span>{x}</span>}
          />
        </div>
      );
    }

    render(<TableSortHarness />);
    fireEvent.click(screen.getByRole("button", { name: /数值/ }));
    fireEvent.click(screen.getByLabelText("全选当前页行"));
    fireEvent.click(screen.getByLabelText("选择行 k1"));
    fireEvent.click(screen.getByLabelText("选择行 k1"));
    fireEvent.click(screen.getByText("k1"));
    expect(onRowClick).toHaveBeenCalled();

    const list = screen.getByRole("list", { name: "可排序列表" });
    const listItems = list.querySelectorAll("li");
    listItems.forEach((li, index) => {
      li.getBoundingClientRect = () =>
        ({
          left: 0,
          right: 240,
          top: index * 48,
          bottom: index * 48 + 40,
          width: 240,
          height: 40,
          x: 0,
          y: index * 48,
          toJSON: () => ({}),
        }) as DOMRect;
    });
    const firstHandle = listItems[0]!.querySelector('[data-sort-handle="甲"]')!;
    fireEvent.pointerDown(firstHandle, {
      button: 0,
      pointerId: 1,
      clientX: 20,
      clientY: 20,
    });
    fireEvent.pointerMove(window, {
      pointerId: 1,
      clientX: 20,
      clientY: 112,
    });
    fireEvent.pointerUp(window, {
      pointerId: 1,
      clientX: 20,
      clientY: 112,
    });
    expect(
      Array.from(list.querySelectorAll("li")).map((el) =>
        el.getAttribute("data-sort-id"),
      ),
    ).toEqual(["乙", "丙", "甲"]);
  });
});
