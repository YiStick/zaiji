/** @file 批次 3 @zaiji/ui 回归单测：spawnDialogExitGhost 惰性净化与 usePointerSortable 拖拽动态禁用中止。 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { spawnDialogExitGhost, usePointerSortable } from "../src/index.ts";

describe("@zaiji/ui 批次 3 退场残影净化与拖拽动态禁用回归", () => {
  afterEach(() => {
    cleanup();
    for (const g of document.querySelectorAll("[data-dialog-exit-ghost]")) {
      g.remove();
    }
  });

  it("spawnDialogExitGhost 设置 inert 并彻底剥离表单 name/autofocus 与音视频 src/autoplay", () => {
    const wrapper = document.createElement("div");
    const panel = document.createElement("div");
    panel.className = "z-dialog-panel";
    Object.defineProperties(panel, {
      offsetWidth: { configurable: true, value: 360 },
      offsetHeight: { configurable: true, value: 240 },
    });
    panel.innerHTML = [
      '<input id="f1" name="accountToken" autofocus value="x" />',
      '<video src="/demo.mp4" autoplay><source src="/demo.webm" /></video>',
      '<audio src="/bgm.mp3" autoplay></audio>',
    ].join("");
    wrapper.appendChild(panel);

    const stop = spawnDialogExitGhost(wrapper, 150);
    expect(stop).not.toBeNull();
    const ghost = document.querySelector<HTMLElement>(
      "[data-dialog-exit-ghost='true']",
    )!;
    expect(ghost.inert).toBe(true);
    expect(ghost.hasAttribute("inert")).toBe(true);
    expect(ghost.querySelector("[name],[autofocus]")).toBeNull();
    expect(ghost.querySelector("video")?.hasAttribute("src")).toBe(false);
    expect(ghost.querySelector("video")?.hasAttribute("autoplay")).toBe(false);
    expect(ghost.querySelector("source")?.hasAttribute("src")).toBe(false);
    expect(ghost.querySelector("audio")?.hasAttribute("src")).toBe(false);
    stop?.();
  });

  it("usePointerSortable 在拖拽途中 enabled 动态切为 false 时立即中止会话并阻止后续重排", () => {
    const onReorder = vi.fn();
    function SortHarness({ enabled }: { readonly enabled: boolean }) {
      const sortable = usePointerSortable({
        enabled,
        items: ["a", "b"],
        onReorder,
      });
      return (
        <div>
          <span data-testid="drag-id">{sortable.draggingId ?? "none"}</span>
          {["a", "b"].map((id) => (
            <div key={id} {...sortable.getItemProps(id)}>
              <button type="button" {...sortable.getHandleProps(id)}>
                项-{id}
              </button>
            </div>
          ))}
        </div>
      );
    }

    const { rerender } = render(<SortHarness enabled />);
    const btnA = screen.getByRole("button", { name: "项-a" });
    fireEvent.pointerDown(btnA, {
      button: 0,
      pointerId: 1,
      clientX: 10,
      clientY: 10,
    });
    expect(screen.getByTestId("drag-id").textContent).toBe("a");

    rerender(<SortHarness enabled={false} />);
    expect(screen.getByTestId("drag-id").textContent).toBe("none");

    fireEvent.pointerMove(window, { pointerId: 1, clientX: 10, clientY: 80 });
    fireEvent.pointerUp(window, { pointerId: 1, clientX: 10, clientY: 80 });
    expect(onReorder).not.toHaveBeenCalled();
  });
});
