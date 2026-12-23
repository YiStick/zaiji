/** @file 补齐 @zaiji/ui Tooltip 视口边缘翻转与 CopyButton 异常/过期竞态分支单测。 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CopyButton, Tooltip } from "../src/index.ts";

/** 保存测试前原始剪贴板对象，测试结束统一恢复。 */
const originalClipboard = navigator.clipboard;

/** 构造固定尺寸 DOMRect，便于验证浮层视口翻转与夹取逻辑。 */
function mockRect(
  left: number,
  top: number,
  width: number,
  height: number,
): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  };
}

describe("@zaiji/ui Tooltip 视口翻转与 CopyButton 异常竞态分支", () => {
  afterEach(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: originalClipboard,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
  });

  it("覆盖 Tooltip right/bottom/top 边缘翻转、正常驻留及窗口缩放重定位", () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function (this: HTMLElement) {
        if (this.getAttribute("role") === "tooltip") {
          return mockRect(0, 0, 120, 32);
        }
        const text = this.textContent ?? "";
        if (text.includes("右侧贴边")) return mockRect(960, 200, 40, 32);
        if (text.includes("底部贴边")) return mockRect(400, 740, 60, 32);
        if (text.includes("顶部正常")) return mockRect(400, 300, 60, 32);
        return mockRect(400, 2, 60, 32);
      },
    );

    render(
      <div>
        <Tooltip content="右翻左" placement="right">
          <button type="button">右侧贴边</button>
        </Tooltip>
        <Tooltip content="下翻上" placement="bottom">
          <button type="button">底部贴边</button>
        </Tooltip>
        <Tooltip content="上停留" placement="top">
          <button type="button">顶部正常</button>
        </Tooltip>
        <Tooltip content="上翻下" placement="top">
          <button type="button">顶部贴边</button>
        </Tooltip>
      </div>,
    );

    for (const label of ["右侧贴边", "底部贴边", "顶部正常", "顶部贴边"]) {
      const btn = screen.getByRole("button", { name: label });
      fireEvent.mouseEnter(btn.parentElement!);
      const tip = screen.getByRole("tooltip");
      expect(tip).toBeTruthy();
      fireEvent(window, new Event("resize"));
      fireEvent.mouseLeave(btn.parentElement!);
    }
  });

  it("覆盖 CopyButton 剪贴板缺失报错、成功过期竞态与失败过期竞态分支", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
      writable: true,
    });

    const { rerender } = render(
      <CopyButton value="初始口令" className="copy-extra" />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "复制" }));
    });
    expect(screen.getByText("复制失败，请手动复制")).toBeTruthy();

    // 失败过期竞态：复制挂起期间切换 value，过期 reject 不触发 error 状态
    let rejectPending: (err: Error) => void = () => undefined;
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn(
          () =>
            new Promise<void>((_resolve, reject) => {
              rejectPending = reject;
            }),
        ),
      },
      configurable: true,
      writable: true,
    });
    rerender(<CopyButton value="竞态口令A" className="copy-extra" />);
    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    rerender(<CopyButton value="竞态口令B" className="copy-extra" />);
    await act(async () => {
      rejectPending(new Error("过期失败"));
    });
    expect(screen.queryByText("复制失败，请手动复制")).toBeNull();

    // 成功过期竞态：复制挂起期间切换 value，过期 resolve 不触发 onCopied
    let resolvePending: () => void = () => undefined;
    const onCopied = vi.fn();
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn(
          () =>
            new Promise<void>((resolve) => {
              resolvePending = resolve;
            }),
        ),
      },
      configurable: true,
      writable: true,
    });
    rerender(<CopyButton value="竞态口令C" onCopied={onCopied} />);
    fireEvent.click(screen.getByRole("button", { name: "复制" }));
    rerender(<CopyButton value="竞态口令D" onCopied={onCopied} />);
    await act(async () => {
      resolvePending();
    });
    expect(onCopied).not.toHaveBeenCalled();
  });
});
