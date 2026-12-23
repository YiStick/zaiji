/** @file 验证 @zaiji/ui 三风格 × 8 种子 × 6 中性表面（144 组正交矩阵）WCAG 2.1 全通道对比度护栏。 */
import { describe, expect, it } from "vitest";
import {
  DESIGN_STYLE_META,
  NEUTRAL_SURFACE_PRESETS,
  SEED_COLOR_PRESETS,
  WCAG_CONTRAST_GUARDRAILS,
  compileAppearance,
  contrastRatio,
  createSeedAppearanceRecipe,
} from "../src/index.ts";

/** 从 CSS 渐变字符串中提取全部 #RRGGBB 停点色值。 */
function extractHexStops(gradient: string): readonly string[] {
  return gradient.match(/#[0-9A-Fa-f]{6}/g) ?? [];
}

describe("@zaiji/ui 种子基因 × 中性表面 OKLCH 对比度矩阵", () => {
  it("3 种设计风格 × 8 枚种子基因 × 6 大中性表面（144 组正交矩阵）全数通过 WCAG 2.1 ≥ 4.5:1 护栏", () => {
    expect(DESIGN_STYLE_META.map((s) => s.id)).toEqual([
      "glass",
      "obsidian",
      "journal",
    ]);
    expect(DESIGN_STYLE_META[0]?.name).toBe("现代科技风");
    expect(NEUTRAL_SURFACE_PRESETS).toHaveLength(6);
    expect(SEED_COLOR_PRESETS).toHaveLength(8);

    for (const styleMeta of DESIGN_STYLE_META) {
      for (const seed of SEED_COLOR_PRESETS) {
        for (const neutral of NEUTRAL_SURFACE_PRESETS) {
          const recipe = createSeedAppearanceRecipe(
            seed.primary,
            neutral.id,
            seed.accent,
            seed.name,
          );
          const compiled = compileAppearance(styleMeta.id, recipe);
          const { cssVars } = compiled;
          expect(compiled.neutralSurface).toBe(neutral.id);
          expect(cssVars["--z-brand-500"]).toMatch(/^#[0-9A-Fa-f]{6}$/);
          expect(cssVars["--z-neutral-500"]).toMatch(/^#[0-9A-Fa-f]{6}$/);
          expect(cssVars["--z-bg-elevated"]).toMatch(/^#[0-9A-Fa-f]{6}$/);

          const bgSurface = cssVars["--z-bg-surface"]!;
          const bgCanvas = cssVars["--z-bg-canvas"]!;
          const bgShell = cssVars["--z-bg-shell"]!;
          const bgRecessed = cssVars["--z-bg-recessed"]!;
          const bgOverlay = cssVars["--z-bg-overlay"]!;
          const bgHover = cssVars["--z-bg-hover"]!;
          const bgActive = cssVars["--z-bg-active"]!;
          const brandSoftBg = cssVars["--z-brand-soft-bg"]!;
          const brandSoftHover = cssVars["--z-brand-soft-hover"]!;
          const accentSoftBg = cssVars["--z-accent-soft-bg"]!;

          const allSurfaces = [
            bgSurface,
            bgCanvas,
            bgShell,
            bgRecessed,
            bgOverlay,
            brandSoftBg,
          ];
          const checks: (readonly [string, string, number])[] = [
            [
              cssVars["--z-border-input"]!,
              bgSurface,
              WCAG_CONTRAST_GUARDRAILS.inputBorder,
            ],
            [
              cssVars["--z-btn-primary-fg"]!,
              cssVars["--z-brand-btn-bg"]!,
              WCAG_CONTRAST_GUARDRAILS.onBrandButton,
            ],
            [
              cssVars["--z-btn-primary-fg"]!,
              cssVars["--z-brand-btn-hover"]!,
              WCAG_CONTRAST_GUARDRAILS.onBrandButton,
            ],
            [
              cssVars["--z-btn-primary-fg"]!,
              cssVars["--z-brand-btn-active"]!,
              WCAG_CONTRAST_GUARDRAILS.onBrandButton,
            ],
            [
              cssVars["--z-danger-btn-fg"]!,
              cssVars["--z-danger-btn-bg"]!,
              WCAG_CONTRAST_GUARDRAILS.onBrandButton,
            ],
            [
              cssVars["--z-danger-btn-fg"]!,
              cssVars["--z-btn-danger-hover"]!,
              WCAG_CONTRAST_GUARDRAILS.onBrandButton,
            ],
            [
              cssVars["--z-accent-btn-fg"]!,
              cssVars["--z-accent-btn-bg"]!,
              WCAG_CONTRAST_GUARDRAILS.onBrandButton,
            ],
            [
              cssVars["--z-accent-btn-fg"]!,
              cssVars["--z-accent-solid"]!,
              WCAG_CONTRAST_GUARDRAILS.onBrandButton,
            ],
            [
              cssVars["--z-brand-primary"]!,
              brandSoftHover,
              WCAG_CONTRAST_GUARDRAILS.brandText,
            ],
            [
              cssVars["--z-brand-primary"]!,
              bgHover,
              WCAG_CONTRAST_GUARDRAILS.brandText,
            ],
            [
              cssVars["--z-brand-primary"]!,
              bgActive,
              WCAG_CONTRAST_GUARDRAILS.brandText,
            ],
            [
              cssVars["--z-accent-fg"]!,
              accentSoftBg,
              WCAG_CONTRAST_GUARDRAILS.accentText,
            ],
          ];
          for (const bg of allSurfaces) {
            checks.push(
              [
                cssVars["--z-text-1"]!,
                bg,
                WCAG_CONTRAST_GUARDRAILS.textPrimary,
              ],
              [
                cssVars["--z-text-2"]!,
                bg,
                WCAG_CONTRAST_GUARDRAILS.textSecondary,
              ],
              [cssVars["--z-text-3"]!, bg, WCAG_CONTRAST_GUARDRAILS.textMuted],
              [
                cssVars["--z-brand-primary"]!,
                bg,
                WCAG_CONTRAST_GUARDRAILS.brandText,
              ],
            );
          }
          for (const bg of [bgSurface, bgCanvas, bgShell, bgRecessed]) {
            checks.push([
              cssVars["--z-accent-fg"]!,
              bg,
              WCAG_CONTRAST_GUARDRAILS.accentText,
            ]);
          }
          const gradStops = extractHexStops(cssVars["--z-brand-gradient"]!);
          expect(gradStops.length).toBeGreaterThanOrEqual(2);
          for (const stop of gradStops) {
            checks.push([
              cssVars["--z-text-on-brand"]!,
              stop,
              WCAG_CONTRAST_GUARDRAILS.onBrandButton,
            ]);
          }
          for (const [fg, bg, min] of checks) {
            expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(min);
          }
        }
      }
    }
  });
});
