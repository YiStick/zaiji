/** @file 验证结界卡 3+1 合成槽 RealmCardRecipeSlots 与 resolveRealmCardIcon 全分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { RealmCardRecipeSlots, resolveRealmCardIcon } from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/game-assets RealmCardRecipeSlots 3+1 合成槽核验", () => {
  it("resolveRealmCardIcon 支持显式路径覆盖、1–3★/4–5★/6★ 分档原图查表与未知名称空回退", () => {
    expect(resolveRealmCardIcon("太鼓")).toBe("/assets/realm-cards/200031.png");
    expect(resolveRealmCardIcon("太鼓", undefined, 3)).toBe(
      "/assets/realm-cards/200031.png",
    );
    expect(resolveRealmCardIcon("太鼓", undefined, 4)).toBe(
      "/assets/realm-cards/200034.png",
    );
    expect(resolveRealmCardIcon("太鼓", undefined, 6)).toBe(
      "/assets/realm-cards/200036.png",
    );
    expect(resolveRealmCardIcon("斗鱼", undefined, 5)).toBe(
      "/assets/realm-cards/200024.png",
    );
    expect(resolveRealmCardIcon("斗鱼", undefined, 6)).toBe(
      "/assets/realm-cards/200026.png",
    );
    expect(resolveRealmCardIcon("伞室内", undefined, 6)).toBe(
      "/assets/realm-cards/200016.png",
    );
    expect(resolveRealmCardIcon("太阴符咒", undefined, 6)).toBe(
      "/assets/realm-cards/200006.png",
    );
    expect(resolveRealmCardIcon("未知新卡")).toBeNull();
    expect(resolveRealmCardIcon("太鼓", "/custom.png", 6)).toBe("/custom.png");
    expect(resolveRealmCardIcon("太鼓", null, 6)).toBeNull();
  });

  it("覆盖 0/2/3 枚填入、底卡自动标记、斗鱼/显式产出槽、槽位点击移出与清空交互", () => {
    const onSlotClick = vi.fn();
    const onClear = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <div>
          <RealmCardRecipeSlots
            slots={[null, null, null]}
            expectedOutputText="待放入结界卡"
            onClear={onClear}
          />
          <RealmCardRecipeSlots
            slots={[
              { name: "太阴符咒", star: 4, yieldText: "经验底卡" },
              { name: "伞室内", star: 2 },
              { name: "斗鱼", star: 2 },
            ]}
            expectedOutputText="高概率变异斗鱼"
            onSlotClick={onSlotClick}
            onClear={onClear}
          />
          <RealmCardRecipeSlots
            slots={[
              { name: "胧车", star: 5 },
              { name: "太阴", star: 2 },
              { name: "葫芦酒", star: 2 },
            ]}
            expectedOutputText="变异太鼓或斗鱼"
            outputSlot={{
              name: "太鼓",
              starText: "5★~6★",
              badgeText: "指定变异",
            }}
          />
        </div>,
      );
    });

    expect(host.textContent).toContain("3+1 配方就绪");
    expect(host.textContent).toContain("底卡");
    expect(host.textContent).toContain("产出槽 (+1)");
    expect(host.textContent).toContain("4★~6★ · 斗鱼");
    expect(host.textContent).toContain("指定变异");

    const buttons = Array.from(host.querySelectorAll("button"));
    act(() => {
      buttons.find((b) => b.textContent?.includes("素材槽 1"))!.click();
      buttons.find((b) => b.textContent?.includes("清空槽位"))!.click();
    });
    expect(onSlotClick).toHaveBeenCalledWith(0);
    expect(onClear).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    host.remove();
  });
});
