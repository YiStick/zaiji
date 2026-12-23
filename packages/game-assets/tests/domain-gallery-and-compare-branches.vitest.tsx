/** @file 验证 @zaiji/game-assets 藏品卡片、动态绘卷、配方画廊与多号对比分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { SYSTEM_APPEARANCE_RECIPE } from "@zaiji/ui";
import {
  AppearanceCard,
  CreatorPlatformCard,
  DuelRankBadge,
  FengmoMiniWindow,
  HonorBadgeCard,
  HunlingCard,
  MultiAccountCompareDialog,
  RealmCardRecipeSlots,
  RealmCardTile,
  ResourceCounter,
  SceneBannerBackdrop,
  ShikigamiCard,
  ShikigamiThemeGallery,
  type AccountCompareRow,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/game-assets 藏品、绘卷与配方画廊分支核验", () => {
  it("覆盖藏品徽章卡、多号对比缺省格、动态绘卷三档纱幕与配方画廊选中星标分支", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelectTile = vi.fn();
    const onSelectRecipe = vi.fn();
    const onFav = vi.fn();
    const custom = [
      {
        ...SYSTEM_APPEARANCE_RECIPE,
        id: "c1",
        name: "自定义A",
        subtitle: undefined,
      },
    ];
    const rows: readonly AccountCompareRow[] = [
      {
        metricLabel: "勾玉",
        valuesByAccount: { a1: { state: "ready" } },
      },
      {
        metricLabel: "体力",
        valuesByAccount: {
          a1: { state: "failed" },
          a2: { state: "unread" },
        },
      },
    ];

    act(() => {
      root.render(
        <div>
          <ShikigamiCard
            heroId="330"
            name="不知火"
            rarity="SSR"
            star={6}
            level={40}
            skillLevels={[5, 5, 5]}
            onClick={() => undefined}
          />
          <ResourceCounter label="未知项" state="unknown" />
          <ResourceCounter label="失败项" state="failed" />
          <RealmCardTile
            id="t1"
            name="太鼓"
            star={6}
            hours={26}
            hourlyYieldText="67/h"
            selected
            onSelect={onSelectTile}
          />
          <RealmCardTile
            id="t2"
            name="斗鱼"
            star={5}
            hours={20}
            hourlyYieldText="45/h"
          />
          <RealmCardRecipeSlots
            slots={[{ name: "太鼓", star: 6 }, null, null]}
            expectedOutputText="变异"
          />
          <DuelRankBadge tierName="名士" stars={12} score={2800} />
          <DuelRankBadge tierName="一段" />
          {[true, false].map((flag) => (
            <div key={String(flag)}>
              <HunlingCard
                name="契灵"
                star={5}
                traits={["暴伤"]}
                boundOnmyoji={flag ? "晴明" : undefined}
              />
              <AppearanceCard
                id={`a-${flag}`}
                title="皮肤"
                categoryLabel="典藏"
                owned={flag}
              />
              <HonorBadgeCard
                name="印记"
                tierLabel="金"
                description="说明"
                unlocked={flag}
              />
              <SceneBannerBackdrop
                bannerUrl="/bg.png"
                veil={flag ? "immersive" : "off"}
                paused={!flag}
                particleTheme={flag ? "maple" : "none"}
              />
            </div>
          ))}
          <CreatorPlatformCard
            authorName="作者"
            specialty="斗技"
            links={[
              {
                platform: "weibo",
                linkKind: "site-search",
                onOpen: () => undefined,
              },
            ]}
          />
          <FengmoMiniWindow
            defaultQuery="神龙"
            opacityTier="airy"
            items={[{ question: "晴明的御灵？", answer: "神龙" }]}
          />
          <ShikigamiThemeGallery
            activeRecipeId="dream"
            favoriteIds={["dream"]}
            customRecipes={custom}
            onSelectRecipe={onSelectRecipe}
            onToggleFavorite={onFav}
          />
          <MultiAccountCompareDialog
            open
            onClose={() => undefined}
            accounts={[
              { id: "a1", name: "号1" },
              { id: "a2", name: "号2" },
            ]}
            rows={rows}
          />
        </div>,
      );
    });

    const clickables = Array.from(
      host.querySelectorAll<HTMLElement>('[role="button"], button'),
    );
    act(() => {
      clickables.find((b) => b.textContent?.includes("搜答"))!.click();
      clickables
        .find(
          (b) =>
            b.textContent?.includes("6★ 太鼓") &&
            b.getAttribute("role") === "button",
        )!
        .click();
      clickables.find((b) => b.textContent?.includes("自定义A"))!.click();
      clickables.find((b) => b.textContent?.includes("还原系统默认"))!.click();
      (
        host.querySelector('button[aria-label="取消收藏"]') as HTMLButtonElement
      ).click();
      (
        host.querySelector('button[aria-label="收藏置顶"]') as HTMLButtonElement
      ).click();
      const scopeRadios = Array.from(
        host.querySelectorAll<HTMLElement>('[role="radio"]'),
      );
      for (const label of ["人气式神", "最新式神", "系统与自定义"]) {
        scopeRadios.find((el) => el.textContent?.includes(label))?.click();
      }
    });

    expect(onSelectTile).toHaveBeenCalledWith("t1");
    expect(onSelectRecipe).toHaveBeenCalled();
    expect(onFav).toHaveBeenCalledWith("dream");
    expect(host.querySelector('button[aria-label="导出配方 JSON"]')).toBeNull();
    expect(document.body.textContent).toContain("未知");

    act(() => root.unmount());
    host.remove();
  });
});
