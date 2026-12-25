/** @file 补齐 @zaiji/ui Popover、usePopoverPosition、useNavFlyoutPosition 与 ContextMenu 边界分支单测。 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useNavFlyoutPosition } from "../src/common/use-nav-flyout.ts";
import { ContextMenu, Popover } from "../src/index.ts";

/** 直接挂载 useNavFlyoutPosition，覆盖空 ref、非 Esc 键、内部点击与内部滚动过滤分支。 */
function FlyoutHookHarness({
  withTrigger = true,
  withPanel = true,
  onClose,
}: {
  readonly withTrigger?: boolean;
  readonly withPanel?: boolean;
  readonly onClose: () => void;
}) {
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const coords = useNavFlyoutPosition({
    open: true,
    itemCount: 2,
    triggerRef,
    panelRef,
    onRequestClose: onClose,
  });
  return (
    <div>
      <span data-testid="flyout-coords">{`${coords.left},${coords.top}`}</span>
      {withTrigger && (
        <div ref={triggerRef} data-testid="flyout-trigger">
          触发区
        </div>
      )}
      {withPanel && (
        <div ref={panelRef} data-testid="flyout-panel">
          浮层区
        </div>
      )}
    </div>
  );
}

describe("@zaiji/ui 浮层定位、NavFlyout 与右键菜单边界分支", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("覆盖 Popover hover 延时取消、焦点迁入/迁出、虚拟空锚点与滚动同步分支", () => {
    vi.useFakeTimers();
    const onVirtualClose = vi.fn();
    render(
      <div>
        <Popover
          fullWidth
          triggerMode="hover"
          className="pop-extra"
          maxHeight={180}
          dismissOnScroll={false}
          trigger={<span tabIndex={0}>非按钮触发器</span>}
          content={
            <div>
              <button type="button">浮层内按钮</button>
            </div>
          }
        />
        <Popover
          open
          anchorRect={null}
          onOpenChange={onVirtualClose}
          content={<span>无锚点虚拟浮层</span>}
        />
      </div>,
    );

    const triggerSpan = screen.getByText("非按钮触发器").parentElement!;
    expect(triggerSpan.getAttribute("data-full-width")).toBe("true");
    expect(triggerSpan.style.width).toBe("100%");
    // hover 进入 -> 离开启动关闭定时器 -> 重新进入面板取消定时器
    fireEvent.mouseEnter(triggerSpan);
    const innerBtn = screen.getByRole("button", { name: "浮层内按钮" });
    const panel = innerBtn.closest(".z-floating-panel")!;
    fireEvent.mouseLeave(triggerSpan);
    fireEvent.mouseEnter(panel);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByRole("button", { name: "浮层内按钮" })).toBeTruthy();

    // 浮层内部滚动与内部按下不关闭，外部滚动触发重定位（dismissOnScroll=false）
    fireEvent.scroll(innerBtn);
    fireEvent.mouseDown(innerBtn);
    fireEvent.scroll(window);
    expect(screen.getByRole("button", { name: "浮层内按钮" })).toBeTruthy();

    // onBlur 焦点落入浮层内部时保持开启；移出至外部则关闭
    fireEvent.blur(triggerSpan, { relatedTarget: innerBtn });
    expect(panel.getAttribute("data-state")).toBe("entered");
    fireEvent.click(triggerSpan);
    fireEvent.blur(triggerSpan, { relatedTarget: document.body });
    expect(panel.getAttribute("data-state")).toBe("exiting");

    // 再次打开并在面板内聚焦后按 Escape，覆盖无 focusable 子元素回退至 anchorRef
    fireEvent.mouseEnter(triggerSpan);
    innerBtn.focus();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onVirtualClose).toHaveBeenCalledWith(false);
  });

  it("覆盖 useNavFlyoutPosition 空 ref、内部事件过滤与 ContextMenu 全禁用/悬停分支", () => {
    const onEmptyClose = vi.fn();
    const onFlyoutClose = vi.fn();
    const onMenuClose = vi.fn();
    const onSelect = vi.fn();
    render(
      <div>
        <FlyoutHookHarness
          withTrigger={false}
          withPanel={false}
          onClose={onEmptyClose}
        />
        <FlyoutHookHarness onClose={onFlyoutClose} />
        <ContextMenu
          open
          anchorPoint={{ x: 60, y: 80 }}
          onClose={onMenuClose}
          ariaLabel="全禁用菜单"
          items={[
            { type: "divider", id: "d1" },
            { id: "dis", label: "禁用动作", disabled: true, onSelect },
          ]}
        />
        <ContextMenu
          open
          anchorPoint={{ x: 120, y: 120 }}
          onClose={onMenuClose}
          ariaLabel="常规菜单"
          items={[
            { id: "ok", label: "可用动作", onSelect },
            { id: "dis2", label: "次级禁用", disabled: true, onSelect },
          ]}
        />
      </div>,
    );

    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.mouseDown(screen.getByTestId("flyout-trigger"));
    fireEvent.mouseDown(screen.getByTestId("flyout-panel"));
    fireEvent.scroll(screen.getByTestId("flyout-panel"));
    expect(onFlyoutClose).not.toHaveBeenCalled();

    const disabledMenu = screen.getByRole("menu", { name: "全禁用菜单" });
    fireEvent.keyDown(disabledMenu, { key: "ArrowDown" });
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "禁用动作" }));

    const normalMenu = screen.getByRole("menu", { name: "常规菜单" });
    fireEvent.mouseDown(normalMenu);
    fireEvent.keyDown(normalMenu, { key: "Tab" });
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "次级禁用" }));
    expect(onSelect).not.toHaveBeenCalled();
  });
});
