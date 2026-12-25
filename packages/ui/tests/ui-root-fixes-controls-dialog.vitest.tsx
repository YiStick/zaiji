/** @file 验证 @zaiji/ui 底层根治：Button size="auto"、Input variant="bare" 与 Dialog --z-dialog-width 契约。 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button, ChoiceMenu, Dialog, Input } from "../src/index.ts";

const STYLES_DIR = resolve(import.meta.dirname, "../src/styles");

describe("@zaiji/ui 按钮/输入框/弹框底层根治契约", () => {
  it("#6 Button size='auto' 输出 .z-btn-auto，且常规按钮以 min-height 防压扁、圆形按钮保持固定宽高", () => {
    render(
      <Button size="auto" variant="ghost">
        <span>标题行</span>
        <span>副标题行</span>
      </Button>,
    );
    const btn = screen.getByRole("button", { name: /标题行/ });
    expect(btn.className).toContain("z-btn-auto");
    expect(btn.className).toContain("z-btn-ghost");

    const css = readFileSync(
      resolve(STYLES_DIR, "primitives-controls.css"),
      "utf8",
    );
    expect(css).toContain("min-height: 36px;");
    expect(css).toContain("min-height: 26px;");
    expect(css).toContain("min-height: 32px;");
    expect(css).toContain("min-height: 40px;");
    expect(css).toMatch(
      /\.z-btn-auto\s*\{[\s\S]*height:\s*auto;[\s\S]*white-space:\s*normal;/,
    );
    expect(css).toMatch(
      /\.z-btn-circle\s*\{[\s\S]*width:\s*36px;[\s\S]*height:\s*36px;/,
    );
  });

  it("#7 Input variant='bare' 透传 data-variant='bare' 且加固 .z-input-shell > .z-input-el 防双层边框", () => {
    render(
      <div>
        <Input variant="bare" readOnly aria-label="内嵌裸输入" />
        <Input controlSize="sm" aria-label="紧凑输入" />
        <Input aria-label="标准输入" />
      </div>,
    );
    const bareShell = screen.getByLabelText("内嵌裸输入").parentElement!;
    expect(bareShell.getAttribute("data-variant")).toBe("bare");
    expect(bareShell.style.minHeight).toBe("");
    expect(bareShell.style.backgroundColor).toBe("");

    const compactShell = screen.getByLabelText("紧凑输入").parentElement!;
    expect(compactShell.getAttribute("data-size")).toBe("sm");
    expect(compactShell.style.minHeight).toBe("32px");

    const defaultShell = screen.getByLabelText("标准输入").parentElement!;
    expect(defaultShell.getAttribute("data-variant")).toBeNull();
    expect(defaultShell.style.minHeight).toBe("36px");

    const indexCss = readFileSync(resolve(STYLES_DIR, "index.css"), "utf8");
    const inputCss = readFileSync(
      resolve(STYLES_DIR, "primitives-inputs.css"),
      "utf8",
    );
    expect(indexCss).toContain('@import "./primitives-inputs.css";');
    expect(inputCss).toContain('.z-input-shell[data-variant="bare"]');
    expect(inputCss).toContain(".z-input-shell > .z-input-el");
    expect(inputCss).toContain("font-size: var(--z-type-control);");
    expect(inputCss).toMatch(
      /\.z-input-shell\[data-size="sm"\]\s*\{[\s\S]*min-height:\s*32px;[\s\S]*padding:\s*0 10px;/,
    );
  });

  it("#8 ChoiceMenu 收口至 .z-choice-wrap 类并对齐触发器字号、箭头色与展开态边框", () => {
    render(
      <ChoiceMenu
        size="sm"
        fullWidth
        className="custom-choice"
        ariaLabel="筛选下拉"
        value="a"
        onChange={() => undefined}
        options={[{ value: "a", label: "选项一" }]}
      />,
    );
    const trigger = screen.getByRole("button", { name: "筛选下拉" });
    const wrap = trigger.parentElement as HTMLElement;
    expect(wrap.className).toBe(
      "z-choice-wrap z-choice-wrap--full custom-choice",
    );
    expect(wrap.style.minWidth).toBe("");
    expect(trigger.querySelector(".z-choice-trigger-caret")).toBeTruthy();

    const inputCss = readFileSync(
      resolve(STYLES_DIR, "primitives-inputs.css"),
      "utf8",
    );
    const choiceCss = readFileSync(
      resolve(STYLES_DIR, "patterns-choice-menu.css"),
      "utf8",
    );
    expect(inputCss).toContain(".z-choice-wrap--full");
    expect(inputCss).toContain(".z-field > .z-choice-wrap");
    expect(choiceCss).toContain('.z-choice-trigger[aria-expanded="true"]');
    expect(choiceCss).toContain(".z-choice-trigger-caret");
  });

  it("#3 Dialog 改为 --z-dialog-width CSS 变量，不以 inline width 锁死业务弹框宽度", () => {
    render(
      <Dialog
        open
        size="xl"
        className="multi-preview-editor"
        onClose={() => undefined}
        title="放大编辑排列"
      >
        预览正文
      </Dialog>,
    );
    const panel = screen.getByRole("dialog");
    expect(panel.className).toContain("multi-preview-editor");
    expect(panel.getAttribute("data-size")).toBe("xl");
    expect(panel.style.width).toBe("");
    expect(
      panel.parentElement!.style.getPropertyValue("--z-dialog-width"),
    ).toBe("860px");

    const overlayCss = readFileSync(
      resolve(STYLES_DIR, "patterns-overlays.css"),
      "utf8",
    );
    expect(overlayCss).toContain(
      "width: min(var(--z-dialog-width, 520px), calc(100vw - 32px));",
    );
  });
});
