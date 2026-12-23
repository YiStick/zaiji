/** @file 验证像素字号引擎（12px–20px 常量、夹取、换算与 applyAppearanceToElement 兼容）。 */
import { describe, expect, it } from "vitest";
import {
  FONT_SIZE_PX_DEFAULT,
  FONT_SIZE_PX_MAX,
  FONT_SIZE_PX_MIN,
  FONT_SIZE_PX_PRESETS,
  applyAppearanceToElement,
  clampFontSizePx,
  fontScaleToSizePx,
  fontSizePxToScaleFactor,
  sizePxToFontScale,
} from "../src/index.ts";

describe("@zaiji/ui 像素字号引擎（12px–20px）", () => {
  it("fontSizePx 常量、夹取换算与 applyAppearanceToElement 精确像素/旧档位双轨兼容", () => {
    expect(FONT_SIZE_PX_MIN).toBe(12);
    expect(FONT_SIZE_PX_MAX).toBe(20);
    expect(FONT_SIZE_PX_DEFAULT).toBe(14);
    expect(FONT_SIZE_PX_PRESETS).toEqual([12, 13, 14, 15, 16, 18]);

    expect(clampFontSizePx(8)).toBe(12);
    expect(clampFontSizePx(25)).toBe(20);
    expect(clampFontSizePx(15.6)).toBe(16);
    expect(clampFontSizePx("18")).toBe(18);
    expect(clampFontSizePx(undefined)).toBe(14);
    expect(clampFontSizePx("invalid")).toBe(14);

    expect(fontScaleToSizePx("sm")).toBe(13);
    expect(fontScaleToSizePx("md")).toBe(14);
    expect(fontScaleToSizePx("lg")).toBe(15);
    expect(fontScaleToSizePx("xl")).toBe(16);
    expect(sizePxToFontScale(12)).toBe("sm");
    expect(sizePxToFontScale(14)).toBe("md");
    expect(sizePxToFontScale(15)).toBe("lg");
    expect(sizePxToFontScale(18)).toBe("xl");
    expect(fontSizePxToScaleFactor(14)).toBe(1);
    expect(fontSizePxToScaleFactor(18)).toBe(1.2857);

    const host = document.createElement("div");
    applyAppearanceToElement(host, { style: "glass", fontScale: "lg" });
    expect(host.dataset.fontScale).toBe("lg");
    expect(host.dataset.fontSize).toBe("15");
    expect(host.style.getPropertyValue("--z-font-scale")).toBe("1.08");
    expect(host.style.getPropertyValue("--z-font-size-px")).toBe("15px");

    applyAppearanceToElement(host, {
      style: "glass",
      fontScale: "sm",
      fontSizePx: 18,
    });
    expect(host.dataset.fontSize).toBe("18");
    expect(host.dataset.fontScale).toBe("xl");
    expect(host.style.getPropertyValue("--z-font-size-px")).toBe("18px");
    expect(host.style.getPropertyValue("--z-font-scale")).toBe("1.2857");
  });
});
