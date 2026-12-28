/** @file PR-09B @zaiji/ui 回归单测（一）：LIFO Escape 栈防击穿、CSS 类隐藏/闭合 <details>/<summary>/exiting 焦点环与回落。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Button,
  ChoiceMenu,
  CommandSearch,
  Dialog,
  FileDropzone,
  NavFlyoutMenu,
} from "../src/index.ts";

describe("@zaiji/ui PR-09B 浮层 Escape 栈与焦点环加固", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("ChoiceMenu / NavFlyoutMenu 接入 LIFO Escape 栈不击穿顶层锁闭弹框，且 CommandSearch 退场期立即让出 Esc", () => {
    vi.useFakeTimers();
    const onDialogClose = vi.fn();
    function StackHarness({ lockTop }: { readonly lockTop: boolean }) {
      const [cmdOpen, setCmdOpen] = useState(false);
      return (
        <div>
          <Dialog open onClose={onDialogClose} title="底层宿主弹框">
            <ChoiceMenu
              searchable
              ariaLabel="弹框内式神下拉"
              value="a"
              onChange={() => undefined}
              options={[
                { value: "a", label: "不知火" },
                { value: "b", label: "紧那罗" },
              ]}
            />
          </Dialog>
          <NavFlyoutMenu
            label="侧栏分析浮层"
            onSelect={() => undefined}
            items={[{ id: "calc", label: "御魂计算" }]}
          >
            <button type="button">侧栏触发</button>
          </NavFlyoutMenu>
          <CommandSearch
            open={cmdOpen}
            onOpenChange={setCmdOpen}
            items={[{ id: "1", title: "检索项" }]}
            onSelect={() => undefined}
          />
          <button type="button" onClick={() => setCmdOpen(true)}>
            开检索
          </button>
          <button type="button" onClick={() => setCmdOpen(false)}>
            关检索
          </button>
          {lockTop && (
            <Dialog
              open
              closable={false}
              onClose={() => undefined}
              title="顶层不可中断任务"
            >
              执行中
            </Dialog>
          )}
        </div>
      );
    }

    const { rerender } = render(<StackHarness lockTop={false} />);
    const combo = screen.getByRole("combobox", { name: "弹框内式神下拉" });
    const shell = combo.closest(".z-choice-combobox")!;
    fireEvent.mouseDown(shell);
    fireEvent.click(shell);
    expect(
      screen.getByRole("listbox", { name: "弹框内式神下拉" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "侧栏触发" }));
    expect(screen.getByRole("group", { name: "侧栏分析浮层" })).toBeTruthy();

    rerender(<StackHarness lockTop />);
    fireEvent.keyDown(combo, { key: "Escape" });
    expect(screen.getByRole("group", { name: "侧栏分析浮层" })).toBeTruthy();
    expect(
      screen.getByRole("listbox", { name: "弹框内式神下拉" }),
    ).toBeTruthy();

    rerender(<StackHarness lockTop={false} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("group", { name: "侧栏分析浮层" })).toBeNull();
    expect(
      screen.getByRole("listbox", { name: "弹框内式神下拉" }),
    ).toBeTruthy();

    fireEvent.keyDown(combo, { key: "Escape" });
    expect(
      screen.queryByRole("listbox", { name: "弹框内式神下拉" }),
    ).toBeNull();
    expect(onDialogClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "开检索" }));
    fireEvent.click(screen.getByRole("button", { name: "关检索" }));
    fireEvent.keyDown(combo, { key: "Escape" });
    expect(onDialogClose).toHaveBeenCalledTimes(1);
  });

  it("useModalFocusTrap 覆盖闭合/展开 <details> + <summary>、祖先 CSS 类 display:none、回落下层活跃模态与双层同关", () => {
    vi.useFakeTimers();
    const styleTag = document.createElement("style");
    styleTag.textContent = ".css-hidden-box { display: none; }";
    document.head.appendChild(styleTag);

    function NestedTrapHarness() {
      const [outerOpen, setOuterOpen] = useState(true);
      const [innerOpen, setInnerOpen] = useState(false);
      const [hideTriggerByClass, setHideTriggerByClass] = useState(false);
      return (
        <div>
          <Dialog
            open={outerOpen}
            onClose={() => setOuterOpen(false)}
            title="导入与攻略弹框"
          >
            <FileDropzone onFiles={() => undefined} title="拖入快照文件" />
            <div className={hideTriggerByClass ? "css-hidden-box" : undefined}>
              <Button onClick={() => setInnerOpen(true)}>开子弹框</Button>
            </div>
            <details data-testid="guide-details">
              <summary>展开更多链接</summary>
              <a href="https://example.com/hidden">折叠内链接</a>
            </details>
          </Dialog>
          <Dialog
            open={innerOpen}
            onClose={() => setInnerOpen(false)}
            title="子确认框"
          >
            <Button
              onClick={() => {
                setHideTriggerByClass(true);
                setInnerOpen(false);
              }}
            >
              隐藏触发器并仅关子框
            </Button>
            <Button
              onClick={() => {
                setInnerOpen(false);
                setOuterOpen(false);
              }}
            >
              双层同关
            </Button>
          </Dialog>
        </div>
      );
    }

    try {
      render(<NestedTrapHarness />);
      const outerDialog = screen.getByRole("dialog", {
        name: "导入与攻略弹框",
      });
      const closeOuter = screen.getByRole("button", { name: "关闭弹窗" });
      const summaryEl = screen.getByText("展开更多链接");
      const foldedLink = screen.getByRole("link", { name: "折叠内链接" });

      // <details> 闭合态：尾焦点元素应为 <summary> 而非折叠隐藏的 <a>；展开后尾焦点切换为 <a>。
      closeOuter.focus();
      fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(summaryEl);
      fireEvent.keyDown(document, { key: "Tab" });
      expect(document.activeElement).toBe(closeOuter);

      (screen.getByTestId("guide-details") as HTMLDetailsElement).open = true;
      fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
      expect(document.activeElement).toBe(foldedLink);

      // 打开子框后将原触发器父容器加上 CSS 类 display:none 并仅关子框 -> 焦点必须安全回落到外层活跃模态容器。
      const openInnerBtn = screen.getByRole("button", { name: "开子弹框" });
      openInnerBtn.focus();
      fireEvent.click(openInnerBtn);
      fireEvent.click(
        screen.getByRole("button", { name: "隐藏触发器并仅关子框" }),
      );
      expect(document.activeElement).toBe(outerDialog);

      // 恢复并验证父子双层同关时不把焦点塞回 data-state=exiting 的父弹框内部。
      summaryEl.focus();
      fireEvent.click(openInnerBtn);
      fireEvent.click(screen.getByRole("button", { name: "双层同关" }));
      expect(summaryEl.closest("[data-state='exiting']")).toBeTruthy();
      expect(document.activeElement).not.toBe(summaryEl);
    } finally {
      styleTag.remove();
    }
  });
});
