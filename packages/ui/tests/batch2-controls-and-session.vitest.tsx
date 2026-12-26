/** @file 批次 2 @zaiji/ui 回归单测（二）：CopyText 诚实反馈、CommandSearch 全局 Esc、SkeletonScreen 驻留与表单拖拽边界。 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { matchesFileAccept } from "../src/common/FileAndPathPickers.tsx";
import { startSortablePointerSession } from "../src/common/pointer-sortable-session.ts";
import {
  CommandSearch,
  CopyText,
  FileDropzone,
  NumberInput,
  SkeletonScreen,
} from "../src/index.ts";

const originalClipboard = navigator.clipboard;

describe("@zaiji/ui 批次 2 基础原语、检索与拖拽边界回归", () => {
  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: originalClipboard,
      configurable: true,
      writable: true,
    });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("CopyText 在剪贴板拒绝时不谎报已复制，且成功复制后支持超时自动复位、切值重置与卸载清理", async () => {
    vi.useFakeTimers();
    const onCopied = vi.fn();
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi
          .fn()
          .mockRejectedValueOnce(new Error("denied"))
          .mockResolvedValue(undefined),
      },
      configurable: true,
      writable: true,
    });

    const { rerender, unmount } = render(
      <CopyText value="TA-CODE" label="阵容码" onCopied={onCopied} />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "复制阵容码" }));
    });
    expect(onCopied).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "已复制" })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "复制阵容码" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "已复制" }));
    });
    expect(onCopied).toHaveBeenCalledWith("TA-CODE");
    expect(screen.getByRole("button", { name: "已复制" })).toBeTruthy();

    rerender(<CopyText value="TA-CODE-2" label="阵容码" onCopied={onCopied} />);
    expect(screen.getByRole("button", { name: "复制阵容码" })).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "复制阵容码" }));
    });
    act(() => {
      vi.advanceTimersByTime(1700);
    });
    expect(screen.getByRole("button", { name: "复制阵容码" })).toBeTruthy();
    unmount();
  });

  it("CommandSearch 支持非输入框焦点按 Esc 清词/关窗，SkeletonScreen 不双倍延长驻留，NumberInput/FileDropzone/拖拽失焦边界正确", () => {
    vi.useFakeTimers();
    const onOpenChange = vi.fn();
    render(
      <CommandSearch
        open
        onOpenChange={onOpenChange}
        onSelect={vi.fn()}
        items={[{ id: "1", title: "御魂计算器" }]}
      />,
    );
    const searchbox = screen.getByRole("searchbox", {
      name: "全局组件与路由搜索输入",
    }) as HTMLInputElement;
    fireEvent.change(searchbox, { target: { value: "御魂" } });
    const closeBtn = screen.getByRole("button", { name: "关闭搜索面板" });
    closeBtn.focus();
    fireEvent.keyDown(closeBtn, { key: "Escape" });
    expect(searchbox.value).toBe("");
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.keyDown(closeBtn, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);

    const skel = render(
      <SkeletonScreen loading delayMs={100} minDurationMs={200}>
        <div>真实视图</div>
      </SkeletonScreen>,
    );
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByRole("status")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(150);
    });
    skel.rerender(
      <SkeletonScreen loading={false} delayMs={100} minDurationMs={200}>
        <div>真实视图</div>
      </SkeletonScreen>,
    );
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(screen.getByText("真实视图")).toBeTruthy();

    const onNum = vi.fn();
    render(<NumberInput value={10} onChange={onNum} ariaLabel="暴击输入" />);
    const numEl = screen.getByRole("textbox", {
      name: "暴击输入",
    }) as HTMLInputElement;
    fireEvent.change(numEl, { target: { value: "Infinity" } });
    fireEvent.blur(numEl);
    expect(onNum).not.toHaveBeenCalled();
    expect(numEl.value).toBe("10");

    const pngFile = new File(["x"], "icon.png", { type: "image/png" });
    const jsonFile = new File(["{}"], "snap.json", {
      type: "application/json",
    });
    expect(matchesFileAccept(pngFile, "image/*")).toBe(true);
    expect(matchesFileAccept(pngFile, "*/*")).toBe(true);
    expect(matchesFileAccept(pngFile, ".json")).toBe(false);
    expect(matchesFileAccept(jsonFile, "application/json")).toBe(true);
    const onFiles = vi.fn();
    render(
      <FileDropzone accept=".json" onFiles={onFiles} title="严格JSON槽" />,
    );
    const zone = screen.getByText("严格JSON槽").closest('[role="button"]')!;
    fireEvent.drop(zone, { dataTransfer: { files: [pngFile] } });
    expect(onFiles).not.toHaveBeenCalled();
    fireEvent.drop(zone, { dataTransfer: { files: [pngFile, jsonFile] } });
    expect(onFiles).toHaveBeenCalledWith([jsonFile]);

    const onDraggingChange = vi.fn();
    const el = document.createElement("div");
    startSortablePointerSession({
      groupId: "g1",
      sourceId: "a",
      thresholdPx: 0,
      event: {
        currentTarget: el,
        pointerId: 7,
        clientX: 10,
        clientY: 10,
      } as unknown as ReactPointerEvent<HTMLElement>,
      getItems: () => ["a", "b"],
      onReorder: vi.fn(),
      onSnapshot: vi.fn(),
      onDraggingChange,
      onOverChange: vi.fn(),
      onActiveDragChange: vi.fn(),
      onSettledChange: vi.fn(),
      scheduleSettle: vi.fn(),
      scheduleSettledClear: vi.fn(),
    });
    expect(onDraggingChange).toHaveBeenLastCalledWith("a");
    fireEvent(window, new Event("blur"));
    expect(onDraggingChange).toHaveBeenLastCalledWith(null);
  });
});
