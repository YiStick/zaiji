/** @file 验证 @zaiji/asset-extractor 本地可视化认领台组件与入口挂载分支。 */
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { act } from "react";
import { afterAll, describe, expect, it, vi } from "vitest";

interface JsdomCtor {
  new (html: string): {
    window: Window & typeof globalThis;
  };
}

const uiRequire = createRequire(
  resolve(import.meta.dirname, "../../ui/package.json"),
);
const { JSDOM } = uiRequire("jsdom") as { JSDOM: JsdomCtor };
const dom = new JSDOM(
  '<!doctype html><html><body><div id="root"></div></body></html>',
);

const g = globalThis as Record<string, unknown>;
g.window = dom.window;
g.document = dom.window.document;
g.Node = dom.window.Node;
g.Element = dom.window.Element;
g.HTMLElement = dom.window.HTMLElement;
g.HTMLInputElement = dom.window.HTMLInputElement;
g.HTMLButtonElement = dom.window.HTMLButtonElement;
g.HTMLCanvasElement = dom.window.HTMLCanvasElement;
g.Event = dom.window.Event;
g.InputEvent = dom.window.InputEvent;
g.MouseEvent = dom.window.MouseEvent;
g.KeyboardEvent = dom.window.KeyboardEvent;
g.IS_REACT_ACT_ENVIRONMENT = true;

const { createRoot } = await import("react-dom/client");
const { ExtractorStudioApp } =
  await import("../src/studio/ExtractorStudioApp.tsx");
const { mountExtractorStudio } = await import("../src/studio/main.tsx");

describe("@zaiji/asset-extractor 可视化认领工作台 UI 与挂载入口核验", () => {
  afterAll(() => {
    delete g.window;
    delete g.document;
  });

  it("mountExtractorStudio 支持有/无 #root 节点挂载且注入默认外观变量", () => {
    const emptyDom = new JSDOM("<!doctype html><html><body></body></html>");
    expect(mountExtractorStudio(emptyDom.window.document)).toBeNull();
    expect(
      emptyDom.window.document.documentElement.getAttribute("data-style"),
    ).toBe("glass");

    const rootEl = dom.window.document.getElementById("root")!;
    rootEl.innerHTML = "";
    let mountedRoot: ReturnType<typeof mountExtractorStudio> = null;
    act(() => {
      mountedRoot = mountExtractorStudio(dom.window.document);
    });
    expect(mountedRoot).not.toBeNull();
    expect(dom.window.document.body.textContent).toContain(
      "崽记离线资产认领工作台",
    );
    act(() => {
      mountedRoot?.unmount();
    });
  });

  it("ExtractorStudioApp 支持 2D 编号认领提交、空候选保护与 3D 双分支预览切换", () => {
    const onCommit = vi.fn();
    const host = dom.window.document.createElement("div");
    dom.window.document.body.appendChild(host);
    const root = createRoot(host);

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
        dom.window.HTMLInputElement.prototype,
        "value",
      )?.set;
      setter?.call(inp, val);
      inp.dispatchEvent(new dom.window.InputEvent("input", { bubbles: true }));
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

    act(() => root.unmount());
    host.remove();
  });
});
