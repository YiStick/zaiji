/** @file 验证 7 品级明/暗双套色阶 WCAG ≥ 4.8:1、样式令牌无低对比度陷阱及画廊零重排 CLS 守卫。 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  STYLE_DEFAULT_RECIPES,
  compileAppearance,
  contrastRatio,
} from "@zaiji/ui";
import {
  AppearanceCard,
  GAME_RARITY_STYLES,
  SHIKIGAMI_THEME_ENTRIES,
  ShikigamiThemeGallery,
  type GameRarity,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** 7 品级明暗双套色阶 WCAG 最低安全对比度门槛（高于 AA 4.5:1 留足舍入裕度）。 */
const MIN_RARITY_CONTRAST = 4.8;

/** 亮色典型画布与和纸卡片底色样本（glass / journal / shiranui）。 */
const LIGHT_SURFACE_SAMPLES = [
  "#FFFFFF",
  "#FBF8F3",
  "#FAF3E4",
  "#F3EDE1",
  "#EFE8DB",
  "#E8EDF5",
  "#E3EDFF",
  "#FAE3DB",
  "#FBE3D9",
] as const;

/** 暗色典型画布与卡片底色样本（obsidian / dream / 浮层卡片）。 */
const DARK_SURFACE_SAMPLES = [
  "#141724",
  "#1B141C",
  "#1E2430",
  "#24211C",
  "#222738",
  "#2B2430",
  "#2D3244",
] as const;

const STYLES_DIR = resolve(import.meta.dirname, "../src/styles");

describe("@zaiji/game-assets 品级明暗双套对比度与领域样式守卫", () => {
  it("7 品级浅色字阶在宣纸/冷岩/编译表面均满足 WCAG ≥ 4.8:1", () => {
    const lightBgs = new Set<string>(LIGHT_SURFACE_SAMPLES);
    const lightRecipes = [
      STYLE_DEFAULT_RECIPES.glass,
      STYLE_DEFAULT_RECIPES.journal,
      ...SHIKIGAMI_THEME_ENTRIES.map((entry) => entry.recipe),
    ];
    for (const style of ["glass", "journal"] as const) {
      for (const recipe of lightRecipes) {
        const compiled = compileAppearance(style, recipe);
        for (const key of [
          "--z-bg-canvas",
          "--z-bg-surface",
          "--z-bg-recessed",
          "--z-bg-overlay",
        ]) {
          const val = compiled.cssVars[key];
          if (val?.startsWith("#")) lightBgs.add(val);
        }
      }
    }

    const rarities = Object.keys(GAME_RARITY_STYLES) as GameRarity[];
    expect(rarities).toHaveLength(7);
    for (const rarity of rarities) {
      const style = GAME_RARITY_STYLES[rarity];
      expect(style.textColor).toBe(style.glyphColor);
      for (const bg of lightBgs) {
        const ratio = contrastRatio(style.glyphColor, bg);
        expect(
          ratio,
          `浅色品级 ${rarity} (${style.glyphColor}) 在 ${bg} 上对比度不足`,
        ).toBeGreaterThanOrEqual(MIN_RARITY_CONTRAST);
      }
    }
  });

  it("7 品级暗色字阶在 obsidian/dream 暗卡片及全式神暗底均满足 WCAG ≥ 4.8:1", () => {
    const darkBgs = new Set<string>(DARK_SURFACE_SAMPLES);
    const darkRecipes = [
      STYLE_DEFAULT_RECIPES.obsidian,
      ...SHIKIGAMI_THEME_ENTRIES.map((entry) => entry.recipe),
    ];
    for (const recipe of darkRecipes) {
      const compiled = compileAppearance("obsidian", recipe);
      for (const key of [
        "--z-bg-canvas",
        "--z-bg-surface",
        "--z-bg-recessed",
        "--z-bg-overlay",
        "--z-brand-soft-bg",
      ]) {
        const val = compiled.cssVars[key];
        if (val?.startsWith("#")) darkBgs.add(val);
      }
    }

    const rarities = Object.keys(GAME_RARITY_STYLES) as GameRarity[];
    for (const rarity of rarities) {
      const style = GAME_RARITY_STYLES[rarity];
      for (const bg of darkBgs) {
        const ratio = contrastRatio(style.darkGlyphColor, bg);
        expect(
          ratio,
          `暗色品级 ${rarity} (${style.darkGlyphColor}) 在 ${bg} 上对比度不足`,
        ).toBeGreaterThanOrEqual(MIN_RARITY_CONTRAST);
      }
    }
  });

  it("领域样式表为 .z-rarity-glyph 补齐暗色提亮覆写且无白字落 --z-brand-accent 陷阱", () => {
    const domainCss = readFileSync(
      resolve(STYLES_DIR, "domain-components.css"),
      "utf8",
    );
    expect(domainCss).toContain('[data-style="obsidian"] .z-rarity-glyph');
    expect(domainCss).toContain('[data-color-scheme="dark"] .z-rarity-glyph');
    expect(domainCss).toContain('[data-scheme="dark"] .z-rarity-glyph');
    expect(domainCss).toContain('[data-style="obsidian"] .z-rarity-hero-name');
    expect(domainCss).toContain('[data-scheme="dark"] .z-rarity-hero-name');

    const avatarCss = readFileSync(
      resolve(STYLES_DIR, "role-avatar-switcher.css"),
      "utf8",
    );
    expect(avatarCss).not.toContain("--z-brand-accent");
    expect(avatarCss).toContain("--z-brand-btn-bg");
  });

  it("AppearanceCard 未收录态零文字降不透明度，ShikigamiThemeGallery 切风格三默认卡顺序恒定零重排", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    act(() => {
      root.render(
        <AppearanceCard
          id="skin-1"
          title="离岛夜樱"
          categoryLabel="典藏皮肤"
          owned={false}
        />,
      );
    });
    const card = host.querySelector<HTMLElement>('[data-owned="false"]');
    expect(card).toBeTruthy();
    expect(card?.style.opacity).toBe("");

    const readFirstThreeNames = (
      style: "glass" | "obsidian" | "journal",
    ): readonly string[] => {
      act(() => {
        root.render(
          <ShikigamiThemeGallery
            activeRecipeId={STYLE_DEFAULT_RECIPES[style].id}
            activeStyle={style}
            onSelectRecipe={() => undefined}
          />,
        );
      });
      const cards = Array.from(host.querySelectorAll<HTMLElement>(".z-card"));
      return cards.slice(0, 3).map((el) => el.textContent ?? "");
    };

    const glassOrder = readFirstThreeNames("glass");
    const obsidianOrder = readFirstThreeNames("obsidian");
    const journalOrder = readFirstThreeNames("journal");
    const expectedPrefixes = [
      STYLE_DEFAULT_RECIPES.glass.name,
      STYLE_DEFAULT_RECIPES.obsidian.name,
      STYLE_DEFAULT_RECIPES.journal.name,
    ];
    for (const order of [glassOrder, obsidianOrder, journalOrder]) {
      expect(order).toHaveLength(3);
      expectedPrefixes.forEach((prefix, idx) => {
        expect(order[idx]).toContain(prefix);
      });
    }

    act(() => root.unmount());
    host.remove();
  });
});
