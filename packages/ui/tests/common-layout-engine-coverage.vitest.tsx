/** @file 补齐 @zaiji/ui 平台彩标、布局原语边界与 OKLCH 引擎异常回退分支单测。 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  CREATOR_PLATFORMS,
  FilterToolbar,
  PageHeader,
  PlatformIcon,
  ResponsiveGrid,
  ScrollTableBox,
  SplitPane,
  StickyActionBar,
  SYSTEM_APPEARANCE_RECIPE,
  UiIcon,
  applyAppearanceToElement,
  parseAppearanceRecipe,
  resolveRadiusPreset,
} from "../src/index.ts";
import { hexToRgb } from "../src/engine/oklch.ts";

describe("@zaiji/ui 平台彩标、布局原语边界与 OKLCH 引擎异常输入回退", () => {
  it("覆盖平台彩标、布局原语边界、圆角解析与 OKLCH 引擎异常输入回退", () => {
    expect(resolveRadiusPreset("glass")).toBe("medium");
    expect(resolveRadiusPreset("obsidian", "auto")).toBe("medium");
    expect(resolveRadiusPreset("journal", "auto")).toBe("soft");
    expect(resolveRadiusPreset("glass", "sharp")).toBe("sharp");

    expect(hexToRgb("#abc")).toEqual([170, 187, 204]);
    expect(hexToRgb("zzz")).toEqual([0, 0, 0]);
    expect(parseAppearanceRecipe(null)).toBeNull();
    expect(parseAppearanceRecipe({ id: "", name: "x" })).toBeNull();

    const host = document.createElement("div");
    applyAppearanceToElement(host, {
      style: "journal",
      recipe: SYSTEM_APPEARANCE_RECIPE,
      neutralSurface: "stone",
      density: "dense",
      radius: "round",
    });
    expect(host.getAttribute("data-neutral")).toBe("stone");

    const { container } = render(
      <div>
        {CREATOR_PLATFORMS.map((p) => (
          <PlatformIcon
            key={p.id}
            platform={p.id}
            size={20}
            label={p.name}
            className="pi-c"
          />
        ))}
        <UiIcon name="search" size={18} label="搜索标" className="ui-c" />
        <PageHeader
          variant="compact"
          title="紧凑头"
          subtitle="副题"
          meta={<span>统计</span>}
          className="ph-c"
        />
        <FilterToolbar
          filters={<span>筛选项</span>}
          trailing={<span>右侧动作</span>}
          className="ft-c"
        />
        <ResponsiveGrid preset="dense" className="rg-c">
          <span>格</span>
        </ResponsiveGrid>
        <SplitPane
          preset="sidebar-240"
          primary={<span>左</span>}
          secondary={<span>右</span>}
          className="sp-c"
        />
        <StickyActionBar
          visible={false}
          summary="隐藏条"
          actions={<span>无</span>}
        />
        <ScrollTableBox className="stb-c">
          <table>
            <tbody>
              <tr>
                <td>宽表</td>
              </tr>
            </tbody>
          </table>
        </ScrollTableBox>
      </div>,
    );

    const scroller = container.querySelector(
      ".z-scroll-table-box",
    ) as HTMLDivElement;
    Object.defineProperty(scroller, "scrollWidth", {
      value: 600,
      configurable: true,
    });
    Object.defineProperty(scroller, "clientWidth", {
      value: 200,
      configurable: true,
    });
    fireEvent.scroll(scroller);
    expect(screen.queryByText("隐藏条")).toBeNull();
  });
});
