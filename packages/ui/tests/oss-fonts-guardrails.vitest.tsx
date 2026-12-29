/** @file 验证五档 SIL OFL 1.1 开源字风 CSS 自定义属性无环路、静态/可变字重声明与资产就绪。 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FONT_FAMILY_TOKENS } from "../src/index.ts";

describe("开源五档字风 CSS 环路与字重契约护栏", () => {
  it("tokens-foundation.css 拆出不可变底座 --z-font-sans-base，阻断 mono/rounded 环路", () => {
    const tokensCss = readFileSync(
      resolve(__dirname, "../src/styles/tokens-foundation.css"),
      "utf8",
    );
    const baseResetCss = readFileSync(
      resolve(__dirname, "../src/styles/base-reset.css"),
      "utf8",
    );
    expect(tokensCss).toContain("--z-font-sans-base:");
    expect(tokensCss).toContain("--z-font-sans: var(--z-font-sans-base);");
    expect(tokensCss).toContain("var(--z-font-sans-base), monospace;");
    expect(tokensCss).not.toMatch(
      /--z-font-(?:mono|rounded):[^;]*var\(--z-font-sans\)/,
    );
    expect(baseResetCss).toContain('.zaiji-root[data-font-style="mono"]');
    expect(FONT_FAMILY_TOKENS.mono).toContain("var(--z-font-sans-base)");
    expect(FONT_FAMILY_TOKENS.rounded).toContain("var(--z-font-sans-base)");
    expect(FONT_FAMILY_TOKENS.mono).not.toContain("var(--z-font-sans)");
    expect(FONT_FAMILY_TOKENS.rounded).not.toContain("var(--z-font-sans)");
  });

  it("可变字体声明 400 700、静态中文字体声明单值 400，且 6 份 WOFF2 实体文件齐全", () => {
    const fontsCss = readFileSync(
      resolve(__dirname, "../src/styles/fonts-onmyoji.css"),
      "utf8",
    );
    for (const staticFamily of [
      "ZaijiWenKai",
      "ZaijiBrush",
      "ZaijiFangsong",
      "ZaijiMarker",
    ]) {
      expect(fontsCss).toMatch(
        new RegExp(
          `font-family:\\s*"${staticFamily}";[^}]*?font-weight:\\s*400;`,
        ),
      );
    }
    for (const varFamily of ["ZaijiInterNum", "ZaijiMonoNum"]) {
      expect(fontsCss).toMatch(
        new RegExp(
          `font-family:\\s*"${varFamily}";[^}]*?font-weight:\\s*400 700;`,
        ),
      );
    }
    for (const file of [
      "inter-num.woff2",
      "jetbrains-mono.woff2",
      "wenkai-screen.woff2",
      "mashanzheng-brush.woff2",
      "zhuque-fangsong.woff2",
      "marker-gothic.woff2",
    ]) {
      expect(existsSync(resolve(__dirname, "../assets/fonts", file))).toBe(
        true,
      );
    }
  });
});
