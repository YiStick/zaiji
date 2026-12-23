/** @file 补齐 @zaiji/ui 浮层定位、右键菜单、模态抽屉与漫游引导全分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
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

    expect(
      computeFloatingPosition({
        anchor: { left: 700, top: 200, width: 60, height: 30 },
        floating: fl,
        viewport: vp,
        placement: "right",
        safeLeftInset: 200,
      }).arrowSide,
    ).toBe("right");
    expect(
      computeFloatingPosition({
        anchor: { left: 50, top: 200, width: 60, height: 30 },
        floating: fl,
        viewport: vp,
        placement: "left",
      }).arrowSide,
    ).toBe("left");
    expect(
      computeFloatingPosition({
        anchor: { left: 300, top: 20, width: 80, height: 30 },
        floating: fl,
        viewport: vp,
        placement: "top",
      }).arrowSide,
    ).toBe("top");
    expect(
      computeFloatingPosition({
        anchor: { left: 300, top: 550, width: 80, height: 30 },
        floating: fl,
        viewport: vp,
        placement: "bottom-end",
      }).arrowSide,
    ).toBe("bottom");

    expect(resolveStepElement(undefined)).toBeNull();
    expect(resolveStepElement("#not-exist-node")).toBeNull();

    const targetDiv = document.createElement("div");
    targetDiv.id = "tour-target-box";
    targetDiv.scrollIntoView = vi.fn();
    targetDiv.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 4,
        bottom: 44,
        right: 220,
        width: 120,
        height: 40,
      }) as DOMRect;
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
    const onCtxSelect = vi.fn();
    const onDlgClose = vi.fn();
    const onDrwClose = vi.fn();
    const onTourClose = vi.fn();

    const anchorEl = document.createElement("button");
    anchorEl.id = "real-tour-btn";
    anchorEl.getBoundingClientRect = () =>
      ({
        left: 120,
        top: 120,
        bottom: 156,
        right: 220,
        width: 100,
        height: 36,
      }) as DOMRect;
    document.body.appendChild(anchorEl);

    render(
      <div>
        <ContextMenu
          open
          anchorPoint={{ x: 100, y: 100 }}
          onClose={() => undefined}
          items={[
            {
              id: "i1",
              label: "复制",
              shortcut: "Ctrl+C",
              onSelect: onCtxSelect,
            },
            { id: "div1", type: "divider" },
            {
              id: "i2",
              label: "禁用项",
              disabled: true,
              onSelect: onCtxSelect,
            },
            { id: "i3", label: "删除", danger: true, onSelect: onCtxSelect },
          ]}
        />
        <Dialog open onClose={onDlgClose} title="弹框" description="副文案">
          弹框正文
        </Dialog>
        <Drawer
          open
          onClose={onDrwClose}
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
          open
          missingTargetStrategy="skip"
          onClose={onTourClose}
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
      </div>,
    );

    const menu = screen.getByRole("menu");
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: /删除/ }));
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(onCtxSelect).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "开气泡" }));
    fireEvent.click(screen.getByRole("button", { name: "开确认泡" }));
    fireEvent.click(screen.getByRole("button", { name: "取消" }));

    fireEvent.keyDown(document, { key: "ArrowRight" });
    fireEvent.keyDown(document, { key: "ArrowLeft" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDlgClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDlgClose).toHaveBeenCalled();
    expect(onDrwClose).toHaveBeenCalled();
    expect(onTourClose).toHaveBeenCalled();
    anchorEl.remove();
  });
});
