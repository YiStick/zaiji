/** @file 验证御魂动态面板上下限编辑器（standard/compact、快捷下限、增删与全满禁用）。 */
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  DynamicStatBoundsEditor,
  SOUL_ALL_CONSTRAINT_METRICS,
  StatBoundsEditor,
  isPercentSoulMetric,
  type SoulBoundRule,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return {
    host,
    rerender: (next: React.ReactNode) => act(() => root.render(next)),
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

function commitInput(input: HTMLInputElement, val: string): void {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  act(() => {
    setter?.call(input, val);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  act(() => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
    );
  });
}

function DynamicBoundsHarness({
  layout,
}: {
  readonly layout: "standard" | "compact";
}) {
  const [rules, setRules] = useState<SoulBoundRule[]>([
    { metric: "crit", min: 1, max: null },
  ]);
  return (
    <StatBoundsEditor
      rules={rules}
      onChange={setRules}
      layout={layout}
      helpText={layout === "compact" ? null : undefined}
    />
  );
}

describe("@zaiji/game-assets DynamicStatBoundsEditor", () => {
  it("覆盖 standard/compact、百分比换算、快捷下限、增删与满项禁用", () => {
    expect(isPercentSoulMetric("crit")).toBe(true);
    expect(isPercentSoulMetric("attack")).toBe(false);

    const view = mount(<DynamicBoundsHarness layout="standard" />);
    expect(view.host.querySelector(".sbe-row--standard")).toBeTruthy();

    const minInput = view.host.querySelector(
      '[aria-label="限制 1 下限"]',
    ) as HTMLInputElement;
    expect(minInput.value).toBe("100");
    commitInput(minInput, "95.5");
    expect(minInput.value).toBe("95.5");
    commitInput(minInput, "");
    expect(minInput.value).toBe("");

    const shortcutBtn = Array.from(view.host.querySelectorAll("button")).find(
      (b) => b.textContent === "满暴",
    ) as HTMLButtonElement;
    act(() => shortcutBtn.click());
    expect(minInput.value).toBe("100");

    const clearBtn = view.host.querySelector(
      '[aria-label="清除限制 1 的范围"]',
    ) as HTMLButtonElement;
    act(() => clearBtn.click());
    expect(minInput.value).toBe("");

    const addBtn = view.host.querySelector(".sbe-add-btn") as HTMLButtonElement;
    act(() => addBtn.click());
    const metric2Btn = view.host.querySelector(
      '[aria-label="限制 2 属性"]',
    ) as HTMLButtonElement;
    act(() => metric2Btn.click());
    const defOpt = Array.from(
      document.body.querySelectorAll('[role="option"]'),
    ).find((el) => el.textContent?.includes("防御")) as HTMLElement;
    act(() => defOpt.click());

    const delBtn = view.host.querySelector(
      '[aria-label="删除限制 2"]',
    ) as HTMLButtonElement;
    act(() => delBtn.click());
    expect(view.host.querySelector('[aria-label="限制 2 属性"]')).toBeNull();

    view.rerender(<DynamicBoundsHarness layout="compact" />);
    expect(view.host.querySelector(".sbe-row--compact")).toBeTruthy();
    expect(view.host.querySelector(".sbe-help")).toBeNull();

    const fullRules: SoulBoundRule[] = SOUL_ALL_CONSTRAINT_METRICS.map((m) => ({
      metric: m.key,
      min: null,
      max: null,
    }));
    view.rerender(
      <DynamicStatBoundsEditor
        rules={fullRules}
        onChange={vi.fn()}
        layout="compact"
      />,
    );
    expect(
      (view.host.querySelector(".sbe-add-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
    view.unmount();
  });
});
