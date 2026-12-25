/** @file 验证御魂计算筛选开关组、2/4/6 主属性多选胶囊与结果参照胶囊全分支。 */
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  CalculationResultPill,
  SOUL_MAIN_SLOT_OPTIONS,
  SoulFilterSwitches,
  SoulMainAttrSelector,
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

describe("@zaiji/game-assets 筛选开关、主属性胶囊与结果摘要胶囊", () => {
  it("覆盖 3/4 项筛选、预设占用计数、2/4/6 胶囊切换与胶囊计算中/过期态", () => {
    const onSix = vi.fn();
    const onMax = vi.fn();
    const onUn = vi.fn();
    const onEx = vi.fn();
    const onOpen = vi.fn();

    function MainHarness() {
      const [val, setVal] = useState<Record<number, string[]>>({
        2: ["speedAdditionVal"],
        4: [],
        6: [],
      });
      return (
        <SoulMainAttrSelector
          value={val}
          onChange={setVal}
          className="custom-sma"
        />
      );
    }

    const view = mount(
      <div>
        <SoulFilterSwitches
          sixStarOnly={false}
          onSixStarOnlyChange={onSix}
          maxLevel
          onMaxLevelChange={onMax}
          unequippedOnly={false}
          onUnequippedOnlyChange={onUn}
          excludePresets
          onExcludePresetsChange={onEx}
          occupiedCount={18}
          columns={4}
          className="custom-sfs"
        />
        <MainHarness />
        <CalculationResultPill
          label="须佐之男"
          metricText="伤害输出 28,412"
          stale
          actionLabel="查看上次结果"
          onOpen={onOpen}
          className="custom-crp"
        />
      </div>,
    );

    expect(SOUL_MAIN_SLOT_OPTIONS[2]).toHaveLength(4);
    expect(
      view.host.querySelector(".sfs-grid")?.getAttribute("data-columns"),
    ).toBe("4");
    expect(view.host.textContent).toContain("排除预设占用 (18)");
    const boxes = view.host.querySelectorAll<HTMLInputElement>(
      'input[type="checkbox"]',
    );
    expect(boxes).toHaveLength(4);
    boxes.forEach((box) => act(() => box.click()));
    expect(onSix).toHaveBeenCalledWith(true);
    expect(onMax).toHaveBeenCalledWith(false);
    expect(onUn).toHaveBeenCalledWith(true);
    expect(onEx).toHaveBeenCalledWith(false);

    const slot2 = view.host.querySelector(
      '[aria-label="2 号位主属性"]',
    ) as HTMLElement;
    const findBtn = (txt: string) =>
      Array.from(slot2.querySelectorAll("button")).find(
        (b) => b.textContent === txt,
      ) as HTMLButtonElement;
    act(() => findBtn("攻击加成").click());
    expect(slot2.textContent).toContain("攻击加成 / 速度");
    act(() => findBtn("攻击加成").click());
    act(() => findBtn("不限").click());
    expect(slot2.querySelector(".sma-slot-summary")?.textContent).toBe("不限");

    expect(view.host.textContent).toContain("条件已变更");
    const openBtn = view.host.querySelector(
      ".crp-bar button",
    ) as HTMLButtonElement;
    act(() => openBtn.click());
    expect(onOpen).toHaveBeenCalledTimes(1);

    view.rerender(
      <div>
        <SoulFilterSwitches
          sixStarOnly
          onSixStarOnlyChange={onSix}
          maxLevel
          onMaxLevelChange={onMax}
          unequippedOnly={false}
          onUnequippedOnlyChange={onUn}
        />
        <SoulMainAttrSelector
          value={{}}
          onChange={vi.fn()}
          slots={[9]}
          slotOptions={{}}
        />
        <CalculationResultPill
          label="魂王整队"
          busy
          stale
          actionLabel="查看进度"
          onOpen={onOpen}
        />
      </div>,
    );
    expect(view.host.querySelectorAll('input[type="checkbox"]')).toHaveLength(
      3,
    );
    expect(view.host.querySelector('[aria-label="9 号位主属性"]')).toBeTruthy();
    expect(view.host.textContent).toContain("计算中…");
    expect(view.host.textContent).not.toContain("条件已变更");
    view.unmount();
  });
});
