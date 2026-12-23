/** @file 补齐 @zaiji/ui 浮层关闭态早退、表格降序与漫游遮罩锁分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ContextMenu,
  DataTable,
  Dialog,
  Drawer,
  FilterToolbar,
  NoticeBanner,
  OperationNotice,
  PageHeader,
  SplitPane,
  StickyActionBar,
  Tour,
} from "../src/index.ts";

describe("@zaiji/ui 浮层关闭态、表格降序与 Tour 遮罩锁定核验", () => {
  it("覆盖 Dialog/Drawer/ContextMenu/DataTable/Layout 与 Tour 遮罩锁定分支", () => {
    const onNoClose = vi.fn();
    const onCtxAct = vi.fn();
    const onSel = vi.fn();
    const onSort = vi.fn();

    render(
      <div>
        <Dialog open={false} onClose={onNoClose} title="隐藏弹框">
          无
        </Dialog>
        <Dialog open closable={false} onClose={onNoClose} title="锁闭弹框">
          不可关
        </Dialog>
        <Drawer open={false} onClose={onNoClose} title="隐藏抽屉">
          无
        </Drawer>
        <ContextMenu
          open={false}
          anchorPoint={{ x: 0, y: 0 }}
          onClose={onNoClose}
          items={[]}
        />
        <ContextMenu
          open
          anchorPoint={{ x: 10, y: 10 }}
          onClose={() => undefined}
          items={[
            { id: "c1", label: "空格激活", onSelect: onCtxAct },
            {
              id: "c2",
              label: "禁选菜单",
              disabled: true,
              onSelect: onNoClose,
            },
          ]}
        />
        <DataTable
          rows={[{ id: "r1", v: 1 }]}
          getRowKey={(r) => r.id}
          sort={{ key: "v", direction: "desc" }}
          onSortChange={onSort}
          selectedKeys={new Set()}
          onSelectionChange={onSel}
          columns={[
            { key: "v", header: "降序值", sortable: true, render: (r) => r.v },
            { key: "u", header: "未排列", sortable: true, render: (r) => r.id },
          ]}
        />
        <DataTable
          rows={[]}
          getRowKey={() => "x"}
          selectedKeys={new Set()}
          onSelectionChange={onSel}
          columns={[{ key: "v", header: "空选列", render: () => null }]}
        />
        <PageHeader variant="studio-bar" title="紧凑台" subtitle="被隐藏副题" />
        <FilterToolbar
          filters={<span>筛</span>}
          hasActiveFilters
          onReset={() => undefined}
        />
        <SplitPane
          preset="56-44"
          primary={<span>主</span>}
          secondary={<span>副</span>}
        />
        <StickyActionBar
          visible
          summary="吸底摘要"
          actions={<span>动</span>}
          className="sab-c"
        />
        <NoticeBanner tone="success">无标题横幅</NoticeBanner>
        <OperationNotice items={[]} onDismiss={() => undefined} />
        <Tour
          open
          maskClosable={false}
          onClose={onCtxAct}
          steps={[{ id: "m", title: "锁遮罩步", description: "不关闭" }]}
        />
      </div>,
    );

    const menu = screen.getByRole("menu");
    fireEvent.mouseEnter(screen.getByRole("menuitem", { name: "禁选菜单" }));
    fireEvent.keyDown(menu, { key: "Tab" });
    fireEvent.keyDown(menu, { key: " " });
    expect(onCtxAct).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /降序值/ }));
    expect(onSort).toHaveBeenCalledWith({ key: "v", direction: "asc" });
    fireEvent.click(screen.getAllByLabelText("全选当前页行")[0]!);
    expect(onSel).toHaveBeenCalled();

    fireEvent.click(document.body.querySelector("rect[mask]")!);
    expect(onCtxAct).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(document.body.querySelector(".z-backdrop")!);
    expect(onNoClose).not.toHaveBeenCalled();

    const onMaskHit = vi.fn();
    render(
      <Tour
        open
        maskClosable
        onClose={onMaskHit}
        steps={[{ id: "m2", title: "可点遮罩", description: "退" }]}
      />,
    );
    const masks = document.body.querySelectorAll("rect[mask]");
    fireEvent.click(masks[masks.length - 1]!);
    expect(onMaskHit).toHaveBeenCalledTimes(1);
  });
});
