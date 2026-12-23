/** @file 验证 DamageBonusFields 对怪增伤开关与 ExtraBonusPanel 11 项额外属性面板。 */
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  DamageBonusFields,
  EMPTY_SOUL_PANEL_BONUS,
  ExtraBonusPanel,
  type SoulDamageBonusMode,
  type SoulPanelBonus,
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

function DamageToggleHarness({
  layout,
}: {
  readonly layout: "standard" | "compact";
}) {
  const [mode, setMode] = useState<SoulDamageBonusMode>("panel");
  const [orbs, setOrbs] = useState(6);
  return (
    <DamageBonusFields
      mode={mode}
      onModeChange={setMode}
      kyokotsuOrbs={orbs}
      onKyokotsuOrbsChange={setOrbs}
      layout={layout}
      note={layout === "compact" ? null : undefined}
    />
  );
}

function ExtraPanelHarness({
  layout,
}: {
  readonly layout: "standard" | "compact";
}) {
  const [val, setVal] = useState<SoulPanelBonus>({ ...EMPTY_SOUL_PANEL_BONUS });
  return (
    <ExtraBonusPanel
      value={val}
      onChange={setVal}
      layout={layout}
      defaultOpen={layout === "compact"}
      helpText={layout === "compact" ? null : undefined}
    />
  );
}

describe("@zaiji/game-assets DamageBonusFields 与 ExtraBonusPanel", () => {
  it("DamageBonusFields 切换对怪增伤开关并严格钳位鬼火数至 0–8 整数", () => {
    const view = mount(<DamageToggleHarness layout="standard" />);
    const checkbox = view.host.querySelector(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    expect(view.host.querySelector(".dbf-orbs-box")).toBeNull();

    act(() => checkbox.click());
    const orbsInput = view.host.querySelector(
      ".dbf-orbs-field input",
    ) as HTMLInputElement;
    expect(orbsInput.value).toBe("6");
    expect(view.host.querySelector(".dbf-note")).toBeTruthy();

    commitInput(orbsInput, "12");
    expect(orbsInput.value).toBe("8");
    commitInput(orbsInput, "");
    expect(orbsInput.value).toBe("0");

    act(() => checkbox.click());
    expect(view.host.querySelector(".dbf-orbs-box")).toBeNull();

    view.rerender(<DamageToggleHarness layout="compact" />);
    expect(view.host.querySelector(".dbf-root--compact")).toBeTruthy();
    const compactCb = view.host.querySelector(
      'input[type="checkbox"]',
    ) as HTMLInputElement;
    act(() => compactCb.click());
    expect(view.host.querySelector(".dbf-note")).toBeNull();
    view.unmount();
  });

  it("ExtraBonusPanel 覆盖折叠摘要、11 项编辑与全部归零", () => {
    const view = mount(<ExtraPanelHarness layout="standard" />);
    expect(view.host.textContent).toContain("不见岳 / 因幡 / 契灵加成");

    const toggleBtn = view.host.querySelector(
      "button[aria-expanded]",
    ) as HTMLButtonElement;
    act(() => toggleBtn.click());
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("true");

    const atkInput = view.host.querySelector(
      '[aria-label="额外固定攻击"]',
    ) as HTMLInputElement;
    const cdInput = view.host.querySelector(
      '[aria-label="额外暴伤%"]',
    ) as HTMLInputElement;
    const spdInput = view.host.querySelector(
      '[aria-label="额外速度"]',
    ) as HTMLInputElement;
    commitInput(atkInput, "600");
    commitInput(cdInput, "120");
    commitInput(spdInput, "20");

    expect(view.host.textContent).toContain("已填 3 项");
    expect(view.host.textContent).toContain("固攻+600");
    expect(view.host.textContent).toContain("爆伤+120%");
    expect(view.host.textContent).toContain("+1");

    commitInput(spdInput, "");
    expect(view.host.textContent).toContain("已填 2 项");

    const resetBtn = view.host.querySelector(
      ".ebp-actions button",
    ) as HTMLButtonElement;
    act(() => resetBtn.click());
    expect(atkInput.value).toBe("0");
    expect(view.host.textContent).toContain("不见岳 / 因幡 / 契灵加成");

    view.rerender(<ExtraPanelHarness layout="compact" />);
    expect(view.host.querySelector(".ebp-details--compact")).toBeTruthy();
    expect(view.host.querySelector(".ebp-help")).toBeNull();
    view.unmount();
  });
});
