/** @file 验证 @zaiji/asset-extractor 本地可视化认领台组件与入口挂载分支。 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExtractorStudioApp } from "../src/studio/ExtractorStudioApp.tsx";
import {
  bootstrapExtractorStudio,
  mountExtractorStudio,
} from "../src/studio/main.tsx";

describe("@zaiji/asset-extractor 可视化认领工作台 UI 与挂载入口核验", () => {
  const mountedRoots: Root[] = [];
  const capturedErrors: string[] = [];
  let errorSpy: { mockRestore: () => void } | null = null;

  beforeEach(() => {
    capturedErrors.length = 0;
    errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation((...args: readonly unknown[]) => {
        capturedErrors.push(args.map((item) => String(item)).join(" "));
      });
  });

  afterEach(async () => {
    try {
      while (mountedRoots.length > 0) {
        const root = mountedRoots.pop()!;
        act(() => {
          root.unmount();
        });
      }
      document.body.innerHTML = "";
      document.documentElement.removeAttribute("data-style");
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    } finally {
      errorSpy?.mockRestore();
      errorSpy = null;
    }
    expect(capturedErrors).toEqual([]);
  });

  it("mountExtractorStudio 支持无文档、无 #root 与有 #root 挂载且注入默认外观变量", () => {
    expect(bootstrapExtractorStudio(null)).toBeNull();
    expect(document.getElementById("root")).toBeNull();
    expect(mountExtractorStudio(document)).toBeNull();
    expect(document.documentElement.getAttribute("data-style")).toBe("glass");

    const rootEl = document.createElement("div");
    rootEl.id = "root";
    document.body.appendChild(rootEl);

    let mountedRoot: ReturnType<typeof mountExtractorStudio> = null;
    act(() => {
      mountedRoot = mountExtractorStudio(document);
    });
    expect(mountedRoot).not.toBeNull();
    mountedRoots.push(mountedRoot!);
    expect(document.body.textContent).toContain("崽记离线资产认领工作台");
  });

  it("ExtractorStudioApp 支持 2D 编号认领提交、空候选保护与 3D 双分支预览切换", () => {
    const onCommit = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    mountedRoots.push(root);

    const sampleSha = "e".repeat(64);
    act(() => {
      root.render(
        <ExtractorStudioApp
          onCommitClaim={onCommit}
          candidates2d={[
            {
              tempId: "sp-1",
              frameName: "hero_520.png",
              width: 128,
              height: 128,
              pixelSha256: sampleSha,
              previewUrl: "/tmp/sp-1.png",
              sourcePackage: "icon.npk",
            },
          ]}
        />,
      );
    });

    const setInput = (label: string, val: string): void => {
      const inp = host.querySelector(
        `input[aria-label="${label}"]`,
      ) as HTMLInputElement;
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(inp, val);
      inp.dispatchEvent(new window.InputEvent("input", { bubbles: true }));
    };

    act(() => {
      setInput("资产分类目录", "souls");
      setInput("已核实游戏编号", "300099");
      setInput("标准中文名称", "新首领御魂");
    });

    const clickBtn = (kw: string): void => {
      const btn = Array.from(host.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(kw),
      );
      expect(btn).toBeTruthy();
      btn!.click();
    };

    act(() => {
      clickBtn("确认编号并原子归档");
    });
    expect(onCommit).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "2d",
        tempId: "sp-1",
        verifiedGameId: "300099",
        displayName: "新首领御魂",
        family: "souls",
      }),
    );

    // 空候选列表点击归档安全提前返回 + 切换 3D 页签与双分支
    act(() => {
      root.render(
        <ExtractorStudioApp candidates2d={[]} onCommitClaim={onCommit} />,
      );
    });
    act(() => {
      clickBtn("确认编号并原子归档");
      const tab3d = Array.from(host.querySelectorAll('[role="tab"]')).find(
        (t) => t.textContent?.includes("3D 模型与动作核验"),
      ) as HTMLElement;
      tab3d.click();
    });
    expect(host.textContent).toContain("式神舞台");

    act(() => {
      clickBtn("阴阳师分支预览");
    });
    expect(host.textContent).toContain("阴阳师舞台");
    act(() => {
      clickBtn("式神分支预览");
    });
    expect(host.textContent).toContain("式神舞台");
  });
});
