/** @file 批次 3 @zaiji/ui 回归单测：退场点击穿透、LIFO Escape 浮层栈与 StrictMode Tab 焦点闭环锁。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Button,
  CommandSearch,
  ConfirmDialog,
  Dialog,
  Drawer,
  registerOverlayLayer,
} from "../src/index.ts";

describe("@zaiji/ui 批次 3 浮层栈、退场穿透与 StrictMode 焦点环回归", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("Dialog / Drawer / CommandSearch 退场动效期内立即对全屏包装容器设置 pointer-events: none", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <div>
        <Dialog open onClose={() => undefined} title="退场弹框">
          正文
        </Dialog>
        <Drawer open onClose={() => undefined} title="退场抽屉">
          抽屉正文
        </Drawer>
        <CommandSearch
          open
          onOpenChange={() => undefined}
          items={[{ id: "1", title: "测试项" }]}
          onSelect={() => undefined}
        />
      </div>,
    );

    rerender(
      <div>
        <Dialog open={false} onClose={() => undefined} title="退场弹框">
          正文
        </Dialog>
        <Drawer open={false} onClose={() => undefined} title="退场抽屉">
          抽屉正文
        </Drawer>
        <CommandSearch
          open={false}
          onOpenChange={() => undefined}
          items={[{ id: "1", title: "测试项" }]}
          onSelect={() => undefined}
        />
      </div>,
    );

    const dialogs = screen.getAllByRole("dialog");
    expect(dialogs).toHaveLength(3);
    for (const panel of dialogs) {
      expect(panel.getAttribute("data-state")).toBe("exiting");
      expect(panel.parentElement?.style.pointerEvents).toBe("none");
    }
  });

  it("LIFO Escape 浮层栈：Drawer 内套 ConfirmDialog 单次 Esc 仅关子框；套 closable=false 子框绝不穿透关闭父框", () => {
    const unreg = registerOverlayLayer({ onEscape: vi.fn() });
    unreg();
    unreg();

    const onDrawerClose = vi.fn();
    const onConfirmClose = vi.fn();
    const { rerender } = render(
      <Drawer open onClose={onDrawerClose} title="父抽屉">
        <ConfirmDialog
          open
          title="二次确认"
          description="确认删除？"
          onClose={onConfirmClose}
          onConfirm={() => undefined}
        />
      </Drawer>,
    );

    const siblingWindowEsc = vi.fn();
    window.addEventListener("keydown", siblingWindowEsc);
    try {
      fireEvent.keyDown(window, { key: "Escape" });
    } finally {
      window.removeEventListener("keydown", siblingWindowEsc);
    }
    expect(onConfirmClose).toHaveBeenCalledTimes(1);
    expect(onDrawerClose).not.toHaveBeenCalled();
    expect(siblingWindowEsc).not.toHaveBeenCalled();

    rerender(
      <Drawer open onClose={onDrawerClose} title="父抽屉">
        <Dialog
          open
          closable={false}
          onClose={onConfirmClose}
          title="不可中断写入"
        >
          写入中
        </Dialog>
      </Drawer>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onConfirmClose).toHaveBeenCalledTimes(1);
    expect(onDrawerClose).not.toHaveBeenCalled();
  });

  it("useModalFocusTrap 在 StrictMode 条件挂载下恢复焦点、闭环拦截 Tab/Shift+Tab 并安全处理已卸载触发器", () => {
    function FocusHarness() {
      const [open, setOpen] = useState(false);
      const [keepTrigger, setKeepTrigger] = useState(true);
      const [emptyLocked, setEmptyLocked] = useState(false);
      return (
        <div>
          {keepTrigger && (
            <button type="button" onClick={() => setOpen(true)}>
              打开主弹框
            </button>
          )}
          <button type="button" onClick={() => setKeepTrigger(false)}>
            移除触发器
          </button>
          <button type="button" onClick={() => setEmptyLocked((v) => !v)}>
            切换空锁框
          </button>
          {open && (
            <Dialog open onClose={() => setOpen(false)} title="焦点环弹框">
              <input aria-label="首输入框" />
              <Button onClick={() => setOpen(false)}>尾按钮</Button>
            </Dialog>
          )}
          <Dialog
            open={emptyLocked}
            closable={false}
            onClose={() => undefined}
            title="无控件锁框"
          >
            纯文本加载态
          </Dialog>
        </div>
      );
    }

    render(
      <StrictMode>
        <FocusHarness />
      </StrictMode>,
    );
    const trigger = screen.getByRole("button", { name: "打开主弹框" });
    trigger.focus();
    fireEvent.click(trigger);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    const closeBtn = screen.getByRole("button", { name: "关闭弹窗" });
    const firstInput = screen.getByLabelText("首输入框");
    const lastBtn = screen.getByRole("button", { name: "尾按钮" });

    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(lastBtn);
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    firstInput.focus();
    const midTab = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(midTab);
    expect(midTab.defaultPrevented).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "移除触发器" }));
    expect(trigger.isConnected).toBe(false);
    fireEvent.click(lastBtn);

    fireEvent.click(screen.getByRole("button", { name: "切换空锁框" }));
    const emptyPanel = screen.getByRole("dialog", { name: "无控件锁框" });
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(emptyPanel);
  });
});
