/** @file 验证 @zaiji/ui 三大风格视觉反差、旧标识迁移、DOM 注入与外部配方校验。 */
import { describe, expect, it } from "vitest";
import {
  STYLE_DEFAULT_RECIPES,
  SYSTEM_APPEARANCE_RECIPE,
  TYPOGRAPHY_SCALE,
  Z_INDEX_TOKENS,
  applyAppearanceToElement,
  compileAppearance,
  getStyleDefaultRecipe,
  hexToOklch,
  isNeutralSurfaceId,
  isStyleDefaultRecipeId,
  normalizeDesignStyleId,
  parseAppearanceRecipe,
  resolveNeutralSurfacePreset,
  resolveRecipeSwatches,
} from "../src/index.ts";

describe("@zaiji/ui 三大风格差异、DOM 注入与外部配方校验", () => {
  it("锁定现代科技风、极简暗色风、平安京手账视觉反差与旧标识无损迁移", () => {
    expect(normalizeDesignStyleId("zen")).toBe("glass");
    expect(normalizeDesignStyleId("vault")).toBe("obsidian");
    expect(normalizeDesignStyleId("journal")).toBe("journal");
    expect(normalizeDesignStyleId("unknown")).toBe("glass");
    expect(resolveNeutralSurfacePreset("glass").id).toBe("slate");
    expect(resolveNeutralSurfacePreset("obsidian").id).toBe("zinc");
    expect(resolveNeutralSurfacePreset("journal").id).toBe("washi");
    expect(isNeutralSurfaceId("washi")).toBe(true);
    expect(isNeutralSurfaceId("invalid")).toBe(false);

    const glass = compileAppearance("glass", SYSTEM_APPEARANCE_RECIPE);
    const legacyZen = compileAppearance("zen", SYSTEM_APPEARANCE_RECIPE);
    const obsidian = compileAppearance("obsidian", SYSTEM_APPEARANCE_RECIPE);
    const legacyVault = compileAppearance("vault", SYSTEM_APPEARANCE_RECIPE);
    const journal = compileAppearance("journal", SYSTEM_APPEARANCE_RECIPE, {
      neutralSurface: "washi",
    });

    expect(legacyZen.style).toBe("glass");
    expect(legacyZen.cssVars).toEqual(glass.cssVars);
    expect(legacyVault.style).toBe("obsidian");
    expect(legacyVault.cssVars).toEqual(obsidian.cssVars);

    expect(glass.isDark).toBe(false);
    expect(hexToOklch(glass.cssVars["--z-bg-surface"]!).l).toBeGreaterThan(
      0.98,
    );
    expect(glass.cssVars["--z-highlight-solid"]).toBe("#38BDF8");
    expect(glass.cssVars["--z-muted-solid"]).toBe("#64748B");
    expect(glass.cssVars["--z-card-lip"]).toBe("transparent");
    expect(glass.cssVars["--z-glass-blur-topbar"]).toBe("16px");
    // 验证三大风格拥有独立默认 9 色配方且切换配方同步联动画布/侧栏/边框/图表
    expect(getStyleDefaultRecipe("glass").id).toBe("system");
    expect(getStyleDefaultRecipe("obsidian").id).toBe("system-obsidian");
    expect(getStyleDefaultRecipe("journal").id).toBe("system-journal");
    expect(isStyleDefaultRecipeId("system-obsidian")).toBe(true);
    expect(isStyleDefaultRecipeId("shiranui")).toBe(false);
    expect(resolveRecipeSwatches(STYLE_DEFAULT_RECIPES.journal)).toHaveLength(
      9,
    );
    const glassJournalRecipe = compileAppearance(
      "glass",
      STYLE_DEFAULT_RECIPES.journal,
    );
    expect(glassJournalRecipe.cssVars["--z-bg-canvas"]).not.toBe(
      glass.cssVars["--z-bg-canvas"],
    );
    expect(glassJournalRecipe.cssVars["--z-bg-shell"]).not.toBe(
      glass.cssVars["--z-bg-shell"],
    );
    expect(glassJournalRecipe.cssVars["--z-border-default"]).not.toBe(
      glass.cssVars["--z-border-default"],
    );
    expect(glassJournalRecipe.cssVars["--z-chart-1"]).not.toBe(
      glass.cssVars["--z-chart-1"],
    );

    expect(obsidian.isDark).toBe(true);
    expect(hexToOklch(obsidian.cssVars["--z-bg-canvas"]!).l).toBeLessThan(0.18);
    expect(obsidian.cssVars["--z-obsidian-top-glow"]).toContain(
      "linear-gradient",
    );

    expect(journal.isDark).toBe(false);
    expect(journal.cssVars["--z-card-lip"]).not.toBe("transparent");
    expect(journal.cssVars["--z-shadow-card"]).toContain("0 1px 0");
    expect(journal.cssVars["--z-bg-canvas"]).not.toBe(
      glass.cssVars["--z-bg-canvas"],
    );
  });

  it("applyAppearanceToElement 同步挂载风格、中性表面、几何圆角与密度属性", () => {
    const host = document.createElement("div");
    applyAppearanceToElement(host, {
      style: "obsidian",
      neutralSurface: "graphite",
      density: "compact",
      radius: "auto",
    });

    expect(host.classList.contains("zaiji-root")).toBe(true);
    expect(host.dataset.style).toBe("obsidian");
    expect(host.dataset.neutral).toBe("graphite");
    expect(host.dataset.colorScheme).toBe("dark");
    expect(host.dataset.density).toBe("compact");
    expect(host.dataset.radius).toBe("medium");
    expect(host.style.getPropertyValue("--z-pad-card")).toBe("16px");
    expect(host.style.getPropertyValue("--z-neutral-500")).toMatch(
      /^#[0-9A-Fa-f]{6}$/,
    );
    expect(Z_INDEX_TOKENS.raised).toBe(10);
    expect(Z_INDEX_TOKENS.sticky).toBe(100);
    expect(Z_INDEX_TOKENS.topbar).toBe(150);
    expect(Z_INDEX_TOKENS.sidebar).toBe(200);
    expect(Z_INDEX_TOKENS.sticky).toBeLessThan(Z_INDEX_TOKENS.topbar);
    expect(Z_INDEX_TOKENS.topbar).toBeLessThan(Z_INDEX_TOKENS.sidebar);
    expect(Z_INDEX_TOKENS.tour).toBe(650);
    expect(Object.keys(TYPOGRAPHY_SCALE)).toHaveLength(12);
  });

  it("parseAppearanceRecipe 严格拦截非法外部配方数据并支持可选 glow / neutral 字段", () => {
    expect(parseAppearanceRecipe(null)).toBeNull();
    expect(
      parseAppearanceRecipe({ id: "x", name: "缺色板", seeds: {} }),
    ).toBeNull();
    expect(
      parseAppearanceRecipe({
        id: "bad-glow",
        name: "非法光晕",
        seeds: {
          primary: "#2b6b4f",
          secondary: "#1c2b24",
          accent: "#68c49b",
          paper: "#f6fbf8",
          glow: "not-hex",
        },
      }),
    ).toBeNull();
    expect(
      parseAppearanceRecipe({
        id: "bad-neutral",
        name: "非法中性表面",
        seeds: {
          primary: "#2b6b4f",
          secondary: "#1c2b24",
          accent: "#68c49b",
          paper: "#f6fbf8",
          neutral: "unknown",
        },
      }),
    ).toBeNull();
    const valid = parseAppearanceRecipe({
      id: "custom-1",
      name: "青竹手笺",
      seeds: {
        primary: "#2b6b4f",
        secondary: "#1c2b24",
        accent: "#68c49b",
        highlight: "#e5c158",
        muted: "#6d8c7c",
        paper: "#f6fbf8",
        glow: "#8de0b8",
        neutral: "washi",
      },
    });
    expect(valid?.kind).toBe("custom");
    expect(valid?.seeds.primary).toBe("#2B6B4F");
    expect(valid?.seeds.highlight).toBe("#E5C158");
    expect(valid?.seeds.muted).toBe("#6D8C7C");
    expect(valid?.seeds.glow).toBe("#8DE0B8");
    expect(valid?.seeds.neutral).toBe("washi");
  });
});
