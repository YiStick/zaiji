/** @file 验证 @zaiji/ui 6 类响应式页面布局骨架原语交互及契约。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Button,
  Card,
  ChoiceMenu,
  Dialog,
  FilterToolbar,
  PageContainer,
  PageHeader,
  ResponsiveGrid,
  ScrollTableBox,
  SplitPane,
  StickyActionBar,
  WorkbenchGrid,
} from "../src/index.ts";

describe("@zaiji/ui 6 类页面布局骨架原语", () => {
  it("完整渲染 PageContainer、studio-bar 页头、吸顶筛选栏、双栏、网格、横滚表与吸底动作条", () => {
    const onReset = vi.fn();
    render(
      <PageContainer skeleton="studio">
        <PageHeader
          variant="studio-bar"
          title="配装求解工作台"
          subtitle="studio 模式下隐藏副标题以锁定 52px"
          actions={<Button size="sm">重置</Button>}
        />
        <FilterToolbar
          filters={<span>条件组</span>}
          hasActiveFilters
          onReset={onReset}
        />
        <SplitPane
          preset="42-58"
          primary={<Card surface="recessed">左参数栏</Card>}
          secondary={
            <ResponsiveGrid preset="cards">
              <Card>结果卡 1</Card>
              <ScrollTableBox>
                <table>
                  <tbody>
                    <tr>
                      <td>158.62</td>
                    </tr>
                  </tbody>
                </table>
              </ScrollTableBox>
            </ResponsiveGrid>
          }
        />
        <StickyActionBar
          summary="已选中 3 项草稿"
          actions={
            <Button variant="primary" size="sm">
              保存
            </Button>
          }
        />
      </PageContainer>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: "配装求解工作台" }),
    ).toBeTruthy();
    expect(screen.queryByText("studio 模式下隐藏副标题以锁定 52px")).toBeNull();
    const toolbar = screen.getByRole("region", { name: "筛选与排序工具栏" });
    expect(toolbar.getAttribute("data-sticky")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "清空筛选" }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByText("已选中 3 项草稿")).toBeTruthy();
  });

  it("FilterToolbar 仅在显式开启 sticky 时启用吸顶标记，PageContainer 支持 fullBleed 全出血铺满", () => {
    const { container } = render(
      <PageContainer skeleton="studio" fullBleed>
        <FilterToolbar sticky filters={<span>显式吸顶筛选</span>} />
      </PageContainer>,
    );
    const pageRoot = container.querySelector(
      ".z-page-container",
    ) as HTMLElement;
    expect(pageRoot.getAttribute("data-full-bleed")).toBe("true");
    expect(pageRoot.style.maxWidth).toBe("");
    const toolbar = screen.getByRole("region", { name: "筛选与排序工具栏" });
    expect(toolbar.getAttribute("data-sticky")).toBe("true");
  });

  it("WorkbenchGrid 覆盖顶部横栏、三列/双列预设、附加类名与 Dialog 2xl 超宽档位", () => {
    const { container, rerender } = render(
      <PageContainer skeleton="studio">
        <WorkbenchGrid
          ariaLabel="配装配置工作台"
          headerBand={<Card>顶部横栏</Card>}
          className="custom-wb"
          headerClassName="custom-header"
          columnsClassName="custom-cols"
        >
          <Card>列 1</Card>
          <Card>列 2</Card>
          <Card>列 3</Card>
        </WorkbenchGrid>
        <Dialog open title="超宽结果弹框" size="2xl" onClose={vi.fn()}>
          <div>结果正文</div>
        </Dialog>
      </PageContainer>,
    );

    const wb = screen.getByRole("region", { name: "配装配置工作台" });
    expect(wb.className).toContain("custom-wb");
    expect(container.querySelector(".custom-header")).not.toBeNull();
    const cols = container.querySelector(".custom-cols") as HTMLElement;
    expect(cols.getAttribute("data-columns")).toBe("weighted-3");
    expect(cols.getAttribute("data-span-last")).toBe("true");

    const dialog = screen.getByRole("dialog", { name: "超宽结果弹框" });
    expect(dialog.getAttribute("data-size")).toBe("2xl");

    rerender(
      <PageContainer skeleton="studio">
        <WorkbenchGrid columns="equal-2" spanLastOnTwoCol={false}>
          <Card>左列</Card>
          <Card>右列</Card>
        </WorkbenchGrid>
      </PageContainer>,
    );
    const plainCols = container.querySelector(
      ".z-workbench-columns",
    ) as HTMLElement;
    expect(plainCols.getAttribute("data-columns")).toBe("equal-2");
    expect(plainCols.getAttribute("data-span-last")).toBe("false");
    expect(container.querySelector(".z-workbench-header-band")).toBeNull();

    rerender(
      <ChoiceMenu
        fullWidth
        ariaLabel="窄格下拉"
        value="a"
        onChange={vi.fn()}
        options={[{ value: "a", label: "选项A" }]}
      />,
    );
    const choiceWrap = screen.getByRole("button", { name: "窄格下拉" })
      .parentElement as HTMLElement;
    expect(choiceWrap.className).toContain("z-choice-wrap");
    expect(choiceWrap.className).toContain("z-choice-wrap--full");
    expect(choiceWrap.style.width).toBe("");
    expect(choiceWrap.style.minWidth).toBe("");

    rerender(
      <PageHeader
        title="游戏资产"
        subtitle="被问号收起的副标题"
        help={{
          label: "查看游戏资产说明",
          title: "游戏资产说明",
          lines: ["查看当前角色的式神、御魂与资源。"],
        }}
      />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "游戏资产" }),
    ).toBeTruthy();
    expect(screen.queryByText("被问号收起的副标题")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "查看游戏资产说明" }));
    expect(screen.getByText("查看当前角色的式神、御魂与资源。")).toBeTruthy();
  });
});
