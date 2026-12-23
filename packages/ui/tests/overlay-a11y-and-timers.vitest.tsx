/** @file 验证 Popover Esc 焦点归还（不立刻重开）与 OperationNotice 轮询重渲染定时器稳定性。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useEffect, useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button, Dialog, OperationNotice, Popover } from "../src/index.ts";

describe("@zaiji/ui 浮层焦点恢复与通知定时器稳定性", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("Popover(hover) 焦点进入浮层后按 Escape 关闭并将焦点归还触发按钮且不重开", () => {
    const onOpenChange = vi.fn();
    render(
      <Popover
        triggerMode="hover"
        role="tooltip"
        onOpenChange={onOpenChange}
        trigger={<Button size="sm">查看御魂详情</Button>}
        content={
          <div tabIndex={-1} data-testid="popover-focus-body">
            六号位暴伤详情
          </div>
        }
      />,
    );

    const trigger = screen.getByRole("button", { name: "查看御魂详情" });
    fireEvent.focus(trigger);
    const body = screen.getByTestId("popover-focus-body");
    body.focus();
    expect(document.activeElement).toBe(body);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("OperationNotice 同 id 同文案在父组件高频重渲染时不重置自动消失计时", () => {
    vi.useFakeTimers();
    const dismissFirst = vi.fn();
    const dismissSecond = vi.fn();
    const { rerender } = render(
      <OperationNotice
        items={[{ id: "n1", message: "窗口已排列", durationMs: 5000 }]}
        onDismiss={dismissFirst}
      />,
    );

    vi.advanceTimersByTime(2000);
    rerender(
      <OperationNotice
        items={[{ id: "n1", message: "窗口已排列", durationMs: 5000 }]}
        onDismiss={dismissSecond}
      />,
    );
    vi.advanceTimersByTime(2000);
    rerender(
      <OperationNotice
        items={[{ id: "n1", message: "窗口已排列", durationMs: 5000 }]}
        onDismiss={dismissSecond}
      />,
    );
    expect(dismissFirst).not.toHaveBeenCalled();
    expect(dismissSecond).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1000);
    expect(dismissSecond).toHaveBeenCalledWith("n1");
    expect(dismissFirst).not.toHaveBeenCalled();
  });

  it("OperationNotice 同 id 更换新文案时重启计时，卸载时清理残留定时器", () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    const { rerender, unmount } = render(
      <OperationNotice
        items={[{ id: "n1", message: "第一次结果", durationMs: 4000 }]}
        onDismiss={onDismiss}
      />,
    );

    vi.advanceTimersByTime(3000);
    rerender(
      <OperationNotice
        items={[{ id: "n1", message: "第二次结果", durationMs: 4000 }]}
        onDismiss={onDismiss}
      />,
    );
    vi.advanceTimersByTime(2000);
    expect(onDismiss).not.toHaveBeenCalled();

    unmount();
    vi.advanceTimersByTime(5000);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("受控 Dialog 从 false 切为 true 首帧立即挂载 DOM，调用方 useEffect([open]) 可直接聚焦推荐按钮", () => {
    function ControlledDialogHarness() {
      const [open, setOpen] = useState(false);
      const primaryRef = useRef<HTMLButtonElement>(null);

      useEffect(() => {
        if (open) primaryRef.current?.focus();
      }, [open]);

      return (
        <div>
          <Button onClick={() => setOpen(true)}>打开受控弹框</Button>
          <Dialog
            open={open}
            onClose={() => setOpen(false)}
            title="关闭确认"
            footer={
              <Button ref={primaryRef} variant="primary">
                最小化到托盘
              </Button>
            }
          >
            确认内容
          </Dialog>
        </div>
      );
    }

    render(<ControlledDialogHarness />);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "打开受控弹框" }));
    const primaryBtn = screen.getByRole("button", { name: "最小化到托盘" });
    expect(document.activeElement).toBe(primaryBtn);
  });
});
