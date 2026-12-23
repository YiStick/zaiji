/** @file 验证 @zaiji/ui 125 枚通用与平台矢量图标清单及无障碍契约。 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  CREATOR_PLATFORMS,
  PlatformIcon,
  UI_ICONS_CATALOG,
  UI_ICON_NAMES,
  UiIcon,
} from "../src/index.ts";

describe("@zaiji/ui 125 枚通用与平台矢量图标体系", () => {
  it("精确收录 121 枚通用功能图标（61+20+20+20）与 4 枚平台全彩图标", () => {
    expect(UI_ICON_NAMES).toHaveLength(121);
    expect(CREATOR_PLATFORMS).toHaveLength(4);
    const counts = { basic: 0, workflow: 0, strategy: 0, desktop: 0 };
    for (const key of UI_ICON_NAMES) {
      counts[UI_ICONS_CATALOG[key].group] += 1;
    }
    expect(counts).toEqual({
      basic: 61,
      workflow: 20,
      strategy: 20,
      desktop: 20,
    });
  });

  it("UiIcon 与 PlatformIcon 遵守装饰态 aria-hidden 与独立语义标签契约", () => {
    const { container } = render(
      <div>
        <UiIcon name="search" size="md" />
        <UiIcon name="sliders" size="lg" label="调整计算参数" />
        <PlatformIcon platform="douyin" size="md" label="抖音主页" />
      </div>,
    );

    const hiddenSvg = container.querySelector('svg[aria-hidden="true"]');
    expect(hiddenSvg?.getAttribute("width")).toBe("20");
    expect(screen.getByRole("img", { name: "调整计算参数" })).toBeTruthy();
    const douyin = screen.getByRole("img", { name: "抖音主页" });
    expect(douyin.getAttribute("data-platform")).toBe("douyin");
  });
});
