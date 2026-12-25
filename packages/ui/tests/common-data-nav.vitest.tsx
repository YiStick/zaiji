/** @file 验证 @zaiji/ui 导航、数据表格、四态键值、排序列表与 8px 白静区二维码卡。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Breadcrumb,
  DataTable,
  DirectoryPicker,
  FileDropzone,
  GanttCalendar,
  KeyValueList,
  ListPagination,
  MetricStrip,
  QrCodeCard,
  SearchBar,
  Sidebar,
  SortableList,
  StatusDot,
  StepTracker,
  UiIcon,
  type TableSortState,
} from "../src/index.ts";

describe("@zaiji/ui 导航、数据表格、四态诚实展示与工具复合组件", () => {
  it("KeyValueList 严守四态诚实原则（真实 0 不与未读取/未知/读取失败混淆）", () => {
    render(
      <div>
        <StatusDot tone="success" label="本地归档已就绪" />
        <KeyValueList
          items={[
            { key: "zero", label: "六星胚子", value: 0, state: "ready" },
            { key: "u", label: "结界卡", state: "unread" },
            { key: "unk", label: "斗技分段", state: "unknown" },
            { key: "err", label: "姿度库存", state: "failed" },
          ]}
        />
      </div>,
    );

    expect(screen.getByText("0")).toBeTruthy();
    expect(screen.getByText("未读取")).toBeTruthy();
    expect(screen.getByText("未知")).toBeTruthy();
    expect(screen.getByText("读取失败")).toBeTruthy();

    const { container } = render(
      <KeyValueList
        valueAlign="left"
        items={[
          {
            key: "shortcut",
            label: "Ctrl + B",
            value: "折叠侧边导航",
            numeric: false,
          },
        ]}
      />,
    );
    const dt = container.querySelector("dt") as HTMLElement;
    const dd = container.querySelector("dd") as HTMLElement;
    expect(dt.style.whiteSpace).toBe("nowrap");
    expect(dd.style.textAlign).toBe("left");
  });

  it("DataTable 支持列排序切换与行勾选，QrCodeCard 强制挂载 8px 纯白静区", () => {
    function TableHarness() {
      const [sort, setSort] = useState<TableSortState>({
        key: "speed",
        direction: "desc",
      });
      const [selected, setSelected] = useState<Set<string>>(() => new Set());
      return (
        <DataTable
          rows={[
            { id: "a", suit: "招财猫", speed: 17.56 },
            { id: "b", suit: "火灵", speed: 16.42 },
          ]}
          getRowKey={(r) => r.id}
          sort={sort}
          onSortChange={setSort}
          selectedKeys={selected}
          onSelectionChange={setSelected}
          columns={[
            { key: "suit", header: "御魂套装", render: (r) => r.suit },
            {
              key: "speed",
              header: "速度",
              align: "right",
              sortable: true,
              render: (r) => r.speed.toFixed(2),
            },
          ]}
        />
      );
    }

    const { container } = render(
      <div>
        <TableHarness />
        <QrCodeCard
          matrix={[
            [true, false],
            [false, true],
          ]}
          payloadText="LINEUP-CODE-88"
        />
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: /速度/ }));
    expect(container.querySelector('th[aria-sort="ascending"]')).toBeTruthy();
    fireEvent.click(screen.getByLabelText("全选当前页行"));
    expect(container.querySelectorAll('tr[data-selected="true"]')).toHaveLength(
      2,
    );
    expect(
      container.querySelector('.z-qrcode-quiet-zone[data-quiet-zone="8px"]'),
    ).toBeTruthy();
  });

  it("覆盖 Sidebar、SearchBar、Pagination、MetricStrip、StepTracker、Gantt、DirectoryPicker、FileDropzone 与 SortableList", () => {
    const onPick = vi.fn();
    const onReorder = vi.fn();
    render(
      <div>
        <Sidebar
          collapsed={false}
          onToggleCollapse={() => undefined}
          activeId="home"
          onSelect={() => undefined}
          items={[
            { id: "home", label: "工作台", icon: <UiIcon name="home" /> },
          ]}
        />
        <Breadcrumb
          items={[
            { id: "1", label: "数据分析" },
            { id: "2", label: "御魂分析" },
          ]}
        />
        <MetricStrip
          items={[
            {
              id: "k1",
              label: "最快散件",
              value: "159.12",
              deltaText: "+0.42",
            },
          ]}
        />
        <StepTracker
          currentIndex={1}
          steps={[
            { id: "1", title: "检测进程" },
            { id: "2", title: "读取归档" },
          ]}
        />
        <SearchBar value="不知火" onChange={() => undefined} />
        <ListPagination
          page={1}
          pageSize={20}
          total={45}
          onPageChange={() => undefined}
        />
        <GanttCalendar
          slotLabels={["周一", "周二", "周三"]}
          highlightSlot={2}
          tasks={[{ id: "g1", title: "真蛇副本", startSlot: 0, endSlot: 1 }]}
        />
        <DirectoryPicker value="D:/Onmyoji" onPick={onPick} />
        <FileDropzone onFiles={() => undefined} hint="支持原生或平安志 JSON" />
        <SortableList
          items={["队列一", "队列二"]}
          getKey={(s) => s}
          renderItem={(s) => s}
          onReorder={onReorder}
        />
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "浏览…" }));
    expect(onPick).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByRole("button", { name: "下移一项" })[0]!);
    expect(onReorder).toHaveBeenCalledWith(["队列二", "队列一"]);
  });
});
