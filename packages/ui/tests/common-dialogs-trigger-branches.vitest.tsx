/** @file 补齐 @zaiji/ui ConfirmDialog、TaskProgressDialog 与 FileTrigger 边界分支单测。 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ConfirmDialog,
  FileTrigger,
  TaskProgressDialog,
} from "../src/index.ts";

describe("@zaiji/ui 确认框、进度框与文件触发器边界分支", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("覆盖 ConfirmDialog primary 变体/非 Error 异常/关闭重置与 TaskProgressDialog 边界", async () => {
    const onClose = vi.fn();
    const onCancel = vi.fn();
    const onDismiss = vi.fn();
    const { rerender } = render(
      <div>
        <ConfirmDialog
          open
          tone="primary"
          title="主色确认"
          errorMessage="兜底失败文案"
          onClose={onClose}
          onConfirm={() => Promise.reject("raw-string-error")}
        />
        <TaskProgressDialog
          open
          title="仅取消回调进度"
          stageText="收尾中"
          value={40}
          running={false}
          onCancel={onCancel}
        />
      </div>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "确认" }));
    });
    expect(screen.getByText("兜底失败文案")).toBeTruthy();

    // 切换 open=false 触发错误与 pending 状态自动复位
    rerender(
      <div>
        <ConfirmDialog
          open={false}
          tone="primary"
          title="主色确认"
          onClose={onClose}
          onConfirm={() => undefined}
        />
        <TaskProgressDialog
          open
          title="完成关闭进度"
          stageText="已完成"
          value={100}
          running={false}
          onDismiss={onDismiss}
        />
      </div>,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    // running=false 仅传 onCancel 时关闭走 onCancel 兜底分支
    rerender(
      <TaskProgressDialog
        open
        title="回退取消进度"
        stageText="已中止"
        value={25}
        running={false}
        onCancel={onCancel}
      />,
    );
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("覆盖 FileTrigger 触发点击、空文件选择与单多选裁剪分支", () => {
    const onSingle = vi.fn();
    const onMulti = vi.fn();
    const inputClickSpy = vi
      .spyOn(HTMLInputElement.prototype, "click")
      .mockImplementation(() => undefined);

    const { container } = render(
      <div>
        <FileTrigger onFiles={onSingle}>单选文件</FileTrigger>
        <FileTrigger multiple onFiles={onMulti}>
          多选文件
        </FileTrigger>
      </div>,
    );

    fireEvent.click(screen.getByRole("button", { name: "单选文件" }));
    expect(inputClickSpy).toHaveBeenCalledTimes(1);

    const inputs =
      container.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const f1 = new File(["a"], "a.json", { type: "application/json" });
    const f2 = new File(["b"], "b.json", { type: "application/json" });
    fireEvent.change(inputs[0]!, { target: { files: [] } });
    expect(onSingle).not.toHaveBeenCalled();

    fireEvent.change(inputs[0]!, { target: { files: [f1, f2] } });
    expect(onSingle).toHaveBeenCalledWith([f1]);

    fireEvent.change(inputs[1]!, { target: { files: [f1, f2] } });
    expect(onMulti).toHaveBeenCalledWith([f1, f2]);
  });
});
