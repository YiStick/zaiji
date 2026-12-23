/** @file 验证 ShikigamiThemeCard variant="compact" 零工程色码、五色色带、✓ 已启用与收藏交互。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  STYLE_DEFAULT_RECIPES,
  SYSTEM_APPEARANCE_RECIPE,
  type AppearanceRecipe,
} from "@zaiji/ui";
import { ShikigamiThemeCard, type ThemeGalleryVariant } from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const HEX_CODE_RE = /#[0-9A-Fa-f]{6}\b/;

describe("ShikigamiThemeCard variant='compact' 终端用户精简卡片", () => {
  it("不渲染 9 色 #HEX 工程网格，保留名称、单行副标题、5 色色带、✓ 已启用与收藏交互", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelect = vi.fn();
    const onToggleFavorite = vi.fn();
    const compactVariant: ThemeGalleryVariant = "compact";
    const dreamRecipe: AppearanceRecipe = {
      ...SYSTEM_APPEARANCE_RECIPE,
      id: "dream-compact",
      name: "笼梦绯影",
    };
    const neutralTagRecipe: AppearanceRecipe = {
      ...SYSTEM_APPEARANCE_RECIPE,
      id: "other-compact",
      name: "晴岚雪影",
    };

    act(() => {
      root.render(
        <div>
          <ShikigamiThemeCard
            variant={compactVariant}
            recipe={dreamRecipe}
            metaText="笼梦祸津神 · 最新实装 · 笼梦绯影"
            badgeLabel="SP"
            tagLabel="最新"
            active
            favorited={false}
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />
          <ShikigamiThemeCard
            variant="compact"
            recipe={neutralTagRecipe}
            metaText="白藏主 · 梦山狐影"
            badgeLabel="SSR"
            tagLabel="精选"
            active={false}
            favorited
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />
          <ShikigamiThemeCard
            variant="compact"
            recipe={STYLE_DEFAULT_RECIPES.glass}
            metaText="钴蓝、晴空青与冷岩净白"
            active={false}
            favorited={false}
            onSelect={onSelect}
            onToggleFavorite={onToggleFavorite}
          />
        </div>,
      );
    });

    const cards = Array.from(
      host.querySelectorAll<HTMLElement>(".z-theme-card"),
    );
    expect(cards).toHaveLength(3);
    expect(
      cards.every((c) => c.getAttribute("data-variant") === "compact"),
    ).toBe(true);
    expect(HEX_CODE_RE.test(host.textContent ?? "")).toBe(false);
    expect(host.querySelector('button[aria-label*="主色"]')).toBeNull();

    const ribbons = host.querySelectorAll(".z-theme-card-ribbon");
    expect(ribbons).toHaveLength(3);
    expect(ribbons[0]?.getAttribute("data-swatch-count")).toBe("5");
    expect(
      ribbons[0]?.querySelectorAll(".z-theme-card-ribbon-stop"),
    ).toHaveLength(5);

    expect(
      cards[0]?.querySelector(".z-theme-card-active-badge")?.textContent,
    ).toBe("✓ 已启用");
    expect(
      cards[0]?.querySelector(".z-theme-card-meta")?.getAttribute("title"),
    ).toBe("笼梦祸津神 · 最新实装 · 笼梦绯影");
    expect(cards[1]?.querySelector(".z-theme-card-active-badge")).toBeNull();
    expect(
      cards[1]
        ?.querySelector('button[aria-label="取消收藏"]')
        ?.getAttribute("data-active"),
    ).toBe("true");
    expect(cards[2]?.querySelector('button[aria-label*="收藏"]')).toBeNull();

    act(() => {
      cards[1]?.click();
      (
        cards[0]?.querySelector(
          'button[aria-label="收藏置顶"]',
        ) as HTMLButtonElement
      ).click();
    });
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith(neutralTagRecipe);
    expect(onToggleFavorite).toHaveBeenCalledWith("dream-compact");

    act(() => root.unmount());
    host.remove();
  });
});
