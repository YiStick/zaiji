/** @file 验证 @zaiji/stage3d 五维工作台控件、动作搜索与视口底幕分支。 */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Group } from "three";
import { describe, expect, it, vi } from "vitest";
import {
  SHIKIGAMI_STAGE_MODELS,
  Stage3DDialoguePanel,
  Stage3DSpeechBubble,
  Stage3DStateOverlay,
  Stage3DStudio,
  Stage3DViewport,
  type Stage3DModelLoader,
} from "../src/index.ts";

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

describe("@zaiji/stage3d 五维工作台控件与动作搜索分支", () => {
  it("覆盖御灵切换、式神切换、背景/底幕切换、动作搜索过滤与台词边界", async () => {
    const onOverlay = vi.fn();
    const onAddLine = vi.fn();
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
          <Stage3DSpeechBubble speakerName="晴明" text="纯文本无标签气泡" />
          <Stage3DStateOverlay stageState="loading" labelText="加载实模" />
          <Stage3DStateOverlay
            stageState="uninstalled"
            labelText="扩展包"
            onStateAction={onOverlay}
          />
          <Stage3DViewport payload={null} surface="theme" />
          <Stage3DViewport payload={null} surface="night" />
          <Stage3DDialoguePanel
            heroName="空台词"
            lines={[
              {
                id: "any-1",
                text: "日常问候",
                trigger: "any",
                label: "随机",
                source: "custom",
              },
            ]}
            clips={[]}
            autoSpeak
            onAutoSpeakChange={() => undefined}
            onPreviewLine={() => undefined}
            onAddCustomLine={onAddLine}
            onRemoveCustomLine={() => undefined}
          />
          <Stage3DStudio
            model={{ ...SHIKIGAMI_STAGE_MODELS[0]!, actions: [] }}
          />
          <Stage3DStudio
            defaultBranch="onmyoji"
            loader={loader}
            onNotify={onAddLine}
          />
        </div>,
      );
    });

    const clickByText = (kw: string): void => {
      const btn = Array.from(host.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(kw),
      );
      expect(btn).toBeTruthy();
      btn!.click();
    };

    await act(async () => {
      clickByText("一键下载该皮肤 3D");
      clickByText("白藏主");
      clickByText("自动旋转");
      clickByText("星火粒子");
      clickByText("线框");
      clickByText("单次");
      clickByText("表演");
      clickByText("内置专属");
      clickByText("式神模型");
    });
    expect(onOverlay).toHaveBeenCalledWith("downloading");

    await act(async () => {
      clickByText("无背景模型");
      clickByText("笼梦祸津神");
    });
    expect(host.textContent).toContain("笼梦绯影");
    await act(async () => {
      const studioDlBtns = Array.from(host.querySelectorAll("button")).filter(
        (b) => b.textContent?.includes("一键下载该皮肤 3D"),
      );
      studioDlBtns[studioDlBtns.length - 1]?.click();
    });
    expect(host.textContent).toContain("正在下载皮肤模型包");

    await act(async () => {
      clickByText("不知火");
    });

    const searchInput = Array.from(host.querySelectorAll("input")).find((i) =>
      i.placeholder.includes("检索动作名"),
    )!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(searchInput, "book");
      searchInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    await act(async () => {
      (
        host.querySelector(
          'button[aria-label="隐藏台词气泡"]',
        ) as HTMLButtonElement | null
      )?.click();
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("星火满天，愿此舞"))
        ?.click();
      Array.from(host.querySelectorAll("button"))
        .filter((b) => b.textContent === "重置视角")[0]
        ?.click();
    });

    const canvases = host.querySelectorAll("canvas");
    const targetCanvas = canvases[canvases.length - 1]!;
    await act(async () => {
      targetCanvas.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: 280,
          clientY: 260,
        }),
      );
    });
    await act(async () => {
      Array.from(document.body.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("切换动作"))
        ?.click();
    });
    await act(async () => {
      document.body.querySelector<HTMLButtonElement>(".z-fan-node")?.click();
    });
    await act(async () => {
      targetCanvas.dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
      );
    });
    await act(async () => {
      Array.from(document.body.querySelectorAll("button"))
        .find((b) => b.textContent?.includes("同步至桌宠"))
        ?.click();
    });
    expect(onAddLine).toHaveBeenCalled();

    act(() => root.unmount());
    host.remove();
  });
});
