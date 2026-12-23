/** @file 补齐 @zaiji/ui 独立浮层退出、默认外观参数与骨架防闪收尾单测。 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  ContextMenu,
  Dialog,
  Drawer,
  Popover,
  SkeletonScreen,
  TaskProgressDialog,
  Tour,
  applyAppearanceToElement,
  parseAppearanceRecipe,
} from "../src/index.ts";

describe("@zaiji/ui 独立浮层退出与默认外观参数分支补强", () => {
  it("覆盖独立 Drawer/Dialog/ContextMenu/Popover/TaskProgressDialog/Tour 遮罩与默认外观参数", () => {
    vi.useFakeTimers();
    const host = document.createElement("div");
    applyAppearanceToElement(host, { style: "obsidian" });
    expect(host.dataset.colorScheme).toBe("dark");

    expect(
      parseAppearanceRecipe({ id: "x", name: "名", seeds: null }),
    ).toBeNull();
    expect(
      parseAppearanceRecipe({
        id: "x",
        name: "名",
        seeds: {
          primary: "#112233",
          secondary: "bad",
          accent: "#334455",
          paper: "#ffffff",
        },
      }),
    ).toBeNull();
    expect(
      parseAppearanceRecipe({
        id: "sys2",
        kind: "system",
        name: "系统变体",
        seeds: {
          primary: "#112233",
          secondary: "#223344",
          accent: "#334455",
          paper: "#ffffff",
        },
      })?.kind,
    ).toBe("system");

    const onDrawerClose = vi.fn();
    const { unmount: unmountDrawer } = render(
      <Drawer
        open
        onClose={onDrawerClose}
        title="独立抽屉"
        footer={<span>底栏</span>}
      >
        抽屉体
      </Drawer>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDrawerClose).toHaveBeenCalledTimes(1);
    unmountDrawer();

    const onCtxClose = vi.fn();
    const { unmount: unmountCtx } = render(
      <ContextMenu
        open
        anchorPoint={{ x: 40, y: 40 }}
        onClose={onCtxClose}
        items={[{ id: "m1", label: "直点菜单项", onSelect: () => undefined }]}
      />,
    );
    fireEvent.mouseDown(document.body);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("menuitem", { name: "直点菜单项" }));
    expect(onCtxClose).toHaveBeenCalled();
    unmountCtx();

    const onPopChange = vi.fn();
    render(
      <Popover
        open
        onOpenChange={onPopChange}
        trigger={<span>锚</span>}
        content={<span>浮泡</span>}
      />,
    );
    fireEvent.mouseDown(document.body);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onPopChange).toHaveBeenCalledWith(false);

    const onDlgClose = vi.fn();
    const onTaskCancel = vi.fn();
    const onTourClose = vi.fn();
    render(
      <div>
        <Dialog open onClose={onDlgClose} title="遮罩点击框">
          体
        </Dialog>
        <TaskProgressDialog
          open
          title="百分比进度"
          stageText="阶段"
          percent={55}
          onCancel={onTaskCancel}
        />
        <Tour
          open
          onClose={onTourClose}
          steps={[{ id: "s1", title: "居中步", description: "说明" }]}
        />
      </div>,
    );
    const backdrops = document.body.querySelectorAll(".z-backdrop");
    fireEvent.click(backdrops[0]!);
    expect(onDlgClose).toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole("button", { name: "关闭弹窗" })[1]!);
    expect(onTaskCancel).toHaveBeenCalled();
    const tourMask =
      document.body.querySelector("[data-tour-mask]") ??
      document.body.querySelector("svg");
    if (tourMask) fireEvent.click(tourMask);

    function DelayedSkel() {
      const [ld, setLd] = useState(true);
      return (
        <div>
          <button type="button" onClick={() => setLd(false)}>
            停骨架
          </button>
          <SkeletonScreen loading={ld} delayMs={20} minDurationMs={40}>
            <span>完</span>
          </SkeletonScreen>
        </div>
      );
    }
    render(<DelayedSkel />);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    fireEvent.click(screen.getByRole("button", { name: "停骨架" }));
    expect(screen.getByText("完")).toBeTruthy();
    vi.useRealTimers();
  });
});
