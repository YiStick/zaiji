/** @file 验证 ShikigamiThemeGallery 双变体（compact / detailed）、三风格切序恒定与分组筛选。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import {
  STYLE_DEFAULT_RECIPES,
  SYSTEM_APPEARANCE_RECIPE,
  type AppearanceRecipe,
  type DesignStyleId,
} from "@zaiji/ui";
import { ShikigamiThemeGallery } from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const HEX_CODE_RE = /#[0-9A-Fa-f]{6}\b/;

describe("ShikigamiThemeGallery 双变体与三风格切换稳定性", () => {
  it("compact 模式零 #HEX 工程色码，切风格顺序恒定，支持分组筛选、收藏、选中与还原风格默认", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const onSelectRecipe = vi.fn();
    const onToggleFavorite = vi.fn();
    const customRecipes: readonly AppearanceRecipe[] = [
      {
        ...SYSTEM_APPEARANCE_RECIPE,
        id: "custom-no-sub",
        name: "自定义素笺",
        subtitle: undefined,
      },
    ];

    const renderWithStyle = (style: DesignStyleId, activeRecipeId: string) => {
      act(() => {
        root.render(
          <ShikigamiThemeGallery
            variant="compact"
            activeStyle={style}
            activeRecipeId={activeRecipeId}
            favoriteIds={["shiranui"]}
            customRecipes={customRecipes}
            onSelectRecipe={onSelectRecipe}
            onToggleFavorite={onToggleFavorite}
          />,
        );
      });
    };

    const readCardOrder = () =>
      Array.from(host.querySelectorAll<HTMLElement>(".z-theme-card-name")).map(
        (el) => el.textContent,
      );

    renderWithStyle("glass", "system");
    expect(host.textContent).toContain("主题配色");
    expect(HEX_CODE_RE.test(host.textContent ?? "")).toBe(false);
    const glassOrder = readCardOrder();
    expect(glassOrder.length).toBeGreaterThanOrEqual(11);

    renderWithStyle("obsidian", "system-obsidian");
    expect(readCardOrder()).toEqual(glassOrder);
    expect(
      host.querySelector(
        '.z-theme-card[data-selected="true"] .z-theme-card-name',
      )?.textContent,
    ).toBe("曜夜星靛");

    renderWithStyle("journal", "system-journal");
    expect(readCardOrder()).toEqual(glassOrder);

    act(() => {
      const resetBtn = Array.from(host.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("还原系统默认"),
      );
      resetBtn?.click();
      (
        host.querySelector('button[aria-label="取消收藏"]') as HTMLButtonElement
      ).click();
      const radios = Array.from(
        host.querySelectorAll<HTMLElement>('[role="radio"]'),
      );
      for (const label of ["人气式神", "最新式神", "系统与自定义"]) {
        radios.find((el) => el.textContent?.includes(label))?.click();
      }
    });

    expect(onSelectRecipe).toHaveBeenCalledWith(STYLE_DEFAULT_RECIPES.journal);
    expect(onToggleFavorite).toHaveBeenCalledWith("shiranui");
    expect(host.textContent).toContain("自定义配色方案");

    act(() => root.unmount());
    host.remove();
  });

  it("默认 detailed 模式完整保留 9 色 3×3 工程色板与 #HEX 色码，零回归", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <ShikigamiThemeGallery
          activeRecipeId="system"
          onSelectRecipe={() => undefined}
        />,
      );
    });

    expect(
      host.querySelector(".z-theme-gallery")?.getAttribute("data-variant"),
    ).toBe("detailed");
    expect(host.textContent).toContain("9 色主题画廊");
    expect(HEX_CODE_RE.test(host.textContent ?? "")).toBe(true);
    expect(host.querySelectorAll('button[aria-label*="主色"]').length).toBe(11);

    act(() => root.unmount());
    host.remove();
  });
});
