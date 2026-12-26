/** @file 验证 @zaiji/asset-extractor 本地可视化认领台多候选点选、契约校验与 3D 舞台切换。 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExtractorStudioApp } from "../src/studio/ExtractorStudioApp.tsx";

describe("@zaiji/asset-extractor 可视化认领工作台组件交互核验", () => {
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
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    } finally {
      errorSpy?.mockRestore();
      errorSpy = null;
    }
    expect(capturedErrors).toEqual([]);
  });

  it("支持多候选卡片点选切换、非法路径编号拦截与 3D 双分支预览切换", () => {
    const onCommit = vi.fn();
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    mountedRoots.push(root);

    const sha1 = "e".repeat(64);
    const sha2 = "f".repeat(64);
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
              pixelSha256: sha1,
              previewUrl: "/tmp/sp-1.png",
              sourcePackage: "icon.npk",
            },
            {
              tempId: "sp-2",
              frameName: "hero_521.png",
              width: 96,
              height: 96,
              pixelSha256: sha2,
              previewUrl: "/tmp/sp-2.png",
              sourcePackage: "icon2.npk",
            },
          ]}
        />,
      );
    });

    const card1 = host.querySelector(
      '[aria-label="选择候选 hero_520.png"]',
    ) as HTMLElement;
    const card2 = host.querySelector(
      '[aria-label="选择候选 hero_521.png"]',
    ) as HTMLElement;
    expect(card1.getAttribute("aria-pressed")).toBe("true");
    expect(card2.getAttribute("aria-pressed")).toBe("false");

    act(() => {
      card2.click();
    });
    expect(card1.getAttribute("aria-pressed")).toBe("false");
    expect(card2.getAttribute("aria-pressed")).toBe("true");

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

    const clickBtn = (kw: string): void => {
      const btn = Array.from(host.querySelectorAll("button")).find((b) =>
        b.textContent?.includes(kw),
      );
      expect(btn).toBeTruthy();
      btn!.click();
    };

    act(() => {
      setInput("资产分类目录", "souls");
      setInput("已核实游戏编号", "../escape");
      setInput("标准中文名称", "非法编号");
    });
    act(() => {
      clickBtn("确认编号并原子归档");
    });
    expect(onCommit).not.toHaveBeenCalled();

    act(() => {
      setInput("已核实游戏编号", "300099");
      setInput("标准中文名称", "新首领御魂");
    });
    act(() => {
      clickBtn("确认编号并原子归档");
    });
    expect(onCommit).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "2d",
        tempId: "sp-2",
        verifiedGameId: "300099",
        displayName: "新首领御魂",
        family: "souls",
        sha256: sha2,
      }),
    );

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
