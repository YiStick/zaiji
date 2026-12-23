/** @file 验证 @zaiji/game-assets 8 域局部同步、多号对比、资产藏品、画廊与绘卷背景组件。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  AccountRoleCapsule,
  AppearanceCard,
  CreatorPlatformCard,
  DuelRankBadge,
  FengmoMiniWindow,
  HonorBadgeCard,
  HunlingCard,
  MonitorLayoutCanvas,
  MultiAccountCompareDialog,
  RealmCardRecipeSlots,
  RealmCardTile,
  SceneBannerBackdrop,
  ScopedSyncControl,
  ShikigamiCard,
  ShikigamiThemeGallery,
} from "../src/index.ts";

describe("@zaiji/game-assets 账号同步、图鉴藏品与工作台工具组件", () => {
  it("完整渲染 8 域同步、多号对比弹框、式神藏品、主题画廊与 5 层绘卷背景", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <SceneBannerBackdrop
          bannerUrl="/assets/banners/demo.svg"
          particleTheme="maple"
        >
          <AccountRoleCapsule roleName="朝月" readStatus="ready" starred />
          <ScopedSyncControl
            selectedScopes={["souls", "shikigami"]}
            onToggleScope={() => undefined}
            onTriggerSync={() => undefined}
          />
          <MultiAccountCompareDialog
            open
            onClose={() => undefined}
            accounts={[{ id: "a1", name: "大号" }]}
            rows={[
              {
                metricLabel: "散件极速",
                valuesByAccount: { a1: { state: "ready", value: "+158.62" } },
              },
            ]}
          />
          <ShikigamiCard
            heroId="335"
            name="不知火"
            rarity="SSR"
            star={6}
            level={40}
            skillLevels={[5, 5, 5]}
          />
          <RealmCardTile
            id="c1"
            name="太鼓"
            star={6}
            hours={26}
            hourlyYieldText="9勾玉/h"
            selected
          />
          <RealmCardRecipeSlots
            slots={[{ name: "太阴", star: 4 }, null, null]}
            expectedOutputText="高星变异卡"
          />
          <DuelRankBadge tierName="大名士" stars={38} />
          <HunlingCard
            name="镇墓兽"
            star={5}
            traits={["3灭", "3星"]}
            boundOnmyoji="晴明"
          />
          <AppearanceCard
            id="ap1"
            title="蝶步韶华"
            categoryLabel="典藏皮肤"
            owned
          />
          <HonorBadgeCard
            name="百鬼之主"
            tierLabel="三阶"
            description="全图鉴达成"
            unlocked
          />
          <ShikigamiThemeGallery
            activeRecipeId="dream"
            onSelectRecipe={() => undefined}
          />
          <MonitorLayoutCanvas
            monitorName="主显示器"
            resolutionText="2560×1440"
            tiles={[
              {
                id: "t1",
                label: "窗口 1",
                xPct: 0,
                yPct: 0,
                wPct: 50,
                hPct: 50,
              },
            ]}
          />
          <CreatorPlatformCard
            authorName="攻略组"
            specialty="PVE 速刷"
            links={[
              {
                platform: "bilibili",
                linkKind: "direct-home",
                onOpen: () => undefined,
              },
            ]}
          />
          <FengmoMiniWindow
            items={[{ question: "不知火原名", answer: "阿离" }]}
          />
        </SceneBannerBackdrop>,
      );
    });

    expect(host.textContent).toContain("局部刷新 (2)");
    expect(document.body.textContent).toContain("+158.62");
    expect(host.textContent).toContain("还原系统默认");

    act(() => root.unmount());
    host.remove();
  });
});
