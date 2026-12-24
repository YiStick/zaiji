/** @file 核验 ShikigamiRosterCard 组合 @zaiji/ui Card、头像角标、技能胶囊状态与键盘交互。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ShikigamiRosterCard } from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** 挂载测试节点并返回清理函数。 */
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

describe("ShikigamiRosterCard", () => {
  it("组合 @zaiji/ui Card 渲染数量角标、式神名与满技能高亮胶囊，支持点击与键盘触发", () => {
    const onClick = vi.fn();
    const view = mount(
      <ShikigamiRosterCard
        heroId="612"
        name="笼梦祸津神"
        count={2}
        avatarSrc="/assets/shikigami/612.png"
        skillLevels={[5, 5, 5]}
        onClick={onClick}
      />,
    );
    const card = view.host.querySelector(
      ".z-card.z-shiki-roster-card",
    ) as HTMLElement;
    expect(card).toBeTruthy();
    expect(card.classList.contains("z-card-interactive")).toBe(true);
    expect(view.host.textContent).toContain("笼梦祸津神");
    expect(
      view.host.querySelector('[aria-label="持有 2 只"]')?.textContent,
    ).toBe("×2");
    const skillPill = view.host.querySelector(".z-shiki-roster-skill");
    expect(skillPill?.textContent).toBe("5/5/5");
    expect(skillPill?.getAttribute("data-maxed")).toBe("true");

    act(() => card.click());
    act(() => {
      card.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    });
    expect(onClick).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("未满技能显示普通胶囊，缺失技能时诚实展示兜底文案", () => {
    const view = mount(
      <ShikigamiRosterCard
        heroId="611"
        name="大天狗·高天铁羽"
        count={1}
        skillLevels={[2, 1, 1]}
      />,
    );
    const card = view.host.querySelector(
      ".z-card.z-shiki-roster-card",
    ) as HTMLElement;
    expect(card.classList.contains("z-card-interactive")).toBe(false);
    expect(
      view.host
        .querySelector(".z-shiki-roster-skill")
        ?.getAttribute("data-maxed"),
    ).toBe("false");
    expect(
      view.host.querySelector('[aria-label="大天狗·高天铁羽头像不可用"]'),
    ).toBeTruthy();

    view.rerender(
      <ShikigamiRosterCard
        heroId="400"
        name="未知测试式神"
        count={1}
        skillLevels={null}
      />,
    );
    expect(view.host.querySelector(".z-shiki-roster-skill")?.textContent).toBe(
      "技能未读取",
    );

    view.rerender(
      <ShikigamiRosterCard
        heroId="401"
        name="无技能测试"
        count={3}
        skillLevels={null}
        skillText="无技能记录"
      />,
    );
    expect(view.host.querySelector(".z-shiki-roster-skill")?.textContent).toBe(
      "无技能记录",
    );
    view.unmount();
  });
});
