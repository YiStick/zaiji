/** @file 验证增强型浮层与下拉组件：Portal 分组 ChoiceMenu、Dialog(xl/eyebrow)、虚拟锚点 Popover 与 TaskProgressDialog。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ChoiceMenu,
  Dialog,
  HelpTooltip,
  Popover,
  TaskProgressDialog,
} from "../src/index.ts";

describe("@zaiji/ui 增强型下拉与浮层组件", () => {
  afterEach(() => {
    cleanup();
  });

  it("ChoiceMenu 支持 Portal 渲染、分组标题、前置节点、多选全选/清空与空态", () => {
    const onMulti = vi.fn();
    function ChoiceHarness() {
      const [picked, setPicked] = useState<string[]>(["po"]);
      return (
        <div>
          <ChoiceMenu
            size="sm"
            multiple
            showBatchActions
            ariaLabel="套装多选"
            values={picked}
            onValuesChange={(next) => {
              setPicked(next);
              onMulti(next);
            }}
            summaryFormatter={(list) => `共选 ${list.length} 套`}
            options={[
              {
                value: "po",
                label: "破势",
                group: "输出",
                description: "高血量",
              },
              {
                value: "zhao",
                label: "招财",
                group: "辅助",
                leading: <span>★</span>,
              },
            ]}
          />
          <ChoiceMenu
            ariaLabel="空下拉"
            options={[]}
            emptyText="暂无可选窗口"
          />
        </div>
      );
    }

    render(<ChoiceHarness />);
    expect(screen.getByText("共选 1 套")).toBeTruthy();
    expect(screen.getByText("暂无可选窗口")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "套装多选" }));
    expect(screen.getByRole("listbox", { name: "套装多选" })).toBeTruthy();
    expect(screen.getByText("输出")).toBeTruthy();
    expect(screen.getByText("高血量")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "全选" }));
    expect(onMulti).toHaveBeenLastCalledWith(["po", "zhao"]);
    fireEvent.click(screen.getByRole("button", { name: "清空" }));
    expect(onMulti).toHaveBeenLastCalledWith([]);
  });

  it("Dialog(xl/eyebrow)、Popover(虚拟 anchorRect/dismissOnScroll) 与 TaskProgressDialog(完成态) 正常运作", () => {
    const onPopoverChange = vi.fn();
    const onDismiss = vi.fn();
    render(
      <div>
        <Dialog
          open
          size="xl"
          headerEyebrow="档案详情"
          title="历史成长对比"
          closeLabel="关闭对比"
          className="custom-dlg"
          onClose={() => undefined}
        >
          正文
        </Dialog>
        <Popover
          open
          onOpenChange={onPopoverChange}
          role="tooltip"
          padding="none"
          dismissOnScroll
          anchorRect={{ left: 100, top: 80, width: 120, height: 24 }}
          content={<div>虚拟锚点活动详情</div>}
        />
        <TaskProgressDialog
          open
          title="批量同步"
          stageText="同步结束"
          value={3}
          max={3}
          running={false}
          note="全部账号已更新"
          error="1 个窗口离线"
          onDismiss={onDismiss}
          dismissLabel="知道了"
        />
      </div>,
    );

    expect(screen.getByText("档案详情")).toBeTruthy();
    expect(screen.getByRole("button", { name: "关闭对比" })).toBeTruthy();
    expect(screen.getByText("虚拟锚点活动详情")).toBeTruthy();
    fireEvent.scroll(window);
    expect(onPopoverChange).toHaveBeenCalledWith(false);

    expect(screen.getByText("全部账号已更新")).toBeTruthy();
    expect(screen.getByText("1 个窗口离线")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "知道了" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("HelpTooltip 鼠标点击未聚焦按钮保持展开，且弹框内 Esc 仅关闭气泡或下拉而不误关父 Dialog", () => {
    const onCloseDialog = vi.fn();
    render(
      <Dialog open onClose={onCloseDialog} title="配置弹框">
        <HelpTooltip
          label="查看清晰度说明"
          title="高 DPI 说明"
          lines={["开启后字体更清晰"]}
        />
        <ChoiceMenu
          ariaLabel="弹框内选择"
          value="a"
          onChange={() => undefined}
          options={[
            { value: "a", label: "模式 A" },
            { value: "b", label: "模式 B" },
          ]}
        />
      </Dialog>,
    );

    const helpBtn = screen.getByRole("button", { name: "查看清晰度说明" });
    fireEvent.mouseDown(helpBtn);
    fireEvent.focus(helpBtn);
    fireEvent.click(helpBtn);
    expect(helpBtn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("开启后字体更清晰")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(helpBtn.getAttribute("aria-expanded")).toBe("false");
    expect(onCloseDialog).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "弹框内选择" }));
    expect(screen.getByRole("listbox", { name: "弹框内选择" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("listbox", { name: "弹框内选择" })).toBeNull();
    expect(onCloseDialog).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCloseDialog).toHaveBeenCalledTimes(1);
  });
});
