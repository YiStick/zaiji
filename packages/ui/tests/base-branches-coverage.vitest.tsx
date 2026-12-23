/** @file 补齐 @zaiji/ui ChoiceMenu、SegmentedControl、Tabs、ProgressBarBlock 与 Card/Divider 边界分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { useChoiceMenuState } from "../src/base/use-choice-menu.ts";
import {
  Card,
  ChoiceMenu,
  Divider,
  ProgressBarBlock,
  SegmentedControl,
  Tabs,
} from "../src/index.ts";

/** 直接挂载 useChoiceMenuState，覆盖无触发器、空选项与容器级 Escape/Home/End 分支。 */
function ChoiceHookHarness({ empty = false }: { readonly empty?: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState("");
  const state = useChoiceMenuState({
    options: empty
      ? []
      : [
          { value: "a", label: "选项甲" },
          { value: "b", label: "选项乙" },
        ],
    isDisabled: false,
    maxHeight: 200,
    wrapRef,
    triggerRef,
    menuRef,
    onToggleOption: (opt) => setPicked(opt.value),
  });
  return (
    <div ref={wrapRef} data-testid="hook-wrap" onKeyDown={state.handleKeyDown}>
      <span data-testid="hook-picked">{picked}</span>
      <div ref={menuRef} data-testid="hook-menu" />
    </div>
  );
}

describe("@zaiji/ui 基础选择、分段、页签与进度区块边界分支", () => {
  it("覆盖 useChoiceMenuState 滚动过滤、空选项、无触发器与全键盘分支", () => {
    const onChange = vi.fn();
    render(
      <div>
        <ChoiceMenu
          ariaLabel="测试选择框"
          value="a"
          onChange={onChange}
          options={[
            { value: "a", label: "甲" },
            { value: "b", label: "乙" },
            { value: "c", label: "丙" },
          ]}
        />
        <ChoiceHookHarness />
        <ChoiceHookHarness empty />
      </div>,
    );

    const trigger = screen.getByRole("button", { name: "测试选择框" });
    const wrap = trigger.parentElement!;
    fireEvent.keyDown(wrap, { key: "x" });
    expect(screen.queryByRole("listbox")).toBeNull();
    fireEvent.keyDown(wrap, { key: "Enter" });
    const listbox = screen.getByRole("listbox");
    fireEvent.scroll(listbox);
    fireEvent.scroll(window);
    fireEvent.keyDown(wrap, { key: "End" });
    fireEvent.keyDown(wrap, { key: "Home" });
    fireEvent.keyDown(wrap, { key: " " });
    expect(onChange).toHaveBeenCalledWith("a");
    fireEvent.keyDown(wrap, { key: " " });
    fireEvent.keyDown(wrap, { key: "Tab" });
    expect(screen.queryByRole("listbox")).toBeNull();

    const wraps = screen.getAllByTestId("hook-wrap");
    fireEvent.keyDown(wraps[0]!, { key: "ArrowDown" });
    fireEvent.keyDown(wraps[0]!, { key: "End" });
    fireEvent.keyDown(wraps[0]!, { key: "Escape" });
    fireEvent.keyDown(wraps[1]!, { key: "Enter" });
    fireEvent.keyDown(wraps[1]!, { key: "Enter" });
    expect(screen.getAllByTestId("hook-picked")[1]?.textContent).toBe("");
  });

  it("覆盖 SegmentedControl 全禁用/修饰键/Home/End 与 Tabs/ProgressBarBlock/Card/Divider 边界", () => {
    const onSeg = vi.fn();
    const onTab = vi.fn();
    const onCard = vi.fn();
    render(
      <div>
        <SegmentedControl
          ariaLabel="普通分段"
          value="a"
          onChange={onSeg}
          options={[
            { value: "a", label: "甲" },
            { value: "b", label: "乙" },
            { value: "c", label: "丙", disabled: true },
          ]}
        />
        <SegmentedControl
          ariaLabel="全禁用分段"
          value="x"
          onChange={onSeg}
          options={[{ value: "x", label: "禁", disabled: true }]}
        />
        <Tabs
          ariaLabel="全禁用页签"
          value="t1"
          onChange={onTab}
          items={[{ id: "t1", label: "锁", disabled: true }]}
        />
        <Tabs
          ariaLabel="普通页签"
          value="p1"
          onChange={onTab}
          items={[{ id: "p1", label: "首" }]}
        />
        <ProgressBarBlock
          label="同步进度"
          statusText="自定义状态"
          className="pb-extra"
        />
        <ProgressBarBlock label="不定无文案" />
        <Card interactive onClick={onCard}>
          仅响应回车空格
        </Card>
        <Divider />
      </div>,
    );

    const normalSeg = screen.getByRole("radiogroup", { name: "普通分段" });
    fireEvent.keyDown(normalSeg, { key: "ArrowRight", ctrlKey: true });
    fireEvent.keyDown(normalSeg, { key: "Home" });
    fireEvent.keyDown(normalSeg, { key: "End" });
    fireEvent.click(screen.getByRole("radio", { name: "甲" }));
    expect(onSeg).toHaveBeenCalledWith("b");

    const disabledSeg = screen.getByRole("radiogroup", { name: "全禁用分段" });
    fireEvent.keyDown(disabledSeg, { key: "ArrowRight" });
    fireEvent.keyDown(disabledSeg, { key: "Home" });
    fireEvent.keyDown(disabledSeg, { key: "End" });

    fireEvent.keyDown(screen.getByRole("tablist", { name: "全禁用页签" }), {
      key: "ArrowRight",
    });
    fireEvent.keyDown(screen.getByRole("tablist", { name: "普通页签" }), {
      key: "Tab",
    });
    fireEvent.keyDown(screen.getByRole("button", { name: "仅响应回车空格" }), {
      key: "Escape",
    });
    expect(onCard).not.toHaveBeenCalled();
    expect(screen.getByText("自定义状态")).toBeTruthy();
  });
});
