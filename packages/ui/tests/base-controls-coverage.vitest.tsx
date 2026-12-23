/** @file 补齐 @zaiji/ui 开关、分段、页签、提示气泡与卡片分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Card,
  Divider,
  SegmentedControl,
  Slider,
  Switch,
  Tabs,
  Textarea,
  Tooltip,
} from "../src/index.ts";

describe("@zaiji/ui 切换控件、页签、提示与卡片分支覆盖", () => {
  it("覆盖 Textarea、Switch、Slider、SegmentedControl、Tabs、Tooltip 与 Card 全部分支", () => {
    const onCardClick = vi.fn();
    const onSlider = vi.fn();

    function ToggleAndTabsHarness() {
      const [sw, setSw] = useState(false);
      const [seg, setSeg] = useState("a");
      const [tab, setTab] = useState("t1");
      return (
        <div>
          <Textarea invalid rows={2} aria-label="错误多行" />
          <Textarea
            disabled
            readOnly
            className="custom-ta"
            aria-label="只读禁用多行"
          />
          <Switch
            checked={sw}
            onChange={setSw}
            label="桌面通知"
            className="custom-sw"
          />
          <Switch
            checked={false}
            disabled
            onChange={() => undefined}
            ariaLabel="纯图标禁用开关"
          />
          <Slider
            value={40}
            onChange={onSlider}
            unit="%"
            ariaLabel="透明度滑块"
          />
          <Slider
            value={20}
            onChange={onSlider}
            showValue={false}
            disabled
            ariaLabel="禁用滑块"
          />
          <SegmentedControl
            ariaLabel="视图分段"
            className="custom-seg"
            value={seg}
            onChange={setSeg}
            options={[
              { value: "a", label: "列表" },
              { value: "b", label: "宫格" },
              { value: "c", label: "禁用项", disabled: true },
            ]}
          />
          <SegmentedControl
            ariaLabel="整组禁用分段"
            disabled
            value="x"
            onChange={setSeg}
            options={[
              { value: "x", label: "甲" },
              { value: "y", label: "乙" },
            ]}
          />
          <Tabs
            ariaLabel="详情页签"
            className="custom-tabs"
            value={tab}
            onChange={setTab}
            items={[
              { id: "t1", label: "面板", badge: 3 },
              { id: "t2", label: "传记" },
              { id: "t3", label: "锁定", disabled: true },
            ]}
          />
          <Tooltip content="">
            <span>空提示子节点</span>
          </Tooltip>
          <Tooltip content="下方提示" placement="bottom">
            <button type="button">悬停按钮B</button>
          </Tooltip>
          <Tooltip content="上方提示" placement="top">
            <button type="button">聚焦按钮T</button>
          </Tooltip>
          <Card
            interactive
            ornament="corner"
            className="custom-card"
            onClick={onCardClick}
          >
            键盘触发卡片
          </Card>
          <Divider orientation="vertical" />
          <Divider label="章节分割" />
        </div>
      );
    }

    render(<ToggleAndTabsHarness />);

    fireEvent.click(screen.getByText("桌面通知"));
    expect(
      screen.getByRole("switch", { name: "" }).getAttribute("aria-checked"),
    ).toBe("true");

    fireEvent.change(screen.getByLabelText("透明度滑块"), {
      target: { value: "65" },
    });
    expect(onSlider).toHaveBeenCalledWith(65);

    const segGroup = screen.getByRole("radiogroup", { name: "视图分段" });
    fireEvent.keyDown(segGroup, { key: "Enter" });
    fireEvent.keyDown(segGroup, { key: "ArrowRight" });
    expect(
      screen.getByRole("radio", { name: "宫格" }).getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.keyDown(segGroup, { key: "ArrowLeft" });
    expect(
      screen.getByRole("radio", { name: "列表" }).getAttribute("aria-checked"),
    ).toBe("true");
    const disabledSeg = screen.getByRole("radiogroup", {
      name: "整组禁用分段",
    });
    expect(disabledSeg.getAttribute("aria-disabled")).toBe("true");
    fireEvent.keyDown(disabledSeg, { key: "ArrowRight" });
    expect(
      (screen.getByRole("radio", { name: "乙" }) as HTMLButtonElement).disabled,
    ).toBe(true);

    const tabList = screen.getByRole("tablist", { name: "详情页签" });
    fireEvent.keyDown(tabList, { key: "ArrowRight" });
    fireEvent.keyDown(tabList, { key: "ArrowLeft" });
    fireEvent.keyDown(tabList, { key: "End" });
    fireEvent.keyDown(tabList, { key: "Home" });

    const btnB = screen.getByRole("button", { name: "悬停按钮B" });
    fireEvent.mouseEnter(btnB.parentElement!);
    expect(screen.getByRole("tooltip").textContent).toBe("下方提示");
    fireEvent.mouseLeave(btnB.parentElement!);

    const btnT = screen.getByRole("button", { name: "聚焦按钮T" });
    fireEvent.focus(btnT.parentElement!);
    expect(screen.getByRole("tooltip").textContent).toBe("上方提示");
    fireEvent.blur(btnT.parentElement!);

    const card = screen.getByRole("button", { name: "键盘触发卡片" });
    fireEvent.keyDown(card, { key: "Enter" });
    fireEvent.keyDown(card, { key: " " });
    expect(onCardClick).toHaveBeenCalledTimes(2);
  });
});
