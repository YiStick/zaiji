/** @file 验证五维 Stage3DStudio 角色切换、动作试播、五态容错与自定义台词增删。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Group } from "three";
import { describe, expect, it, vi } from "vitest";
import {
  STAGE3D_PERFORMANCE_METRICS,
  STAGE3D_QUALITY_TIERS,
  Stage3DStateOverlay,
  Stage3DStudio,
  getStage3DPerformanceSummary,
  type Stage3DModelLoader,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/stage3d 五维舞台交互与台词增删核验", () => {
  it("五维 Stage3DStudio 支持双分支角色切换、动作试播、五态容错与自定义台词增删", async () => {
    const onNotify = vi.fn();
    const onOverlayAct = vi.fn();
    const loader: Stage3DModelLoader = async () => ({
      root: new Group(),
      animations: [],
    });

    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);

    await act(async () => {
      root.render(
        <div>
          <Stage3DStateOverlay
            stageState="downloading"
            labelText="测试模型"
            onStateAction={onOverlayAct}
          />
          <Stage3DStateOverlay
            stageState="error"
            labelText="测试模型"
            onStateAction={onOverlayAct}
          />
          <Stage3DStudio loader={loader} onNotify={onNotify} />
        </div>,
      );
    });

    const clickBtnByText = (kw: string): void => {
      const btn = Array.from(host.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(kw),
      );
      expect(btn).toBeTruthy();
      btn!.click();
    };

    act(() => {
      clickBtnByText("取消下载");
      clickBtnByText("恢复 3D 舞台预览");
    });
    expect(onOverlayAct).toHaveBeenCalledTimes(2);

    await act(async () => {
      clickBtnByText("展扇独舞");
      clickBtnByText("随机说一句");
    });

    const input = host.querySelector(
      'input[aria-label="自定义台词内容"]',
    ) as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(input, "欢迎来到平安京庭院！");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      clickBtnByText("添加台词并试播");
    });
    expect(host.textContent).toContain("欢迎来到平安京庭院！");
    await act(async () => {
      clickBtnByText("随机说一句");
      clickBtnByText("欢迎来到平安京庭院！");
      (
        host.querySelector(
          'button[aria-label="绑定触发动作"]',
        ) as HTMLButtonElement
      ).click();
    });
    await act(async () => {
      const opt = Array.from(
        document.body.querySelectorAll('[role="option"]'),
      ).find((o) => o.textContent?.includes("book")) as HTMLElement;
      opt.click();
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(input, "随舞祝祷！");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      clickBtnByText("添加台词并试播");
      (
        host.querySelector(
          'button[aria-label="删除自定义台词"]',
        ) as HTMLButtonElement
      ).click();
    });

    await act(async () => {
      clickBtnByText("星夜邀舞");
    });
    expect(host.textContent).toContain("扩展皮肤包待下载");
    await act(async () => {
      clickBtnByText("切回内置基准实模");
      clickBtnByText("阴阳师与英杰");
    });
    expect(host.textContent).toContain("少时之约（幼年）");
    await act(async () => {
      clickBtnByText("神乐");
      clickBtnByText("节能 20fps");
    });
    expect(host.textContent).toContain("消耗占比 8%");
    await act(async () => {
      clickBtnByText("极致 60fps");
    });
    expect(host.textContent).toContain("消耗占比 100%");
    expect(host.textContent).toContain("红枫纸伞");

    for (const tier of STAGE3D_QUALITY_TIERS) {
      const summary = getStage3DPerformanceSummary(tier);
      const s = summary.metrics.pipelineShare;
      expect(s.pixelFillPct + s.lightingShadowPct + s.skinningParticlePct).toBe(
        100,
      );
      expect(summary.badgeText).toContain(
        `${STAGE3D_PERFORMANCE_METRICS[tier].performanceSharePct}%`,
      );
    }
    expect(STAGE3D_PERFORMANCE_METRICS.eco.performanceSharePct).toBeLessThan(
      STAGE3D_PERFORMANCE_METRICS.balanced.performanceSharePct,
    );
    expect(
      STAGE3D_PERFORMANCE_METRICS.balanced.performanceSharePct,
    ).toBeLessThan(STAGE3D_PERFORMANCE_METRICS.high.performanceSharePct);
    expect(STAGE3D_PERFORMANCE_METRICS.high.performanceSharePct).toBeLessThan(
      STAGE3D_PERFORMANCE_METRICS.ultra.performanceSharePct,
    );

    act(() => clickBtnByText("发送到桌面独立桌宠窗播放"));
    expect(onNotify).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    host.remove();
  });
});
