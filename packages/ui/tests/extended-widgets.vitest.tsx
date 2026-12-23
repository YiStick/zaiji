/** @file 验证阶段 2 新增 6 类组件：ConfirmDialog、FileTrigger、Table 原语族、HelpTooltip、SectionHeader、CopyButton 与 ProgressBarBlock。 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  ConfirmDialog,
  CopyButton,
  FileTrigger,
  HelpTooltip,
  ProgressBarBlock,
  SectionHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "../src/index.ts";

describe("@zaiji/ui 新增 6 类扩展组件", () => {
  it("ConfirmDialog 支持异步确认关闭、返回 false 保留弹框与抛错内联提示", async () => {
    const onClose = vi.fn();
    const onConfirm = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error("磁盘写入受阻"))
      .mockResolvedValueOnce(true);

    render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={onConfirm}
        title="确认删除方案"
        description="删除后无法恢复"
        confirmLabel="确认删除"
        errorMessage="删除失败，请重试。"
      />,
    );

    expect(screen.getByRole("alertdialog")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => {
      expect(screen.getByText("删除失败，请重试。")).toBeTruthy();
    });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => {
      expect(screen.getByText("磁盘写入受阻")).toBeTruthy();
    });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "确认删除" }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it("FileTrigger 触发隐藏文件输入并按单选/多选模式透传文件", () => {
    const onSingle = vi.fn();
    const onMulti = vi.fn();
    const { container } = render(
      <div>
        <FileTrigger accept=".json" onFiles={onSingle}>
          选择规则 JSON
        </FileTrigger>
        <FileTrigger multiple accept="image/*" onFiles={onMulti}>
          选择多张截图
        </FileTrigger>
      </div>,
    );

    const inputs =
      container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const f1 = new File(["{}"], "a.json", { type: "application/json" });
    const f2 = new File(["{}"], "b.json", { type: "application/json" });
    fireEvent.change(inputs[0]!, { target: { files: [f1, f2] } });
    expect(onSingle).toHaveBeenCalledWith([f1]);

    fireEvent.change(inputs[1]!, { target: { files: [f1, f2] } });
    expect(onMulti).toHaveBeenCalledWith([f1, f2]);
  });

  it("Table 原语族支持滚动包裹、非滚动模式、行头 scope=row 与等宽数字", () => {
    render(
      <div>
        <Table ariaLabel="掉落矩阵" stickyHeader>
          <TableHead>
            <TableRow>
              <TableHeaderCell scope="col">副本</TableHeaderCell>
              <TableHeaderCell scope="col" align="right" numeric>
                权重
              </TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            <TableRow selected interactive>
              <TableHeaderCell scope="row">魂土</TableHeaderCell>
              <TableCell align="right" numeric>
                100%
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <Table ariaLabel="轻量内联表" scrollable={false}>
          <TableBody>
            <TableRow>
              <TableCell>单行</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </div>,
    );

    expect(screen.getByRole("table", { name: "掉落矩阵" })).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: "魂土" })).toBeTruthy();
    expect(screen.getByRole("table", { name: "轻量内联表" })).toBeTruthy();
  });

  it("HelpTooltip、SectionHeader、CopyButton 与 ProgressBarBlock 交互与无障碍语义完整", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const onCopied = vi.fn();

    render(
      <div>
        <SectionHeader
          eyebrow="步骤一"
          title="基础参数"
          description="配置目标属性范围"
          level={3}
          size="card"
          actions={
            <HelpTooltip
              label="查看参数说明"
              title="配置规则"
              lines={["第一段说明", "第二段说明"]}
            />
          }
        />
        <CopyButton value="CODE-123" label="复制方案码" onCopied={onCopied} />
        <CopyButton value="" label="空值禁用" />
        <ProgressBarBlock
          label="读取快照"
          value={50}
          max={100}
          detail="已完成一半"
        />
        <ProgressBarBlock
          label="搜索组合"
          indeterminateText="计算中"
          variant="plain"
        />
      </div>,
    );

    expect(
      screen.getByRole("heading", { level: 3, name: "基础参数" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "查看参数说明" }));
    expect(screen.getByText("配置规则")).toBeTruthy();
    expect(screen.getByText("第一段说明")).toBeTruthy();

    expect(
      (screen.getByRole("button", { name: "空值禁用" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "复制方案码" }));
    await waitFor(() => {
      expect(screen.getByText("已复制")).toBeTruthy();
    });
    expect(writeText).toHaveBeenCalledWith("CODE-123");
    expect(onCopied).toHaveBeenCalledWith("CODE-123");

    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("计算中")).toBeTruthy();
  });
});
