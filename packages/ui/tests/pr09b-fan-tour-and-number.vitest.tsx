/** @file PR-09B @zaiji/ui 回归单测（二）：FanMenu 失焦收起、Tour 交互按钮回车/输入框方向键放行与 NumberInput 步进器夺焦防护及受控兜底同步。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FanMenu, NumberInput, Tour } from "../src/index.ts";

describe("@zaiji/ui PR-09B FanMenu 失焦、Tour 键盘放行与 NumberInput 读写一致性", () => {
  afterEach(cleanup);

  it("浮层态 FanMenu 在窗口失焦（blur）时自动收起，内联态不受窗口 blur 影响", () => {
    const onFloatClose = vi.fn();
    const onInlineClose = vi.fn();
    render(
      <div>
        <FanMenu
          open
          anchorPoint={{ x: 200, y: 200 }}
          onClose={onFloatClose}
          items={[{ id: "a", label: "主界面", onSelect: () => undefined }]}
        />
        <FanMenu
          open
          inline
          anchorPoint={{ x: 200, y: 200 }}
          onClose={onInlineClose}
          items={[{ id: "b", label: "内联项", onSelect: () => undefined }]}
        />
      </div>,
    );
    window.dispatchEvent(new FocusEvent("blur"));
    expect(onFloatClose).toHaveBeenCalledTimes(1);
    expect(onInlineClose).not.toHaveBeenCalled();
  });

  it("Tour 在聚焦按钮时放行原生 Enter、在步骤内文本输入框上放行左右方向键，仅在外壳上按 Enter 推进", () => {
    const onClose = vi.fn();
    const onStepChange = vi.fn();
    render(
      <Tour
        open
        currentStep={1}
        onStepChange={onStepChange}
        onClose={onClose}
        steps={[
          { id: "s1", title: "步骤一", description: "说明一" },
          {
            id: "s2",
            title: "步骤二",
            description: "说明二",
            cover: <input aria-label="漫游内嵌输入" defaultValue="abc" />,
          },
          { id: "s3", title: "步骤三", description: "说明三" },
        ]}
      />,
    );

    const prevBtn = screen.getByRole("button", { name: "上一步" });
    prevBtn.focus();
    const enterOnPrev = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    prevBtn.dispatchEvent(enterOnPrev);
    expect(enterOnPrev.defaultPrevented).toBe(false);
    expect(onStepChange).not.toHaveBeenCalled();

    const innerInput = screen.getByLabelText("漫游内嵌输入");
    innerInput.focus();
    fireEvent.keyDown(innerInput, { key: "ArrowRight" });
    fireEvent.keyDown(innerInput, { key: "ArrowLeft" });
    expect(onStepChange).not.toHaveBeenCalled();

    const dialogShell = screen.getByRole("dialog");
    dialogShell.focus();
    fireEvent.keyDown(dialogShell, { key: "Enter" });
    expect(onStepChange).toHaveBeenCalledWith(2);
  });

  it("NumberInput 步进按钮 mousedown 阻止夺焦双发、归一化 -0，且受控父组件 next ?? 0 兜底时失焦草稿严格回正", () => {
    const spy = vi.fn();
    function ControlledNumberHarness() {
      const [speed, setSpeed] = useState<number | null>(50);
      const [nonNullBonus, setNonNullBonus] = useState<number>(0);
      return (
        <div>
          <NumberInput
            value={speed}
            min={-100}
            max={100}
            step={5}
            onChange={(next) => {
              spy("speed", next);
              setSpeed(next);
            }}
            ariaLabel="速度阈值"
          />
          <NumberInput
            value={nonNullBonus}
            onChange={(next) => {
              spy("bonus", next);
              setNonNullBonus(next ?? 0);
            }}
            ariaLabel="额外属性"
          />
        </div>
      );
    }

    render(<ControlledNumberHarness />);
    const speedInput = screen.getByLabelText("速度阈值") as HTMLInputElement;
    const decBtn = screen.getAllByRole("button", { name: "减少数值" })[0]!;

    // 1. 未修改直接失焦：零冗余 onChange。
    fireEvent.focus(speedInput);
    fireEvent.blur(speedInput);
    expect(spy).not.toHaveBeenCalled();

    // 2. 输入超上限未失焦草稿 "102" 后真实点击 "−" 按钮：mousedown 必须 preventDefault 阻止提前 blur 夹紧为 100，仅单次产出 97。
    speedInput.focus();
    fireEvent.change(speedInput, { target: { value: "102" } });
    const downEvt = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    decBtn.dispatchEvent(downEvt);
    expect(downEvt.defaultPrevented).toBe(true);
    fireEvent.click(decBtn);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith("speed", 97);
    expect(speedInput.value).toBe("97");

    // 3. "-0" 提交必须归一化为正零 0（Object.is(v, 0) === true）。
    fireEvent.change(speedInput, { target: { value: "-0" } });
    fireEvent.blur(speedInput);
    expect(Object.is(spy.mock.calls.at(-1)?.[1], 0)).toBe(true);

    // 4. 受控父组件将 null 兜底回原值 0 时，清空失焦后草稿必须回正为 "0"，且后续再次无变更聚焦失焦绝不重复触发 onChange(null)。
    spy.mockClear();
    const bonusInput = screen.getByLabelText("额外属性") as HTMLInputElement;
    expect(bonusInput.value).toBe("0");
    fireEvent.change(bonusInput, { target: { value: "" } });
    fireEvent.blur(bonusInput);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith("bonus", null);
    expect(bonusInput.value).toBe("0");

    fireEvent.focus(bonusInput);
    fireEvent.blur(bonusInput);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
