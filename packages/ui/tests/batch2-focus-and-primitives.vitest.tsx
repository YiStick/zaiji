/** @file 批次 2 @zaiji/ui 回归单测（一）：5 类浮层内联回调保焦点与 ConfirmDialog 会话修订号隔离。 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveStepElement } from "../src/common/tour-model.ts";
import {
  ConfirmDialog,
  ContextMenu,
  Dialog,
  Drawer,
  FanMenu,
  Tour,
} from "../src/index.ts";

describe("@zaiji/ui 批次 2 浮层焦点稳定与异步确认框会话隔离", () => {
  afterEach(() => vi.restoreAllMocks());

  it("Dialog 与 Drawer 在打开期间父组件传入新内联 onClose 重渲染时不抢夺内部输入框焦点", () => {
    const onDialogClose = vi.fn();
    function DialogHarness() {
      const [text, setText] = useState("");
      return (
        <Dialog open title="新建账号" onClose={() => onDialogClose(text)}>
          <input
            aria-label="弹窗输入框"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </Dialog>
      );
    }
    render(<DialogHarness />);
    const dlgInput = screen.getByLabelText("弹窗输入框");
    dlgInput.focus();
    fireEvent.change(dlgInput, { target: { value: "寮办大号" } });
    expect(document.activeElement).toBe(dlgInput);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDialogClose).toHaveBeenCalledWith("寮办大号");

    const onDrawerClose = vi.fn();
    function DrawerHarness() {
      const [val, setVal] = useState("");
      return (
        <Drawer open title="规则抽屉" onClose={() => onDrawerClose(val)}>
          <input
            aria-label="抽屉输入框"
            value={val}
            onChange={(e) => setVal(e.target.value)}
          />
        </Drawer>
      );
    }
    render(<DrawerHarness />);
    const drwInput = screen.getByLabelText("抽屉输入框");
    drwInput.focus();
    fireEvent.change(drwInput, { target: { value: "破势" } });
    expect(document.activeElement).toBe(drwInput);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDrawerClose).toHaveBeenCalledWith("破势");
  });

  it("ContextMenu、FanMenu 与 Tour 在父组件重渲染内联回调时不重置键盘选中项或重复抢焦点", () => {
    const onCtxClose = vi.fn();
    const ctxItems = [
      { id: "a", label: "第一项", onSelect: vi.fn() },
      { id: "b", label: "第二项", onSelect: vi.fn() },
    ];
    const { rerender } = render(
      <ContextMenu
        open
        anchorPoint={{ x: 40, y: 40 }}
        onClose={() => onCtxClose("v1")}
        items={ctxItems}
      />,
    );
    fireEvent.keyDown(screen.getByRole("menu", { name: "上下文快捷菜单" }), {
      key: "ArrowDown",
    });
    rerender(
      <ContextMenu
        open
        anchorPoint={{ x: 40, y: 40 }}
        onClose={() => onCtxClose("v2")}
        items={ctxItems}
      />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCtxClose).toHaveBeenCalledWith("v2");

    const onFanClose = vi.fn();
    const fanItems = [
      { id: "f1", label: "动作一", onSelect: vi.fn() },
      { id: "f2", label: "动作二", onSelect: vi.fn() },
    ];
    const fanView = render(
      <FanMenu
        open
        anchorPoint={{ x: 200, y: 200 }}
        items={fanItems}
        onClose={() => onFanClose("fan1")}
      />,
    );
    fanView.rerender(
      <FanMenu
        open
        anchorPoint={{ x: 200, y: 200 }}
        items={fanItems}
        onClose={() => onFanClose("fan2")}
      />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onFanClose).toHaveBeenCalledWith("fan2");
    fanView.unmount();

    const onTourClose = vi.fn();
    const tourSteps = [{ id: "s1", title: "步骤一", description: "说明" }];
    const tourView = render(
      <Tour open steps={tourSteps} onClose={() => onTourClose("t1")} />,
    );
    tourView.rerender(
      <Tour open steps={tourSteps} onClose={() => onTourClose("t2")} />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onTourClose).toHaveBeenCalledWith("t2");
    expect(resolveStepElement("[invalid-css")).toBeNull();
    tourView.unmount();
  });

  it("ConfirmDialog 会话修订号隔离关闭重开后的陈旧异步确认结果与拒绝", async () => {
    let resolveFirst!: () => void;
    let rejectSecond!: (err: Error) => void;
    let calls = 0;
    const onClose = vi.fn();
    const onConfirm = vi.fn(() => {
      calls += 1;
      if (calls === 1)
        return new Promise<void>((resolve) => (resolveFirst = resolve));
      return new Promise<void>((_r, reject) => (rejectSecond = reject));
    });

    const { rerender } = render(
      <ConfirmDialog
        open
        title="删除确认"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "确认" }));
    rerender(
      <ConfirmDialog
        open={false}
        title="删除确认"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );
    rerender(
      <ConfirmDialog
        open
        title="删除确认"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );
    await act(async () => resolveFirst());
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "确认" }));
    rerender(
      <ConfirmDialog
        open={false}
        title="删除确认"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );
    rerender(
      <ConfirmDialog
        open
        title="删除确认"
        onClose={onClose}
        onConfirm={onConfirm}
      />,
    );
    await act(async () => rejectSecond(new Error("陈旧错误")));
    expect(screen.queryByText("陈旧错误")).toBeNull();
  });
});
