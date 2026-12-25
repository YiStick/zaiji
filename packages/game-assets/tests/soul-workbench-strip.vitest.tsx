/** @file 验证御魂工作台顶部组件 BaseStatStrip 与 RarityFilterPills 全分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  BaseStatStrip,
  DEFAULT_RARITY_FILTER_OPTIONS,
  RarityFilterPills,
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

describe("@zaiji/game-assets BaseStatStrip 与 RarityFilterPills", () => {
  it("覆盖百分比换算、空值归零、单选无障碍语义与禁用态", () => {
    const onStat = vi.fn();
    const onRarity = vi.fn();
    const view = mount(
      <div>
        <BaseStatStrip
          className="custom-strip"
          items={[
            { key: "speed", label: "速度", value: 112.5 },
            { key: "crit", label: "暴击", value: 0.12, percent: true },
          ]}
          onChange={onStat}
        />
        <RarityFilterPills
          value="全部"
          onChange={onRarity}
          className="custom-rarity"
        />
      </div>,
    );

    expect(view.host.querySelector(".bss-fieldset.custom-strip")).toBeTruthy();
    const speedInput = view.host.querySelector(
      '[aria-label="速度"]',
    ) as HTMLInputElement;
    const critInput = view.host.querySelector(
      '[aria-label="暴击 (%)"]',
    ) as HTMLInputElement;
    expect([speedInput.value, critInput.value]).toEqual(["112.5", "12"]);
    commitInput(speedInput, "128.4");
    commitInput(critInput, "15");
    commitInput(speedInput, "");
    expect(onStat).toHaveBeenNthCalledWith(1, "speed", 128.4);
    expect(onStat).toHaveBeenNthCalledWith(2, "crit", 0.15);
    expect(onStat).toHaveBeenNthCalledWith(3, "speed", 0);

    const radios =
      view.host.querySelectorAll<HTMLButtonElement>('[role="radio"]');
    expect(radios).toHaveLength(DEFAULT_RARITY_FILTER_OPTIONS.length);
    expect(radios[0].getAttribute("aria-checked")).toBe("true");
    act(() =>
      Array.from(radios)
        .find((el) => el.textContent === "SSR")
        ?.click(),
    );
    expect(onRarity).toHaveBeenCalledWith("SSR");

    view.rerender(
      <div>
        <BaseStatStrip
          items={[{ key: "speed", label: "速度", value: 100 }]}
          onChange={onStat}
          disabled
        />
        <RarityFilterPills value="SSR" onChange={onRarity} disabled />
      </div>,
    );
    expect(
      (view.host.querySelector("fieldset") as HTMLFieldSetElement).disabled,
    ).toBe(true);
    expect(
      (view.host.querySelector('[role="radio"]') as HTMLButtonElement).disabled,
    ).toBe(true);
    view.unmount();
  });
});
