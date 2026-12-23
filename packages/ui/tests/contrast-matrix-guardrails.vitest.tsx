/** @file 3 风格 × 11 套（3 默认 + 8 式神 9 色）完整配色对比度护栏与组件零透明度衰减单测。 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  Button,
  DESIGN_STYLE_META,
  FilterChip,
  NavMenu,
  STYLE_DEFAULT_RECIPES,
  Tabs,
  WCAG_CONTRAST_GUARDRAILS,
  compileAppearance,
  compositeHexOver,
  contrastRatio,
  ensureSolidButtonPair,
  type AppearanceRecipe,
} from "../src/index.ts";
import { SHIKIGAMI_NINE_ROLE_FIXTURES } from "./fixtures/shikigami-nine-role-fixtures.ts";

describe("@zaiji/ui 全式神 9 色配方对比度与零透明度衰减护栏", () => {
  it("3 风格 × (3 风格默认 + 8 套式神 9 色配方 = 33 组) 全部实测对比度 ≥ 4.6:1", () => {
    const allRecipes: readonly AppearanceRecipe[] = [
      STYLE_DEFAULT_RECIPES.glass,
      STYLE_DEFAULT_RECIPES.obsidian,
      STYLE_DEFAULT_RECIPES.journal,
      ...SHIKIGAMI_NINE_ROLE_FIXTURES,
    ];
    let minMeasured = Number.POSITIVE_INFINITY;

    for (const styleMeta of DESIGN_STYLE_META) {
      for (const recipe of allRecipes) {
        const { cssVars } = compileAppearance(styleMeta.id, recipe);
        const bgCanvas = cssVars["--z-bg-canvas"]!;
        const bgShell = cssVars["--z-bg-shell"]!;
        const bgSurface = cssVars["--z-bg-surface"]!;
        const bgRecessed = cssVars["--z-bg-recessed"]!;
        const bgOverlay = cssVars["--z-bg-overlay"]!;
        const brandSoft = cssVars["--z-brand-soft-bg"]!;
        const auraAlpha =
          styleMeta.id === "obsidian"
            ? 0.13
            : styleMeta.id === "journal"
              ? 0.08
              : 0.11;
        const auraBrand = compositeHexOver(
          cssVars["--z-brand-primary"]!,
          auraAlpha,
          bgCanvas,
        );

        const pairs: readonly (readonly [string, string])[] = [
          [cssVars["--z-brand-primary"]!, brandSoft],
          [cssVars["--z-brand-primary"]!, cssVars["--z-brand-soft-hover"]!],
          [cssVars["--z-brand-primary"]!, bgSurface],
          [cssVars["--z-brand-primary"]!, bgCanvas],
          [cssVars["--z-brand-primary"]!, bgShell],
          [cssVars["--z-brand-primary"]!, bgRecessed],
          [cssVars["--z-text-3"]!, bgCanvas],
          [cssVars["--z-text-3"]!, bgShell],
          [cssVars["--z-text-3"]!, bgSurface],
          [cssVars["--z-text-3"]!, bgRecessed],
          [cssVars["--z-text-3"]!, bgOverlay],
          [cssVars["--z-text-3"]!, brandSoft],
          [cssVars["--z-text-3"]!, auraBrand],
          [cssVars["--z-btn-primary-fg"]!, cssVars["--z-brand-btn-bg"]!],
          [cssVars["--z-btn-primary-fg"]!, cssVars["--z-brand-btn-hover"]!],
          [cssVars["--z-danger-btn-fg"]!, cssVars["--z-danger-btn-bg"]!],
          [cssVars["--z-danger-btn-fg"]!, cssVars["--z-btn-danger-hover"]!],
          [cssVars["--z-accent-btn-fg"]!, cssVars["--z-accent-btn-bg"]!],
          [cssVars["--z-accent-fg"]!, cssVars["--z-accent-soft-bg"]!],
          [cssVars["--z-accent-fg"]!, bgSurface],
          [cssVars["--z-success-fg"]!, cssVars["--z-success-bg"]!],
          [cssVars["--z-warning-fg"]!, cssVars["--z-warning-bg"]!],
          [cssVars["--z-danger-fg"]!, cssVars["--z-danger-bg"]!],
          [cssVars["--z-info-fg"]!, cssVars["--z-info-bg"]!],
        ];
        for (const [fg, bg] of pairs) {
          const ratio = contrastRatio(fg, bg);
          if (ratio < minMeasured) minMeasured = ratio;
          expect(ratio).toBeGreaterThanOrEqual(4.6);
        }
      }
    }
    expect(minMeasured).toBeGreaterThanOrEqual(
      WCAG_CONTRAST_GUARDRAILS.textMuted,
    );
  });

  it("ensureSolidButtonPair 在中灰死区自动避让并确保 ≥ 4.65:1", () => {
    const mid = ensureSolidButtonPair("#767676", 4.65, false);
    expect(contrastRatio(mid.fg, mid.bg)).toBeGreaterThanOrEqual(4.65);
    const cyan = ensureSolidButtonPair("#22D3EE", 4.65, false);
    expect(cyan.fg).toBe("#10141E");
    expect(contrastRatio(cyan.fg, cyan.bg)).toBeGreaterThanOrEqual(4.65);
  });

  it("FilterChip / Tabs / NavMenu 计数与 Button 变体不使用压暗对比度的内联透明度", () => {
    const { container } = render(
      <div>
        <FilterChip active count={42}>
          SSR
        </FilterChip>
        <Tabs
          value="a"
          onChange={() => undefined}
          items={[{ id: "a", label: "全部", badge: 12 }]}
        />
        <NavMenu
          activeId="home"
          onSelect={() => undefined}
          items={[
            { id: "home", label: "工作台", icon: <span>*</span>, badge: 5 },
          ]}
        />
        <Button variant="danger">删除</Button>
      </div>,
    );
    const nums = container.querySelectorAll<HTMLElement>(".z-num");
    expect(nums.length).toBeGreaterThanOrEqual(3);
    for (const el of nums) {
      expect(el.style.opacity).toBe("");
    }
  });
});
