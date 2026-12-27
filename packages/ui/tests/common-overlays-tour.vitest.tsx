/** @file 验证 @zaiji/ui 浮层定位引擎、抽屉/弹窗、预设骨架屏与标准漫游式引导 Tour。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Button,
  ConfirmPopover,
  ContextMenu,
  Dialog,
  Drawer,
  EmptyState,
  ErrorState,
  NoticeBanner,
  OperationNotice,
  SkeletonScreen,
  TaskProgressDialog,
  Tour,
  computeFloatingPosition,
} from "../src/index.ts";

describe("@zaiji/ui 边界定位、浮层与异步状态组件", () => {
  it("computeFloatingPosition 同时避让左侧边栏安全区与视口右/底边界", () => {
    const pos = computeFloatingPosition({
      anchor: { left: 100, top: 740, width: 80, height: 32 },
      floating: { width: 260, height: 140 },
      viewport: { width: 1024, height: 768 },
      placement: "bottom",
      safeLeftInset: 216,
    });
    expect(pos.left).toBeGreaterThanOrEqual(228);
    expect(pos.arrowSide).toBe("bottom");
  });

  it("Drawer、Dialog、TaskProgressDialog 与 ConfirmPopover 响应开关与 Esc 关闭", () => {
    const onConfirm = vi.fn();
    const onCloseDrawer = vi.fn();
    const onCloseDialog = vi.fn();
    const { rerender } = render(
      <div>
        <Drawer open onClose={onCloseDrawer} title="御魂副属性详情">
          抽屉内容
        </Drawer>
        <Dialog open onClose={onCloseDialog} title="导出快照预览">
          弹窗正文
        </Dialog>
        <TaskProgressDialog
          open
          title="多核剪枝计算中"
          stageText="扫描组合"
          percent={64}
        />
        <ConfirmPopover
          title="确认移除该规则？"
          confirmLabel="移除规则"
          onConfirm={onConfirm}
          trigger={<Button>删除规则</Button>}
        />
      </div>,
    );

    expect(screen.getByText("御魂副属性详情")).toBeTruthy();
    expect(screen.getByText("64%")).toBeTruthy();
    // 栈顶为不可关闭的运行中 TaskProgressDialog 时，Esc 不得穿透关闭下层 Dialog / Drawer
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCloseDialog).not.toHaveBeenCalled();
    expect(onCloseDrawer).not.toHaveBeenCalled();

    rerender(
      <div>
        <Drawer open onClose={onCloseDrawer} title="御魂副属性详情">
          抽屉内容
        </Drawer>
        <ConfirmPopover
          title="确认移除该规则？"
          confirmLabel="移除规则"
          onConfirm={onConfirm}
          trigger={<Button>删除规则</Button>}
        />
      </div>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCloseDrawer).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "删除规则" }));
    fireEvent.click(screen.getByRole("button", { name: "移除规则" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ContextMenu、NoticeBanner、OperationNotice 与异步三态（SkeletonScreen/Empty/Error）协同", () => {
    const onSelect = vi.fn();
    const onDismiss = vi.fn();
    const onRetry = vi.fn();
    render(
      <div>
        <ContextMenu
          open
          anchorPoint={{ x: 120, y: 120 }}
          onClose={() => undefined}
          items={[
            { id: "pin", label: "置顶此窗口", shortcut: "Ctrl+P", onSelect },
            { type: "divider", id: "d1" },
          ]}
        />
        <NoticeBanner tone="warning" title="只读提示">
          当前处于快照只读浏览模式
        </NoticeBanner>
        <OperationNotice
          items={[
            {
              id: "t1",
              tone: "success",
              message: "归档写入完成",
              persistent: true,
            },
          ]}
          onDismiss={onDismiss}
        />
        <SkeletonScreen preset="studio" loading delayMs={0} />
        <EmptyState
          title="尚未采集快照"
          description="采集后即可使用配装求解"
          actionLabel="去读取"
          onAction={() => undefined}
        />
        <ErrorState
          title="读取超时"
          description="请确认客户端已进入庭院"
          onRetry={onRetry}
        />
      </div>,
    );

    fireEvent.click(screen.getByRole("menuitem", { name: /置顶此窗口/ }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "关闭通知" }));
    expect(onDismiss).toHaveBeenCalledWith("t1");
    fireEvent.click(screen.getByRole("button", { name: "重新尝试" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("@zaiji/ui 标准分步漫游式引导 Tour", () => {
  it("支持分步前进/后退、键盘方向键与完成闭环（目标缺失时居中优雅降级）", () => {
    const onFinish = vi.fn();
    function TourHarness() {
      const [open, setOpen] = useState(true);
      return (
        <Tour
          open={open}
          onClose={() => setOpen(false)}
          onFinish={onFinish}
          steps={[
            {
              id: "s1",
              title: "第一步：切换风格",
              description: "体验三大和风质感",
              cover: <div>封面插图</div>,
            },
            {
              id: "s2",
              title: "第二步：按域同步",
              description: "秒级局部刷新快照",
            },
          ]}
        />
      );
    }
    render(<TourHarness />);

    expect(screen.getByText("第一步：切换风格")).toBeTruthy();
    expect(screen.getByText("封面插图")).toBeTruthy();
    expect(screen.getByText("1 / 2")).toBeTruthy();

    fireEvent.keyDown(document, { key: "ArrowRight" });
    expect(screen.getByText("第二步：按域同步")).toBeTruthy();
    expect(screen.getByText("2 / 2")).toBeTruthy();

    fireEvent.keyDown(document, { key: "ArrowLeft" });
    expect(screen.getByText("第一步：切换风格")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "跳至第 2 步" }));
    fireEvent.click(screen.getByRole("button", { name: "完成导览" }));
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("第二步：按域同步")).toBeNull();
  });
});
