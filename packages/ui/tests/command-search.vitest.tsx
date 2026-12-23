/** @file 验证 CommandSearch 双形态（palette 模态 + inline 内联）、快捷键与高亮分支。 */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CommandSearch,
  filterCommandSearchItems,
  splitHighlightSegments,
  type CommandSearchItem,
} from "../src/index.ts";

const SAMPLE_ITEMS: readonly CommandSearchItem[] = [
  {
    id: "c1",
    title: "RealmCardRecipeSlots · 结界卡 3+1 合成槽",
    subtitle: "@zaiji/game-assets · 三合一变异推演",
    group: "业务 Domain",
    badge: "game-assets",
    keywords: ["结界卡", "太鼓", "3+1"],
  },
  {
    id: "c2",
    title: "Stage3DStudio · 双分支五维舞台",
    subtitle: "@zaiji/stage3d · 4 档性能消耗占比",
    group: "3D 舞台",
    badge: "stage3d",
    keywords: ["不知火", "晴明"],
  },
  {
    id: "c3",
    title: "Button · 语义动作按钮",
    group: "通用 General",
  },
];

describe("@zaiji/ui CommandSearch 全分支核验", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("filterCommandSearchItems 与 splitHighlightSegments 覆盖首中尾命中及空串边界", () => {
    expect(splitHighlightSegments("RealmCard", "")).toEqual([
      { text: "RealmCard", hit: false },
    ]);
    expect(splitHighlightSegments("RealmCard", "xyz")).toEqual([
      { text: "RealmCard", hit: false },
    ]);
    expect(splitHighlightSegments("RealmCard", "Realm")).toEqual([
      { text: "Realm", hit: true },
      { text: "Card", hit: false },
    ]);
    expect(splitHighlightSegments("RealmCard", "mCa")).toEqual([
      { text: "Real", hit: false },
      { text: "mCa", hit: true },
      { text: "rd", hit: false },
    ]);
    expect(splitHighlightSegments("RealmCard", "Card")).toEqual([
      { text: "Realm", hit: false },
      { text: "Card", hit: true },
    ]);

    expect(filterCommandSearchItems(SAMPLE_ITEMS, "", "全部", 2)).toHaveLength(
      2,
    );
    expect(
      filterCommandSearchItems(SAMPLE_ITEMS, "太鼓", "业务 Domain"),
    ).toHaveLength(1);
    expect(
      filterCommandSearchItems(SAMPLE_ITEMS, "太鼓", "3D 舞台"),
    ).toHaveLength(0);
  });

  it("支持 inline 内联模式、分类芯片筛选、上下键循环与无结果回退", () => {
    const onSelect = vi.fn();
    render(
      <CommandSearch mode="inline" items={SAMPLE_ITEMS} onSelect={onSelect} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "3D 舞台" }));
    expect(screen.getAllByRole("option")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "全部" }));
    const input = screen.getByRole("searchbox", {
      name: "全局组件与路由搜索输入",
    });
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "ArrowUp" });
    fireEvent.mouseEnter(screen.getAllByRole("option")[1]!);
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSelect).toHaveBeenCalledWith(SAMPLE_ITEMS[1]);

    fireEvent.change(input, { target: { value: "不存在的关键词" } });
    expect(screen.getByText(/未找到与/)).toBeTruthy();
  });

  it("支持 palette 模态触发、Ctrl+K 全局快捷键、遮罩关闭、退场动效与受控 open 模式", () => {
    vi.useFakeTimers();
    const onSelect = vi.fn();
    const onOpenChange = vi.fn();

    const { rerender } = render(
      <CommandSearch
        items={SAMPLE_ITEMS}
        onSelect={onSelect}
        enableGlobalShortcut
        shortcutKeys={[]}
        onOpenChange={onOpenChange}
      />,
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog")).toBeTruthy();

    const input = screen.getByRole("searchbox", {
      name: "全局组件与路由搜索输入",
    });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(screen.getByRole("dialog").getAttribute("data-state")).toBe(
      "exiting",
    );
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "搜索组件或路由…" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("option")[0]!);
    expect(onSelect).toHaveBeenCalledWith(SAMPLE_ITEMS[0]);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(
      <CommandSearch
        items={SAMPLE_ITEMS.slice(0, 1)}
        open
        onOpenChange={onOpenChange}
        onSelect={onSelect}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "关闭搜索面板" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    const backdrop = document.body.querySelector(".z-backdrop") as HTMLElement;
    fireEvent.click(backdrop);
    expect(onOpenChange).toHaveBeenCalled();
  });
});
