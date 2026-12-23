/** @file 补齐 @zaiji/ui 全量 120 图标字形与原子控件直接点击分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Accordion,
  ChoiceMenu,
  DropZone,
  RadioGroup,
  SearchBar,
  SegmentedControl,
  StepTracker,
  Switch,
  Tabs,
  UI_ICON_NAMES,
  UiIcon,
} from "../src/index.ts";

describe("@zaiji/ui 全量图标字形与原子控件直接点击核验", () => {
  it("渲染全量 120 枚 UiIcon 字形分支并覆盖原子控件直接点击与外部失焦分支", () => {
    const onSw = vi.fn();
    const onRad = vi.fn();
    const onSeg = vi.fn();
    const onTab = vi.fn();
    const onStep = vi.fn();

    function DirectClickHarness() {
      const [kw, setKw] = useState("初始");
      return (
        <div>
          {UI_ICON_NAMES.map((name) => (
            <UiIcon key={name} name={name} />
          ))}
          <Switch checked={false} onChange={onSw} ariaLabel="直点开关" />
          <RadioGroup
            ariaLabel="直点单选"
            value="a"
            onChange={onRad}
            options={[
              { value: "a", label: "甲" },
              { value: "b", label: "乙" },
            ]}
          />
          <SegmentedControl
            ariaLabel="直点分段"
            value="s1"
            onChange={onSeg}
            options={[
              { value: "s1", label: "段一" },
              { value: "s2", label: "段二" },
            ]}
          />
          <Tabs
            ariaLabel="直点页签"
            value="t1"
            onChange={onTab}
            items={[
              { id: "t1", label: "签一" },
              { id: "t2", label: "签二" },
            ]}
          />
          <ChoiceMenu
            multiple
            values={[]}
            ariaLabel="空多选下拉"
            options={[{ value: "1", label: "项一" }]}
          />
          <Accordion
            single={false}
            defaultOpenIds={["a1"]}
            items={[{ id: "a1", title: "多开手风琴项", content: "手风琴体" }]}
          />
          <Accordion
            single
            defaultOpenIds={["s1"]}
            items={[{ id: "s1", title: "单开手风琴项", content: "单开体" }]}
          />
          <DropZone ariaLabel="拖拽离开槽" onDropId={() => undefined}>
            槽内容
          </DropZone>
          <SearchBar value={kw} onChange={setKw} ariaLabel="搜索框直测" />
          <StepTracker
            currentIndex={0}
            onStepClick={onStep}
            steps={[
              { id: "st1", title: "步骤A" },
              { id: "st2", title: "步骤B" },
            ]}
          />
        </div>
      );
    }

    render(<DirectClickHarness />);
    fireEvent.click(screen.getByRole("switch", { name: "直点开关" }));
    expect(onSw).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("radio", { name: "乙" }));
    expect(onRad).toHaveBeenCalledWith("b");

    fireEvent.click(screen.getByRole("radio", { name: "段二" }));
    expect(onSeg).toHaveBeenCalledWith("s2");

    fireEvent.click(screen.getByRole("tab", { name: "签二" }));
    expect(onTab).toHaveBeenCalledWith("t2");

    const emptyMulti = screen.getByRole("button", { name: "空多选下拉" });
    fireEvent.click(emptyMulti);
    fireEvent.mouseDown(document.body);

    fireEvent.click(screen.getByRole("button", { name: /多开手风琴项/ }));
    fireEvent.click(screen.getByRole("button", { name: /单开手风琴项/ }));

    const dz = screen.getByLabelText("拖拽离开槽");
    fireEvent.dragOver(dz);
    fireEvent.dragLeave(dz);

    const sb = screen.getByLabelText("搜索框直测");
    fireEvent.change(sb, { target: { value: "御魂" } });
    fireEvent.click(screen.getByRole("button", { name: "清空搜索词" }));

    fireEvent.click(screen.getByRole("button", { name: /步骤B/ }));
    expect(onStep).toHaveBeenCalledWith(1);
  });
});
