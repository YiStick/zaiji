/** @file 补齐 @zaiji/ui 浮层定位、右键菜单、模态抽屉与漫游引导全分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  ConfirmPopover,
  ContextMenu,
  Dialog,
  Drawer,
  Popover,
  Tour,
  computeFloatingPosition,
} from "../src/index.ts";
import {
  computeTourStepGeometry,
  resolveStepElement,
} from "../src/common/tour-model.ts";

describe("@zaiji/ui 浮层定位、ContextMenu、模态抽屉与漫游引导全分支", () => {
  it("覆盖 computeFloatingPosition 六方位翻转避障与 tour-model 目标测量分支", () => {
    const vp = { width: 800, height: 600 };
    const fl = { width: 220, height: 140 };

    const cases = [
      [{ left: 700, top: 200, width: 60, height: 30 }, "right", 200, "right"],
      [{ left: 50, top: 200, width: 60, height: 30 }, "left", 0, "left"],
      [{ left: 300, top: 20, width: 80, height: 30 }, "top", 0, "top"],
      [
        { left: 300, top: 550, width: 80, height: 30 },
        "bottom-end",
        0,
        "bottom",
      ],
    ] as const;
    for (const [anchor, placement, safeLeftInset, expected] of cases) {
      expect(
        computeFloatingPosition({
          anchor,
          floating: fl,
          viewport: vp,
          placement,
          safeLeftInset,
        }).arrowSide,
      ).toBe(expected);
    }

    expect(resolveStepElement(undefined)).toBeNull();
    expect(resolveStepElement("#not-exist-node")).toBeNull();

    const targetDiv = Object.assign(document.createElement("div"), {
      id: "tour-target-box",
      scrollIntoView: vi.fn(),
      getBoundingClientRect: () =>
        ({
          left: 100,
          top: 4,
          bottom: 44,
          right: 220,
          width: 120,
          height: 40,
        }) as DOMRect,
    });
    document.body.appendChild(targetDiv);

    expect(resolveStepElement(() => targetDiv)).toBe(targetDiv);
    expect(resolveStepElement("#tour-target-box")).toBe(targetDiv);

    const geo = computeTourStepGeometry(
      { id: "s1", title: "标题", description: "说明", spotlightRadius: 16 },
      targetDiv,
      { width: 280, height: 160 },
      vp,
      true,
    );
    expect(geo.spotlight?.rx).toBe(16);
    expect(targetDiv.scrollIntoView).toHaveBeenCalled();
    targetDiv.remove();
  });

  it("覆盖 ContextMenu 键盘导航、Dialog/Drawer/Popover 退出及 Tour 跳步与遮罩关闭", () => {
    const [onAct, onDlgClose, onDrwClose, onTourClose] = [
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
    ];
    const anchorEl = Object.assign(document.createElement("button"), {
      id: "real-tour-btn",
      getBoundingClientRect: () =>
        ({
          left: 120,
          top: 120,
          bottom: 156,
          right: 220,
          width: 100,
          height: 36,
        }) as DOMRect,
    });
    document.body.appendChild(anchorEl);

    function LayeredHarness() {
      const [dlgOpen, setDlgOpen] = useState(true);
      const [drwOpen, setDrwOpen] = useState(true);
      const [tourOpen, setTourOpen] = useState(true);
      return (
        <div>
          <ContextMenu
            open
            anchorPoint={{ x: 100, y: 100 }}
            onClose={() => undefined}
            items={[
              { id: "i1", label: "复制", shortcut: "Ctrl+C", onSelect: onAct },
              { id: "div1", type: "divider" },
              { id: "i2", label: "禁用项", disabled: true, onSelect: onAct },
              { id: "i3", label: "删除", danger: true, onSelect: onAct },
            ]}
          />
          <Dialog
            open={dlgOpen}
            onClose={() => (setDlgOpen(false), onDlgClose())}
            title="弹框"
            description="副文案"
          >
            弹框正文
          </Dialog>
          <Drawer
            open={drwOpen}
            onClose={() => (setDrwOpen(false), onDrwClose())}
            title="抽屉"
            subtitle="抽屉副标"
            size="lg"
          >
            抽屉正文
          </Drawer>
          <Popover
            trigger={<button type="button">开气泡</button>}
            content={<span>气泡体</span>}
          />
          <ConfirmPopover
            title="确认删除？"
            description="删除后不可恢复"
            confirmLabel="删除"
            danger
            onConfirm={() => undefined}
            trigger={<button type="button">开确认泡</button>}
          />
          <Tour
            open={tourOpen}
            missingTargetStrategy="skip"
            onClose={() => (setTourOpen(false), onTourClose())}
            steps={[
              {
                id: "miss",
                target: "#missing-1",
                title: "缺失步",
                description: "自动跳过",
              },
              {
                id: "hit",
                target: "#real-tour-btn",
                title: "命中步",
                description: "展示聚光灯",
                cover: <span>封面</span>,
              },
            ]}
          />
        </div>
      );
    }
    render(<LayeredHarness />);

    const menu = screen.getByRole("menu");
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: /删除/ }));
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(onAct).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "开气泡" }));
    fireEvent.click(screen.getByRole("button", { name: "开确认泡" }));
    fireEvent.click(screen.getByRole("button", { name: "取消" }));

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(onTourClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    // Tour 已在末步 ArrowRight 完成关闭；按 LIFO 栈逐层剥离：Popover -> Drawer -> Dialog
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDrwClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDrwClose).toHaveBeenCalledTimes(1);
    expect(onDlgClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDlgClose).toHaveBeenCalledTimes(1);
    anchorEl.remove();
  });
});
