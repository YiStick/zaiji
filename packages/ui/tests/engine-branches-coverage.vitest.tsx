/** @file 补齐 @zaiji/ui 外观引擎（配方缺省派生、解析校验、对比度护栏与 OKLCH 边界）全分支单测。 */
import { describe, expect, it } from "vitest";
import {
  buildSharedStyleVars,
  resolveSystemSeeds,
} from "../src/engine/compile-shared.ts";
import { ensureSolidButtonPair } from "../src/engine/contrast.ts";
import { oklchToHex } from "../src/engine/oklch.ts";
import {
  compileAppearance,
  createSeedAppearanceRecipe,
  parseAppearanceRecipe,
  resolveRecipeSwatches,
  type AppearanceRecipe,
} from "../src/index.ts";

/** 仅含 4 枚基础种子的最小兼容配方（省略 surface / canvas / border / highlight / muted / glow）。 */
const MINIMAL_FOUR_SEED_RECIPE: AppearanceRecipe = {
  id: "legacy-four-seed",
  kind: "custom",
  name: "四基因兼容配方",
  seeds: {
    primary: "#2563EB",
    secondary: "#1E293B",
    accent: "#0EA5E9",
    paper: "#F8FAFC",
  },
};

/** 零色度灰底配方（触发手账风格中性色相回退分支）。 */
const ACHROMATIC_JOURNAL_RECIPE: AppearanceRecipe = {
  id: "achromatic-journal",
  kind: "custom",
  name: "素灰手账",
  seeds: {
    primary: "#334155",
    secondary: "#222222",
    accent: "#64748B",
    paper: "#F5F5F5",
    canvas: "#F5F5F5",
    surface: "#FAFAFA",
  },
};

describe("@zaiji/ui 外观引擎缺省派生与护栏边界分支", () => {
  it("覆盖四基因配方 9 色卡派生、resolveSystemSeeds 与无主题图表色回退", () => {
    const swatches = resolveRecipeSwatches(MINIMAL_FOUR_SEED_RECIPE);
    expect(swatches).toHaveLength(9);
    expect(swatches.find((item) => item.key === "surface")?.color).toBe(
      "#F8FAFC",
    );
    expect(swatches.find((item) => item.key === "highlight")?.color).toBe(
      "#0EA5E9",
    );
    expect(swatches.find((item) => item.key === "muted")?.color).toBe(
      "#1E293B",
    );
    expect(swatches.find((item) => item.key === "glow")?.color).toBe("#0EA5E9");

    const resolved = resolveSystemSeeds(MINIMAL_FOUR_SEED_RECIPE.seeds);
    expect(resolved.surfaceSeed).toBe("#F8FAFC");
    expect(resolved.canvasSeed).toMatch(/^#[0-9A-F]{6}$/);
    expect(resolved.borderSeed).toMatch(/^#[0-9A-F]{6}$/);
    expect(resolved.highlightHex).toBe("#0EA5E9");
    expect(resolved.glowHex).toBe("#0EA5E9");

    const lightVars = buildSharedStyleVars("glass", false);
    expect(lightVars["--z-chart-1"]).toMatch(/^#[0-9A-Fa-f]{6}$/);
    const darkVars = buildSharedStyleVars("obsidian", true);
    expect(darkVars["--z-chart-1"]).toMatch(/^#[0-9A-Fa-f]{6}$/);

    const defaultCompiled = compileAppearance("journal");
    expect(defaultCompiled.style).toBe("journal");
    expect(defaultCompiled.recipeId).toBe("system-journal");

    const grayCompiled = compileAppearance(
      "journal",
      ACHROMATIC_JOURNAL_RECIPE,
    );
    expect(grayCompiled.cssVars["--z-bg-canvas"]).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it("覆盖 createSeedAppearanceRecipe 缺省点缀与 parseAppearanceRecipe 全可选字段", () => {
    const seedRecipe = createSeedAppearanceRecipe("#2563eb");
    expect(seedRecipe.seeds.accent).toBe("#2563EB");
    expect(seedRecipe.seeds.neutral).toBe("slate");

    expect(
      parseAppearanceRecipe({
        id: "blank-name",
        name: "   ",
        seeds: MINIMAL_FOUR_SEED_RECIPE.seeds,
      }),
    ).toBeNull();
    expect(
      parseAppearanceRecipe({
        id: "null-seeds",
        name: "无种子",
        seeds: null,
      }),
    ).toBeNull();

    const parsed = parseAppearanceRecipe({
      id: "  full-nine  ",
      kind: "preset",
      name: "  完整九色  ",
      subtitle: "副标题说明",
      badge: "精选",
      seeds: {
        primary: "#2563eb",
        secondary: "#0f172a",
        accent: "#0ea5e9",
        paper: "#f8fafc",
        canvas: "#edf3fa",
        surface: "#f8fafc",
        border: "#cbd5e1",
        neutral: "slate",
      },
    });
    expect(parsed?.kind).toBe("preset");
    expect(parsed?.subtitle).toBe("副标题说明");
    expect(parsed?.badge).toBe("精选");
    expect(parsed?.seeds.canvas).toBe("#EDF3FA");
    expect(parsed?.seeds.surface).toBe("#F8FAFC");
    expect(parsed?.seeds.border).toBe("#CBD5E1");
  });

  it("覆盖 ensureSolidButtonPair 三分支自适应与 oklchToHex 极黑极白边界", () => {
    expect(oklchToHex(0, 0.12, 220)).toBe("#000000");
    expect(oklchToHex(1, 0.12, 220)).toBe("#FFFFFF");

    // 深底满足白字直接通过
    const darkDirect = ensureSolidButtonPair("#1A1A2E", 4.65, false);
    expect(darkDirect).toEqual({ bg: "#1A1A2E", fg: "#FFFFFF" });

    // 中灰偏暗底不满足超高对比度阈值时自动向更深方向压暗并配白字
    const fallbackWhite = ensureSolidButtonPair("#606060", 9.0, false);
    expect(fallbackWhite.fg).toBe("#FFFFFF");
    expect(fallbackWhite.bg).not.toBe("#606060");

    // 中灰偏亮底不满足超高对比度阈值时自动向更亮方向提亮并配深墨字
    const fallbackDark = ensureSolidButtonPair("#888888", 9.0, false);
    expect(fallbackDark.fg).toBe("#10141E");
    expect(fallbackDark.bg).not.toBe("#888888");
  });
});
