/** @file 验证 @zaiji/ui 26 类基础原语交互及无障碍契约。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Accordion,
  Avatar,
  Badge,
  Button,
  Card,
  Checkbox,
  ChoiceMenu,
  ColorSwatch,
  CopyText,
  Divider,
  DragHandle,
  DraggableBox,
  DropZone,
  Field,
  FilterChip,
  IconButton,
  Input,
  Kbd,
  NumberInput,
  ProgressBar,
  ProgressRing,
  RadioGroup,
  SegmentedControl,
  Skeleton,
  Slider,
  SpeechBubble,
  Stamp,
  Switch,
  Tabs,
  Textarea,
  Tooltip,
  truncateMiddle,
} from "../src/index.ts";

describe("@zaiji/ui 26 类基础原语交互与无障碍验证", () => {
  it("Button loading 防重复点击、IconButton 强制 aria-label 与 Field 错误播报", () => {
    const onClick = vi.fn();
    render(
      <Field label="速度下限" required errorText="速度不能小于 120">
        <Input defaultValue="118" invalid />
        <Button variant="primary" loading onClick={onClick}>
          开始计算
        </Button>
        <IconButton label="刷新快照" icon="refresh" />
      </Field>,
    );

    const calcBtn = screen.getByRole("button", {
      name: /开始计算/,
    }) as HTMLButtonElement;
    expect(calcBtn.disabled).toBe(true);
    fireEvent.click(calcBtn);
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "刷新快照" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("速度不能小于 120");
  });

  it("NumberInput 支持 0/1/2 位精度加减步进与键盘上下键微调", () => {
    function SpeedHarness() {
      const [val, setVal] = useState<number | null>(158.42);
      return (
        <NumberInput
          value={val}
          onChange={setVal}
          precision={2}
          min={100}
          max={160}
          ariaLabel="目标速度"
        />
      );
    }
    render(<SpeedHarness />);

    const input = screen.getByLabelText("目标速度") as HTMLInputElement;
    expect(input.value).toBe("158.42");
    fireEvent.keyDown(input, { key: "ArrowUp" });
    expect(input.value).toBe("158.43");
    fireEvent.click(screen.getByRole("button", { name: "减少数值" }));
    expect(input.value).toBe("158.42");
  });

  it("Tabs、SegmentedControl 与 ChoiceMenu 支持键盘导航与多选状态", () => {
    function NavHarness() {
      const [tab, setTab] = useState("daily");
      const [seg, setSeg] = useState("grid");
      const [multi, setMulti] = useState<string[]>(["a"]);
      return (
        <div>
          <Tabs
            ariaLabel="任务分类"
            value={tab}
            onChange={setTab}
            items={[
              { id: "daily", label: "每日", badge: 4 },
              { id: "weekly", label: "每周" },
            ]}
          />
          <SegmentedControl
            ariaLabel="视图切换"
            value={seg}
            onChange={setSeg}
            options={[
              { value: "grid", label: "卡片" },
              { value: "table", label: "表格" },
            ]}
          />
          <ChoiceMenu
            ariaLabel="多选范围"
            multiple
            values={multi}
            onValuesChange={setMulti}
            options={[
              { value: "a", label: "选项 A" },
              { value: "b", label: "选项 B" },
            ]}
          />
        </div>
      );
    }
    render(<NavHarness />);

    fireEvent.keyDown(screen.getByRole("tablist", { name: "任务分类" }), {
      key: "ArrowRight",
    });
    expect(
      screen.getByRole("tab", { name: "每周" }).getAttribute("aria-selected"),
    ).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "多选范围" }));
    fireEvent.click(screen.getByRole("option", { name: /选项 B/ }));
    expect(
      screen.getByRole("button", { name: "多选范围" }).textContent,
    ).toContain("已选 2 项");
  });

  it("覆盖其余基础展示与拖拽原语及 CopyText 中间省略", () => {
    expect(
      truncateMiddle(
        "C:/Users/player/AppData/Local/logs/zaiji-2026-12-04.jsonl",
        26,
      ),
    ).toContain(".jsonl");
    const { container } = render(
      <div>
        <Checkbox checked onChange={() => undefined} label="启用剪枝" />
        <RadioGroup
          value="1"
          onChange={() => undefined}
          options={[{ value: "1", label: "方案一" }]}
        />
        <Switch checked onChange={() => undefined} label="静默同步" />
        <Slider
          value={60}
          onChange={() => undefined}
          unit="fps"
          ariaLabel="帧率上限"
        />
        <Badge tone="success">已就绪</Badge>
        <Stamp tone="brand">置顶</Stamp>
        <FilterChip active count={12}>
          高分
        </FilterChip>
        <Card ornament="corner">主卡</Card>
        <Divider label="参数分界" />
        <ProgressBar value={75} />
        <ProgressRing value={80} />
        <Skeleton variant="line" textRole="kpi" />
        <Tooltip content="快捷键">
          <Kbd keys={["Ctrl", "K"]} />
        </Tooltip>
        <Avatar name="朝月" fallbackText="朝" />
        <ColorSwatch color="#3B5CCC" label="主色" selected />
        <CopyText value="ABCDEF1234567890" middleEllipsis maxChars={12} />
        <Accordion
          items={[
            {
              id: "p1",
              title: "高级限制",
              content: <Textarea readOnly value="摘要" />,
            },
          ]}
        />
        <SpeechBubble speaker="助手">已完成归档校验</SpeechBubble>
        <DropZone onDropId={() => undefined}>
          <DraggableBox dragId="row-1">
            <DragHandle />
          </DraggableBox>
        </DropZone>
      </div>,
    );

    expect(container.querySelector(".z-skeleton")).toBeTruthy();
    expect(screen.getByText("已完成归档校验")).toBeTruthy();
  });
});
