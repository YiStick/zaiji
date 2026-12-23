/** @file 验证增强型基础与分页控件：ListPagination、NumberInput、SegmentedControl、Button/Input/Slider/RadioGroup/Checkbox/CopyText。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Button,
  Checkbox,
  CopyText,
  IconButton,
  Input,
  ListPagination,
  NumberInput,
  RadioGroup,
  SegmentedControl,
  Slider,
  Textarea,
} from "../src/index.ts";

describe("@zaiji/ui 增强型表单、分页与基础原子控件", () => {
  it("ListPagination(每页选择/单页隐藏)、NumberInput(无步进任意小数)、SegmentedControl 与基础控件 ref/active", () => {
    const onPageSize = vi.fn();
    const onNum = vi.fn();
    const onSeg = vi.fn();
    const btnRef = createRef<HTMLButtonElement>();
    const iconBtnRef = createRef<HTMLButtonElement>();
    const inputRef = createRef<HTMLInputElement>();
    const textareaRef = createRef<HTMLTextAreaElement>();

    const { container } = render(
      <div>
        <ListPagination
          page={1}
          pageSize={12}
          total={8}
          hideOnSinglePage
          onPageChange={() => undefined}
        />
        <ListPagination
          page={1}
          pageSize={8}
          total={24}
          pageSizeOptions={[8, 12]}
          onPageSizeChange={onPageSize}
          onPageChange={() => undefined}
        />
        <NumberInput
          size="sm"
          showSteppers={false}
          allowArbitraryStep
          value={12.345}
          onChange={onNum}
          ariaLabel="任意小数面板"
        />
        <SegmentedControl
          size="compact"
          ariaLabel="视图模式"
          value="a"
          onChange={onSeg}
          options={[
            { value: "a", label: "列表", icon: <span>L</span>, hint: "1" },
            { value: "b", label: "卡片", hint: "2" },
          ]}
        />
        <Button ref={btnRef} size="xs" active>
          已激活
        </Button>
        <IconButton
          ref={iconBtnRef}
          size="xs"
          icon="star"
          label="收藏"
          active
        />
        <Input ref={inputRef} controlSize="sm" aria-label="紧凑输入" />
        <Textarea ref={textareaRef} aria-label="多行备注" />
        <Slider
          value={80}
          onChange={() => undefined}
          formatter={(v) => `${v} 帧`}
          className="custom-slider"
          ariaLabel="帧率"
        />
        <RadioGroup
          value="r1"
          onChange={() => undefined}
          className="custom-rg"
          options={[{ value: "r1", label: "选项一" }]}
        />
        <Checkbox
          id="chk-1"
          title="勾选项提示"
          checked
          onChange={() => undefined}
          label="启用"
        />
        <CopyText value="UID-99" label="角色编号" className="custom-copy" />
      </div>,
    );

    expect(
      container.querySelectorAll('nav[aria-label="分页导航"]').length,
    ).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "每页显示条数" }));
    fireEvent.click(screen.getByRole("option", { name: "12 项" }));
    expect(onPageSize).toHaveBeenCalledWith(12);

    const numInput = screen.getByRole("textbox", { name: "任意小数面板" });
    fireEvent.change(numInput, { target: { value: "15.6789" } });
    fireEvent.blur(numInput);
    expect(onNum).toHaveBeenCalledWith(15.6789);
    expect(screen.queryByRole("button", { name: "增加数值" })).toBeNull();

    fireEvent.keyDown(screen.getByRole("radiogroup", { name: "视图模式" }), {
      key: "End",
    });
    expect(onSeg).toHaveBeenCalledWith("b");

    expect(btnRef.current?.getAttribute("aria-pressed")).toBe("true");
    expect(iconBtnRef.current?.getAttribute("data-active")).toBe("true");
    expect(inputRef.current?.tagName).toBe("INPUT");
    expect(textareaRef.current?.tagName).toBe("TEXTAREA");
    expect(screen.getByText("80 帧")).toBeTruthy();
    expect(screen.getByRole("button", { name: "复制角色编号" })).toBeTruthy();
  });
});
