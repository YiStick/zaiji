/** @file 验证 AntD 风格顶框内联搜索 ChoiceMenu 的过滤、淡化占位、键盘导航、IME 保护、清空与禁用分支。 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ChoiceMenu, type ChoiceOption } from "../src/index.ts";

const HERO_OPTS: readonly ChoiceOption[] = [
  { value: "", label: "手动填写" },
  {
    value: "须佐之男",
    label: "须佐之男（SSR）",
    group: "输出",
    description: "天威",
    leading: <span data-testid="hero-icon">雷</span>,
  },
  { value: "天照", label: "天照（SSR）", group: "输出", description: "日轮" },
  {
    value: "千姬",
    label: "千姬（SSR）",
    group: "辅助",
    description: "海原贝戟",
  },
  { value: "custom", label: <span>自定义节点</span> },
];

describe("@zaiji/ui ChoiceMenu AntD 风格顶框直输搜索", () => {
  it("点击顶框直接输入过滤（下拉面板无二次搜索框）、支持键盘选中、清空与无匹配提示", () => {
    const onChange = vi.fn();
    render(
      <ChoiceMenu
        searchable
        searchPlaceholder="输入式神名称搜索…"
        ariaLabel="选择式神"
        value=""
        onChange={onChange}
        options={HERO_OPTS}
      />,
    );

    const combobox = screen.getByRole("combobox", {
      name: "选择式神",
    }) as HTMLInputElement;
    const shell = combobox.closest(".z-choice-combobox")!;
    expect(shell.textContent).toContain("手动填写");

    /** 点击顶框容器即展开弹层并聚焦输入框；空值展开显示搜索占位文案。 */
    fireEvent.mouseDown(shell);
    fireEvent.click(shell);
    expect(document.activeElement).toBe(combobox);
    expect(combobox.placeholder).toBe("输入式神名称搜索…");

    const listbox = screen.getByRole("listbox", { name: "选择式神" });
    expect(listbox.querySelector("input")).toBeNull();

    /** 直接在顶框键入关键字，实时过滤并支持回车选中首项。 */
    fireEvent.change(combobox, { target: { value: "须佐" } });
    expect(within(listbox).getAllByRole("option")).toHaveLength(1);
    /** 模拟中文输入法组合态回车：不应提前触发选中。 */
    const imeEnter = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
    });
    Object.defineProperty(imeEnter, "isComposing", { value: true });
    combobox.dispatchEvent(imeEnter);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.keyDown(combobox, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith("须佐之男");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(combobox.value).toBe("");

    /** 闭合状态下按 ArrowDown 或直接输入字符可再次展开弹层。 */
    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    const reopened = screen.getByRole("listbox", { name: "选择式神" });
    fireEvent.change(combobox, { target: { value: "输出" } });
    expect(within(reopened).getAllByRole("option")).toHaveLength(2);
    /** 顶框输入空格不应误触发外层列表选中。 */
    fireEvent.keyDown(combobox, { key: " " });
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.keyDown(combobox, { key: "ArrowUp" });
    fireEvent.keyDown(combobox, { key: "ArrowDown" });
    fireEvent.keyDown(combobox, { key: "Enter" });
    expect(onChange).toHaveBeenLastCalledWith("天照");

    /** 无匹配时展示空态文案；点击顶框内清空按钮恢复全部选项；Tab 关闭弹层。 */
    fireEvent.change(combobox, { target: { value: "不存在的式神" } });
    const reopened2 = screen.getByRole("listbox", { name: "选择式神" });
    expect(within(reopened2).getByRole("status").textContent).toBe(
      "没有匹配项",
    );
    const clearBtn = screen.getByRole("button", { name: "清空搜索" });
    fireEvent.mouseDown(clearBtn);
    fireEvent.click(clearBtn);
    expect(combobox.value).toBe("");
    expect(within(reopened2).getAllByRole("option")).toHaveLength(
      HERO_OPTS.length,
    );
    fireEvent.keyDown(combobox, { key: "Tab" });
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("已有具体选中项展开时淡化显示当前值与前置图标、支持右侧图标开关、稳态定位与 Escape 关闭", () => {
    render(
      <ChoiceMenu
        searchable
        ariaLabel="稳态定位下拉"
        value="须佐之男"
        onChange={vi.fn()}
        options={HERO_OPTS}
      />,
    );
    const combobox = screen.getByRole("combobox", {
      name: "稳态定位下拉",
    }) as HTMLInputElement;
    const shell = combobox.closest(".z-choice-combobox")!;
    const toggleIcon = shell.querySelector(".z-choice-combobox-toggle")!;
    expect(screen.getByTestId("hero-icon")).toBeTruthy();

    /** 点击右侧下拉图标展开：已选值与前置图标均进入淡化占位态，无重叠 placeholder。 */
    fireEvent.mouseDown(toggleIcon);
    const listbox = screen.getByRole("listbox", { name: "稳态定位下拉" });
    const initialTop = listbox.style.top;
    expect(
      shell
        .querySelector(".z-choice-combobox-value")
        ?.getAttribute("data-muted"),
    ).toBe("true");
    expect(combobox.placeholder).toBe("");

    fireEvent.change(combobox, { target: { value: "须佐" } });
    expect(listbox.style.top).toBe(initialTop);
    fireEvent.keyDown(combobox, { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(combobox);

    /** 再次展开并通过右侧图标收起。 */
    fireEvent.keyDown(combobox, { key: "Enter" });
    expect(screen.getByRole("listbox")).toBeTruthy();
    fireEvent.mouseDown(shell.querySelector(".z-choice-combobox-toggle")!);
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("支持自定义 filterOption、多选搜索以及禁用态保护", () => {
    const onChange = vi.fn();
    render(
      <div>
        <ChoiceMenu
          searchable
          ariaLabel="自定义过滤下拉"
          value=""
          onChange={onChange}
          options={HERO_OPTS}
          filterOption={(opt, keyword) => opt.value.includes(keyword)}
        />
        <ChoiceMenu
          searchable
          multiple
          ariaLabel="多选搜索下拉"
          values={["天照"]}
          onValuesChange={vi.fn()}
          options={HERO_OPTS}
        />
        <ChoiceMenu
          searchable
          disabled
          showTriggerLeading={false}
          ariaLabel="禁用搜索下拉"
          value="须佐之男"
          onChange={vi.fn()}
          options={HERO_OPTS}
        />
      </div>,
    );
    const customInput = screen.getByRole("combobox", {
      name: "自定义过滤下拉",
    });
    fireEvent.change(customInput, { target: { value: "custom" } });
    const listbox = screen.getByRole("listbox", { name: "自定义过滤下拉" });
    const opts = within(listbox).getAllByRole("option");
    expect(opts).toHaveLength(1);
    fireEvent.click(opts[0]);
    expect(onChange).toHaveBeenCalledWith("custom");

    const disabledShell = screen
      .getByRole("combobox", { name: "禁用搜索下拉" })
      .closest(".z-choice-combobox")!;
    fireEvent.mouseDown(disabledShell);
    fireEvent.click(disabledShell);
    fireEvent.mouseDown(
      disabledShell.querySelector(".z-choice-combobox-toggle")!,
    );
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
