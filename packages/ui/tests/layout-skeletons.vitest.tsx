/** @file 验证 @zaiji/ui 6 类响应式页面布局骨架原语交互及契约。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  Button,
  Card,
  FilterToolbar,
  PageContainer,
  PageHeader,
  ResponsiveGrid,
  ScrollTableBox,
  SplitPane,
  StickyActionBar,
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
});
