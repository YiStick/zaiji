/** @file 验证顶栏角色切换器 RoleSwitcher 的空态读取、下拉选择与主玩星标三态。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { RoleSwitcher } from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

function mount(node: React.ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return {
    host,
    rerender: (next: React.ReactNode) => act(() => root.render(next)),
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("@zaiji/game-assets RoleSwitcher", () => {
  it("覆盖空态读取、头像自动挂载、下拉切换与主玩星标三态", () => {
    const onRead = vi.fn();
    const onChange = vi.fn();
    const onToggle = vi.fn();
    const view = mount(
      <RoleSwitcher
        options={[]}
        value={null}
        onChange={onChange}
        onRead={onRead}
      />,
    );
    const readBtn = view.host.querySelector("button") as HTMLButtonElement;
    act(() => readBtn.click());
    expect(onRead).toHaveBeenCalledOnce();

    view.rerender(
      <RoleSwitcher
        className="custom-rs"
        value="1"
        onChange={onChange}
        onRead={onRead}
        primaryControl={{ isPrimary: true, onToggle }}
        options={[
          {
            value: "1",
            label: "晴明 · 春之樱",
            avatarName: "晴明",
            avatarUrl: "/assets/a.png",
          },
          {
            value: "2",
            label: <span>自定义节点</span>,
            avatarUrl: "/assets/b.png",
          },
          { value: "3", label: "保留前置", leading: <span>★</span> },
          { value: "4", label: "无头像项" },
        ]}
      />,
    );
    const starBtn = view.host.querySelector(
      ".role-primary-toggle",
    ) as HTMLButtonElement;
    expect(starBtn.getAttribute("aria-label")).toBe("已设为主玩号（点击取消）");
    act(() => starBtn.click());
    expect(onToggle).toHaveBeenCalledOnce();

    const trigger = view.host.querySelector(
      '[aria-label="切换角色"]',
    ) as HTMLButtonElement;
    act(() => trigger.click());
    const opts = Array.from(document.body.querySelectorAll('[role="option"]'));
    act(() => (opts[3] as HTMLElement).click());
    expect(onChange).toHaveBeenCalledWith("4");

    view.rerender(
      <RoleSwitcher
        value="2"
        onChange={onChange}
        onRead={onRead}
        primaryControl={{ isPrimary: false, disabled: true, onToggle }}
        options={[{ value: "2", label: <span>节点</span> }]}
      />,
    );
    expect(
      view.host
        .querySelector(".role-primary-toggle")
        ?.getAttribute("aria-label"),
    ).toBe("当前角色缺少稳定身份，暂无法设为主玩号");

    view.rerender(
      <RoleSwitcher
        value="1"
        onChange={onChange}
        onRead={onRead}
        primaryControl={{ isPrimary: false, onToggle }}
        options={[{ value: "1", label: "甲" }]}
      />,
    );
    expect(
      view.host
        .querySelector(".role-primary-toggle")
        ?.getAttribute("aria-label"),
    ).toBe("设为主玩号");
    view.unmount();
  });
});
