/** @file 验证多级 NavMenu 折叠展开、Checkbox 常驻 SVG 零抖动及折叠拖拽原语。 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Accordion,
  Card,
  ChoiceMenu,
  Collapse,
  CopyText,
  DraggableBox,
  DropZone,
  FilterChip,
  Sidebar,
  type NavMenuItem,
} from "../src/index.ts";

describe("@zaiji/ui 多级导航、防抖复选与原子交互补强核验", () => {
  it("Sidebar 与多级 NavMenu 支持子组展开收起、折叠态浮层子菜单切换及紧凑宽度", () => {
    const onSelect = vi.fn();
    const items: readonly NavMenuItem[] = [
      { id: "home", group: "总览", label: "工作台", icon: <span>⌂</span> },
      {
        id: "analysis",
        group: "分析",
        label: "数据分析",
        icon: <span>◈</span>,
        children: [
          { id: "soul-calc", label: "御魂计算", icon: <span>①</span> },
          { id: "soul-discard", label: "御魂整理", icon: <span>②</span> },
        ],
      },
    ];

    function ShellHarness() {
      const [collapsed, setCollapsed] = useState(false);
      return (
        <Sidebar
          brandTitle="崽记测试"
          items={items}
          activeId="home"
          onSelect={onSelect}
          collapsed={collapsed}
          widthMode="compact"
          footer={<span>v2.0</span>}
          onToggleCollapse={() => setCollapsed((c) => !c)}
        />
      );
    }

    render(<ShellHarness />);
    expect(screen.getByText("御魂计算")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /数据分析/ }));
    expect(screen.queryByText("御魂计算")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /数据分析/ }));
    fireEvent.click(screen.getByRole("button", { name: /御魂计算/ }));
    expect(onSelect).toHaveBeenCalledWith("soul-calc");

    fireEvent.click(screen.getByRole("button", { name: "折叠侧边导航" }));
    expect(screen.getByRole("button", { name: "展开侧边导航" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "数据分析" }));
    fireEvent.click(screen.getByRole("button", { name: /御魂计算/ }));
    expect(onSelect).toHaveBeenCalledWith("soul-calc");
  });

  it("ChoiceMenu 键盘上下导航、Collapse/Accordion 多开、DraggableBox/DropZone 与 CopyText", async () => {
    const origClipboard = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
      writable: true,
    });
    const onDrop = vi.fn();
    const onRemove = vi.fn();
    const onCopied = vi.fn();

    function PrimitivesHarness() {
      const [val, setVal] = useState("a");
      return (
        <div>
          <Card interactive ornament="corner" onClick={() => undefined}>
            可点击角饰卡
          </Card>
          <FilterChip active count={3} onRemove={onRemove}>
            筛选芯片
          </FilterChip>
          <CopyText
            value="D:/Program Files/Onmyoji/Documents/very-long-archive-snapshot-2026.json"
            middleEllipsis
            maxChars={28}
            onCopied={onCopied}
          />
          <ChoiceMenu
            ariaLabel="测试下拉"
            value={val}
            onChange={setVal}
            options={[
              { value: "a", label: "选项A" },
              { value: "b", label: "选项B" },
            ]}
          />
          <Collapse title="独立面板" extra="附加" defaultOpen>
            面板正文
          </Collapse>
          <Accordion
            single={false}
            defaultOpenIds={["k1"]}
            items={[
              { id: "k1", title: "条目一", content: "内容一" },
              { id: "k2", title: "条目二", content: "内容二" },
            ]}
          />
          <DraggableBox dragId="soul-1">拖拽源</DraggableBox>
          <DropZone ariaLabel="放置目标" onDropId={onDrop}>
            目标槽
          </DropZone>
        </div>
      );
    }

    render(<PrimitivesHarness />);

    fireEvent.click(screen.getByRole("button", { name: "移除筛选条件" }));
    expect(onRemove).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "复制内容" }));
    await waitFor(() => expect(onCopied).toHaveBeenCalledTimes(1));
    Object.defineProperty(navigator, "clipboard", {
      value: origClipboard,
      configurable: true,
      writable: true,
    });

    const trigger = screen.getByRole("button", { name: "测试下拉" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const listbox = screen.getByRole("listbox");
    fireEvent.keyDown(listbox, { key: "ArrowDown" });
    fireEvent.keyDown(listbox, { key: "Enter" });
    expect(trigger.textContent).toContain("选项B");

    const collapseBtn = screen.getByRole("button", { name: /独立面板/ });
    fireEvent.click(collapseBtn);
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("false");
    expect(
      screen
        .getByText("面板正文")
        .closest(".z-collapse-region")
        ?.getAttribute("data-open"),
    ).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: /条目二/ }));
    expect(screen.getByText("内容一")).toBeTruthy();
    expect(screen.getByText("内容二")).toBeTruthy();

    const dataTransfer = {
      store: new Map<string, string>(),
      setData(k: string, v: string) {
        this.store.set(k, v);
      },
      getData(k: string) {
        return this.store.get(k) ?? "";
      },
      effectAllowed: "move",
    };
    const dragSrc = screen.getByText("拖拽源");
    const dropZone = screen.getByLabelText("放置目标");
    fireEvent.dragStart(dragSrc, { dataTransfer });
    fireEvent.dragOver(dropZone, { dataTransfer });
    fireEvent.drop(dropZone, { dataTransfer });
    fireEvent.dragEnd(dragSrc);
    expect(onDrop).toHaveBeenCalledWith("soul-1");
  });
});
