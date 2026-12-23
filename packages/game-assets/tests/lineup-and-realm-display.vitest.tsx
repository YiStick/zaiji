/** @file 验证阵容通用展示组件与结界卡纯展示三槽组件。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  LineupAvatar,
  LineupMemberCard,
  LineupMemberGrid,
  LineupMemberSummary,
  RealmCardIcon,
  RealmCardIdentity,
  RealmCardRecipeDisplay,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return {
    host,
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("@zaiji/game-assets 阵容与结界卡纯展示组件", () => {
  it("LineupAvatar / LineupMemberCard / LineupMemberGrid / LineupMemberSummary 完整渲染", () => {
    const view = mount(
      <div>
        <LineupMemberGrid
          label="魂王阵容"
          columns={5}
          density="compact"
          className="g-extra"
        >
          <LineupMemberCard
            name="天照"
            avatar="/assets/hero.png"
            density="compact"
            level={4}
            className="c-extra"
            action="一速输出"
            skills="5-5-5"
            loadout="海月火玉"
            speed="158"
          />
          <LineupMemberCard name="晴明" avatarKind="onmyoji" placeholder="阴" />
        </LineupMemberGrid>
        <LineupMemberSummary
          className="s-extra"
          members={[
            { id: "1", name: "天照", avatar: "/assets/hero.png" },
            { id: "2", name: "任意", placeholder: "任" },
          ]}
        />
        <LineupAvatar name="晴明" kind="onmyoji" />
      </div>,
    );
    expect(view.host.querySelector("h4.lineup-member-name")?.textContent).toBe(
      "天照",
    );
    expect(view.host.querySelector("h3.lineup-member-name")?.textContent).toBe(
      "晴明",
    );
    expect(view.host.querySelector('[data-columns="5"]')).toBeTruthy();
    expect(view.host.querySelectorAll(".lineup-summary-member")).toHaveLength(
      2,
    );
    view.unmount();
  });

  it("RealmCardIcon / RealmCardIdentity / RealmCardRecipeDisplay 覆盖双密度与折叠全名单", () => {
    const view = mount(
      <div>
        <RealmCardIcon name="未知卡" fallback="none" />
        <RealmCardIcon name="未知卡" fallback="placeholder" size="sm" />
        <RealmCardIcon name="食趣" decorative={false} />
        <RealmCardIdentity name="蜜意珍馐" size="md" className="id-extra" />
        <RealmCardRecipeDisplay
          variant="compact"
          label="紧凑配方"
          showDetailsToggle
          slots={[
            {
              star: 6,
              role: "base",
              previewNames: ["伞室内", "斗鱼", "鬼火烧", "葫芦酒"],
              candidateNames: ["伞室内", "斗鱼", "鬼火烧", "葫芦酒"],
            },
            {
              star: 1,
              previewNames: ["太阴符咒"],
              candidateNames: ["太阴符咒"],
            },
            { star: 1, previewNames: [], candidateNames: [] },
          ]}
        />
        <RealmCardRecipeDisplay
          variant="detailed"
          label="详情配方"
          slots={[
            {
              star: 5,
              role: "base",
              label: "主槽",
              previewNames: ["太鼓"],
              candidateNames: ["太鼓", "斗鱼"],
              caption: "自定义说明",
            },
            { star: 4, previewNames: ["未知卡"], candidateNames: ["太阴"] },
          ]}
        />
      </div>,
    );

    expect(
      view.host.querySelector('[aria-label="未知卡图标暂缺"]'),
    ).toBeTruthy();
    expect(view.host.querySelector('img[alt="食趣"]')).toBeTruthy();
    expect(view.host.textContent).toContain("4 种可选");
    expect(view.host.textContent).toContain("未勾选卡种");
    expect(view.host.textContent).toContain("自定义说明");
    expect(view.host.textContent).toContain("主槽 · 底卡");

    const img = view.host.querySelector('img[alt="食趣"]') as HTMLImageElement;
    act(() => img.dispatchEvent(new Event("error")));
    expect(view.host.querySelector('img[alt="食趣"]')).toBeNull();

    const collapseBtn = view.host.querySelector(
      ".rc-slot-options button",
    ) as HTMLButtonElement;
    act(() => collapseBtn.click());
    expect(collapseBtn.getAttribute("aria-expanded")).toBe("true");
    view.unmount();
  });
});
