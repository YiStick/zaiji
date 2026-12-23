/** @file 补齐 @zaiji/ui 数字框、多选下拉、五方位气泡与展示原语分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  ChoiceMenu,
  ColorSwatch,
  Field,
  IconButton,
  Input,
  Kbd,
  NumberInput,
  ProgressBar,
  ProgressRing,
  RadioGroup,
  Skeleton,
  SpeechBubble,
  Spinner,
  Stamp,
} from "../src/index.ts";

describe("@zaiji/ui 表单输入与展示原语分支覆盖", () => {
  it("覆盖 NumberInput、ChoiceMenu 多选、SpeechBubble 五方位与其余展示原语分支", () => {
    function FormPrimitivesHarness() {
      const [num, setNum] = useState<number | null>(null);
      const [multi, setMulti] = useState<string[]>(["x"]);
      const [rad, setRad] = useState("r1");
      return (
        <div>
          <Field
            label="暴伤阈值"
            required
            extra="150~350"
            errorText="超出上限"
            className="f-err"
          >
            <NumberInput
              value={num}
              onChange={setNum}
              precision={1}
              min={10}
              max={50}
              unit="%"
              invalid
              ariaLabel="暴伤输入"
            />
          </Field>
          <Field label="辅助说明字段" helpText="选填说明">
            <Input
              invalid
              disabled
              className="in-err"
              aria-label="禁用错误输入"
            />
          </Field>
          <ChoiceMenu
            multiple
            values={multi}
            onValuesChange={setMulti}
            ariaLabel="多选御魂"
            options={[
              { value: "x", label: "破势" },
              { value: "y", label: "狂骨" },
              { value: "z", label: "禁用套", disabled: true },
            ]}
          />
          <RadioGroup
            direction="vertical"
            value={rad}
            onChange={setRad}
            ariaLabel="纵向单选"
            options={[
              { value: "r1", label: "一速", description: "散件优先" },
              { value: "r2", label: "满暴", disabled: true },
            ]}
          />
          <Avatar
            src="/broken-avatar.png"
            name="晴明"
            shape="rounded"
            className="av-c"
          />
          <Badge className="bd-c">徽章</Badge>
          <Stamp className="st-c">方印</Stamp>
          <Button className="bt-c">普通按钮</Button>
          <Checkbox
            checked
            onChange={() => undefined}
            shape="square"
            className="ck-c"
          />
          <ColorSwatch color="#123456" selected />
          <IconButton icon="close" label="激活图标钮" className="ib-c" />
          <Kbd keys={["Shift", "A"]} />
          <ProgressBar indeterminate tone="warning" ariaLabel="加载中" />
          <ProgressRing
            value={85}
            tone="success"
            showLabel={false}
            ariaLabel="完成度"
          />
          <Skeleton variant="circle" staticMode className="sk-c" />
          <Skeleton variant="pill" height={20} />
          <Spinner size="sm" label="加载微标" className="sp-c" />
          <SpeechBubble tailSide="none">无尾尖</SpeechBubble>
          <SpeechBubble tailSide="top" className="sb-c">
            上尾尖
          </SpeechBubble>
          <SpeechBubble tailSide="left">左尾尖</SpeechBubble>
          <SpeechBubble tailSide="right">右尾尖</SpeechBubble>
        </div>
      );
    }

    render(<FormPrimitivesHarness />);

    const img = screen.getByAltText("晴明");
    fireEvent.error(img);
    expect(screen.getByText("晴")).toBeTruthy();

    const numInput = screen.getByLabelText("暴伤输入") as HTMLInputElement;
    fireEvent.keyDown(numInput, { key: "ArrowUp" });
    fireEvent.keyDown(numInput, { key: "ArrowDown" });
    fireEvent.change(numInput, { target: { value: "abc" } });
    fireEvent.blur(numInput);
    fireEvent.change(numInput, { target: { value: "99" } });
    fireEvent.keyDown(numInput, { key: "Enter" });
    expect(numInput.value).toBe("50.0");
    fireEvent.change(numInput, { target: { value: "   " } });
    fireEvent.blur(numInput);
    expect(numInput.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "增加数值" }));
    fireEvent.click(screen.getByRole("button", { name: "减少数值" }));

    const multiBtn = screen.getByRole("button", { name: "多选御魂" });
    fireEvent.click(multiBtn);
    fireEvent.keyDown(multiBtn.parentElement!, { key: "ArrowUp" });
    fireEvent.click(screen.getByRole("option", { name: "狂骨" }));
    fireEvent.click(screen.getByRole("option", { name: "破势" }));
    fireEvent.keyDown(multiBtn.parentElement!, { key: "Escape" });
    fireEvent.mouseDown(document.body);
  });
});
