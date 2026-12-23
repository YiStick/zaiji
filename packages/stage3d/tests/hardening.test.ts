/** @file 核验 Stage3D 节能唤醒修复、ShaderMaterial uniforms 纹理释放与 StrictMode 上下文安全释放。 */
import { Group, ShaderMaterial, Texture } from "three";
import { describe, expect, it, vi } from "vitest";
import { createStagePowerTracker, disposeMaterialDeep } from "../src/index.ts";
import { mountStageViewport } from "../src/shared/viewport-controller.ts";

describe("@zaiji/stage3d 加固分支核验", () => {
  it("长时间暂停后调用 markActive 在恢复首帧仍保持活跃帧率", () => {
    const tracker = createStagePowerTracker("balanced", "desktop");
    const setFps = vi.fn();
    tracker.sync("balanced", 1_000, "idle", setFps);
    tracker.sync("balanced", 20_000, "idle", setFps);
    expect(setFps).toHaveBeenLastCalledWith(15);

    tracker.markActive("balanced", setFps);
    tracker.sync("balanced", 50_000, "idle", setFps);
    expect(setFps).toHaveBeenLastCalledWith(30);
  });

  it("disposeMaterialDeep 同步释放 ShaderMaterial uniforms 中的纹理", () => {
    const tex = new Texture();
    const texDispose = vi.spyOn(tex, "dispose");
    const mat = new ShaderMaterial({
      uniforms: { uMap: { value: tex }, uNum: { value: 1 } },
    });
    const matDispose = vi.spyOn(mat, "dispose");
    disposeMaterialDeep(mat);
    expect(texDispose).toHaveBeenCalledTimes(1);
    expect(matDispose).toHaveBeenCalledTimes(1);
  });

  it("mountStageViewport 卸载时不调用 forceContextLoss 以兼容 React StrictMode 二次挂载", () => {
    const canvas = document.createElement("canvas");
    const dispose = vi.fn();
    const forceContextLoss = vi.fn();
    const handle = mountStageViewport(
      canvas,
      {
        root: new Group(),
        animations: [],
      },
      "balanced",
      320,
      240,
      {
        activeAction: "idle",
        loopMode: "repeat",
        autoRotate: false,
        particlesEnabled: false,
        wireframe: false,
        backdropOpacity: 0,
        totemVisible: false,
        paused: true,
      },
      () => ({
        outputColorSpace: "",
        toneMapping: 0,
        setClearColor: vi.fn(),
        setPixelRatio: vi.fn(),
        setSize: vi.fn(),
        render: vi.fn(),
        dispose,
        forceContextLoss,
      }),
    );
    expect(handle).not.toBeNull();
    handle?.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(forceContextLoss).not.toHaveBeenCalled();
  });
});
