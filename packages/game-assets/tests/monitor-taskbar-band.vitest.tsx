/** @file 验证 MonitorTaskbarBand 与 MonitorLayoutCanvas 4K 等比零反侵入及四向/多边任务栏保留带。 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import {
  formatTaskbarReservedSummary,
  MonitorTaskbarBand,
  resolveTaskbarBands,
} from "../src/components/MonitorTaskbarBand.tsx";
import { MonitorLayoutCanvas } from "../src/index.ts";

describe("@zaiji/game-assets 任务栏四向等比保留带与零反侵入回归", () => {
  it("4K 底部 72px 任务栏严格按 3.333% 等比渲染，位于工作区之前且顶栏清晰展示避让摘要", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => {
        root.render(
          <MonitorLayoutCanvas
            monitorName="主显示器"
            resolutionText="工作区 3840×2088"
            screenWidth={3840}
            screenHeight={2160}
            workArea={{ x: 0, y: 0, width: 3840, height: 2088 }}
            compact
            tiles={[
              {
                id: "w1",
                label: "二排左",
                x: -2,
                y: 1323,
                width: 1284,
                height: 767,
                insetBorders: { left: 2, top: 2, right: 2, bottom: 2 },
              },
            ]}
          />,
        );
      });
      const stage = host.querySelector<HTMLElement>(
        '[data-monitor-stage="true"]',
      )!;
      const band = stage.querySelector<HTMLElement>(
        '[data-taskbar-band="true"]',
      )!;
      const work = stage.querySelector<HTMLElement>(
        '[data-monitor-work-area="true"]',
      )!;
      const summary = host.querySelector<HTMLElement>(
        '[data-reserved-summary="true"]',
      )!;

      expect(band.dataset.taskbarEdge).toBe("bottom");
      expect(band.dataset.taskbarPx).toBe("72");
      expect(band.style.height).toBe("3.333%");
      expect(band.style.bottom).toBe("0px");
      expect(band.style.minHeight).toBe("");
      expect(band.getAttribute("title")).toBe("底部任务栏避让区（72px）");
      expect(band.getAttribute("aria-label")).toBe("底部任务栏避让区（72px）");
      expect(work.style.top).toBe("0%");
      expect(work.style.height).toBe("96.6667%");
      // 保留带 DOM 顺序在工作区之前，绝不压盖工作区与底排窗口。
      const children = Array.from(stage.children);
      expect(children.indexOf(band)).toBeLessThan(children.indexOf(work));
      expect(summary.textContent).toBe("任务栏避让 底部 72px");
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  it("支持顶部、左侧、右侧以及上下左右多边同时存在的保留带渲染且四角互不重叠", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    try {
      act(() => {
        root.render(
          <>
            <MonitorLayoutCanvas
              monitorName="顶部任务栏屏"
              resolutionText="工作区 3840×2088"
              screenWidth={3840}
              screenHeight={2160}
              workArea={{ x: 0, y: 72, width: 3840, height: 2088 }}
              tiles={[]}
            />
            <MonitorTaskbarBand
              screenWidth={1920}
              screenHeight={1080}
              workArea={{ x: 64, y: 36, width: 1776, height: 972 }}
              compact={false}
            />
          </>,
        );
      });
      const topOnly = host.querySelector<HTMLElement>(
        '[data-monitor-stage="true"] [data-taskbar-band="true"]',
      )!;
      expect(topOnly.dataset.taskbarEdge).toBe("top");
      expect(topOnly.style.top).toBe("0px");
      expect(topOnly.style.height).toBe("3.333%");
      expect(
        host.querySelector('[data-reserved-summary="true"]')?.textContent,
      ).toBe("任务栏避让 顶部 72px");

      const allBands = Array.from(
        host.querySelectorAll<HTMLElement>('[data-taskbar-band="true"]'),
      ).slice(1);
      expect(allBands.map((el) => el.dataset.taskbarEdge)).toEqual([
        "top",
        "bottom",
        "left",
        "right",
      ]);
      const [topEl, bottomEl, leftEl, rightEl] = allBands;
      expect(topEl.style.height).toBe("3.333%");
      expect(bottomEl.style.height).toBe("6.667%");
      expect(leftEl.style.left).toBe("0px");
      expect(leftEl.style.width).toBe("3.333%");
      expect(leftEl.style.top).toBe("3.333%");
      expect(leftEl.style.bottom).toBe("6.667%");
      expect(rightEl.style.right).toBe("0px");
      expect(rightEl.style.width).toBe("4.167%");
      expect(rightEl.style.top).toBe("3.333%");
      expect(rightEl.style.bottom).toBe("6.667%");
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  it("纯函数覆盖缺省宽度、非法尺寸与无保留区摘要分支", () => {
    expect(
      resolveTaskbarBands(undefined, 0, { x: 0, y: 0, width: 0, height: 0 }),
    ).toEqual([]);
    expect(
      formatTaskbarReservedSummary(1920, 1080, {
        x: 0,
        y: 0,
        width: 1920,
        height: 1080,
      }),
    ).toBe("");
    expect(
      formatTaskbarReservedSummary(1920, 1080, {
        x: 40,
        y: 30,
        width: 1840,
        height: 1010,
      }),
    ).toBe("任务栏避让 顶部 30px · 底部 40px · 左侧 40px · 右侧 40px");
  });

  it("样式表严禁为任务栏保留带设置 min-height/min-width 或 raised 压盖层级，并配置四向分隔线与容器查询", () => {
    const taskbarCss = readFileSync(
      resolve(import.meta.dirname, "../src/styles/monitor-layout-taskbar.css"),
      "utf8",
    );
    const canvasCss = readFileSync(
      resolve(import.meta.dirname, "../src/styles/monitor-layout-canvas.css"),
      "utf8",
    );
    expect(taskbarCss).not.toMatch(/min-height\s*:/);
    expect(taskbarCss).not.toMatch(/min-width\s*:/);
    expect(taskbarCss).not.toMatch(/--z-idx-raised/);
    expect(canvasCss).not.toMatch(/\.z-monitor-taskbar-band/);
    expect(taskbarCss).toMatch(/border-top\s*:/);
    expect(taskbarCss).toMatch(/border-bottom\s*:/);
    expect(taskbarCss).toMatch(/border-right\s*:/);
    expect(taskbarCss).toMatch(/border-left\s*:/);
    expect(taskbarCss).toMatch(
      /@container\s+taskbar-h\s*\(max-height:\s*13px\)/,
    );
    expect(taskbarCss).toMatch(
      /@container\s+taskbar-v\s*\(max-width:\s*13px\)/,
    );
  });
});
